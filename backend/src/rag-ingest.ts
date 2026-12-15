import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  PayloadTooLargeException,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Prisma, RagDocumentStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import mammoth from 'mammoth';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { PDFParse } from 'pdf-parse';
import { PrismaService } from './prisma.service';
import { AuthRequest, SessionGuard } from './auth';
import { AccessService } from './access.service';
import { AiIngestClient } from './ai-bridge';
import { OfficeTelemetryService } from './office-stream.service';

const CHUNK_SIZE = 1050;
const CHUNK_OVERLAP = 150;
const MAX_SOURCE_CHARS = 250000;
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MIN_DENSITY_CHARS_PER_PAGE = 180;

const EXTENSION_MIME: Record<string, { kind: 'text' | 'pdf' | 'docx' | 'image'; mime: string }> = {
  '.txt': { kind: 'text', mime: 'text/plain' },
  '.md': { kind: 'text', mime: 'text/markdown' },
  '.pdf': { kind: 'pdf', mime: 'application/pdf' },
  '.docx': { kind: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  '.png': { kind: 'image', mime: 'image/png' },
  '.jpg': { kind: 'image', mime: 'image/jpeg' },
  '.jpeg': { kind: 'image', mime: 'image/jpeg' },
  '.webp': { kind: 'image', mime: 'image/webp' },
};

interface UploadedRagFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export class IngestRagDto {
  @IsUUID('4') subjectId!: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(2) @MaxLength(160) title!: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(255) sourceName!: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(20) @MaxLength(MAX_SOURCE_CHARS) content!: string;
}

export class UploadRagDto {
  @IsUUID('4') subjectId!: string;
  @IsOptional() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(160) title?: string;
  @IsOptional() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(255) sourceName?: string;
  @IsOptional() @IsString() transcribeWithAi?: string;
  @IsOptional() @IsString() preferLocal?: string;
}

export class SearchRagDto {
  @IsUUID('4') subjectId!: string;
  @IsOptional() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MaxLength(1000) query?: string;
}

export function splitRagContent(value: string) {
  const text = value.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + CHUNK_SIZE, text.length);
    if (end < text.length) {
      const paragraphBoundary = text.lastIndexOf('\n', end);
      const wordBoundary = text.lastIndexOf(' ', end);
      const boundary = Math.max(paragraphBoundary, wordBoundary);
      if (boundary > start + Math.floor(CHUNK_SIZE / 2)) end = boundary;
    }
    const chunk = text.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= text.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
    while (start < text.length && /\s/.test(text[start])) start++;
  }
  return chunks;
}

export function buildIngestSummary(text: string, title: string): string {
  const cleanLines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.replace(/^#{1,6}\s*/, '').replace(/^[-*]\s+/, '').replace(/\*\*/g, '').trim())
    .filter(line => line.length >= 12);
  const joined = cleanLines.slice(0, 4).join(' · ').replace(/\s+/g, ' ').trim();
  if (!joined) return `Material "${title}" indexado e pronto para consulta no acervo.`;
  if (joined.length <= 240) return joined;
  const cut = joined.slice(0, 240);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 120 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function buildSuggestedQuestion(title: string, text: string): string {
  const headingMatch = text.match(/^#{1,3}\s+([^\n#]{4,80})$/m);
  const topic = headingMatch
    ? headingMatch[1].replace(/\*\*/g, '').replace(/Página\s*\/\s*Slide\s*\d+\s*[:\-–]?\s*/i, '').trim()
    : '';
  if (topic && topic.length >= 4 && !/^(resumo|introducao|introdução|pagina|slide)$/i.test(topic)) {
    return `Explique o conceito de "${topic}" com base na fonte "${title}".`;
  }
  return `Explique os pontos principais de "${title}" com base no acervo.`;
}

const PT_STOPWORDS = new Set([
  'para', 'com', 'por', 'uma', 'umas', 'uns', 'dos', 'das', 'nos', 'nas',
  'que', 'como', 'sobre', 'qual', 'quais', 'pelo', 'pela', 'pelos', 'pelas',
  'este', 'esta', 'isso', 'esse', 'essa', 'seu', 'sua', 'seus', 'suas',
  'mais', 'muito', 'tambem', 'entre', 'sem', 'ate', 'aos', 'ser', 'sao',
  'foi', 'era', 'tem', 'ter', 'nao', 'sim', 'base', 'material', 'aula',
  'disciplina', 'explique', 'explicar', 'entender', 'ajude', 'ajudar',
  'voce', 'pode', 'poderia', 'gostaria', 'fale', 'fonte', 'arquivo',
  'pontos', 'principais', 'conceito', 'acervo', 'segundo', 'texto',
]);

function normalizedWords(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR')
    .match(/[\p{L}\p{N}]{3,}/gu) || [];
}

export function eligibleRagChunkWhere(classId: string, subjectId: string) {
  return {
    classId,
    subjectId,
    OR: [
      { documentId: null },
      { document: { status: RagDocumentStatus.COMPLETED } },
    ],
  };
}

export async function searchRagChunks(
  db: PrismaService,
  input: { classId: string; subjectId: string; query?: string; limit?: number },
) {
  const records = await db.ragDocumentChunk.findMany({
    where: eligibleRagChunkWhere(input.classId, input.subjectId),
    orderBy: [{ createdAt: 'desc' }, { chunkIndex: 'asc' }],
    take: 300,
  });
  const limit = Math.min(Math.max(input.limit ?? 8, 1), 20);
  const rawWords = [...new Set(normalizedWords(input.query || ''))];
  if (!rawWords.length) return records.slice(0, limit);
  const contentWords = rawWords.filter(word => !PT_STOPWORDS.has(word));
  if (!contentWords.length) return [];
  return records.map(record => {
    const titleSet = new Set(normalizedWords(`${record.title} ${record.sourceName}`));
    const contentSet = new Set(normalizedWords(record.content));
    const allWords = new Set([...titleSet, ...contentSet]);
    const prefixes = new Set([...allWords].filter(w => w.length >= 5).map(w => w.slice(0, 5)));
    let score = 0;
    for (const word of contentWords) {
      if (titleSet.has(word)) score += 3.5;
      else if (contentSet.has(word)) score += 2;
      else if (word.length >= 5 && prefixes.has(word.slice(0, 5))) score += 1;
    }
    return { record, score };
  }).filter(item => item.score >= 1)
    .sort((left, right) => right.score - left.score || right.record.createdAt.getTime() - left.record.createdAt.getTime())
    .slice(0, limit)
    .map(item => item.record);
}

function cleanTextForDensity(value: string): string {
  return value.replace(/--\s*\d+\s+of\s+\d+\s*--/gi, '').replace(/\s+/g, ' ').trim();
}

export function computeRagContentHash(input: Buffer | string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function estimateChunkPageNumber(chunkIndex: number, totalChunks: number, pageCount: number): number {
  const safePages = Math.max(1, pageCount);
  const safeTotal = Math.max(1, totalChunks);
  return Math.min(safePages, Math.max(1, Math.floor((chunkIndex * safePages) / safeTotal) + 1));
}

export const ALLOWED_RAG_TRANSITIONS: Record<RagDocumentStatus, RagDocumentStatus[]> = {
  [RagDocumentStatus.RECEIVED]: [RagDocumentStatus.EXTRACTING, RagDocumentStatus.CHUNKING, RagDocumentStatus.FAILED],
  [RagDocumentStatus.EXTRACTING]: [RagDocumentStatus.OCR_PENDING, RagDocumentStatus.CHUNKING, RagDocumentStatus.FAILED],
  [RagDocumentStatus.OCR_PENDING]: [RagDocumentStatus.OCR_PENDING, RagDocumentStatus.CHUNKING, RagDocumentStatus.FAILED],
  [RagDocumentStatus.CHUNKING]: [RagDocumentStatus.COMPLETED, RagDocumentStatus.FAILED],
  [RagDocumentStatus.COMPLETED]: [],
  [RagDocumentStatus.FAILED]: [RagDocumentStatus.RECEIVED],
};

export const STALE_IN_FLIGHT_MS = 5 * 60 * 1000;

const IN_FLIGHT_RAG_STATUSES = new Set<RagDocumentStatus>([
  RagDocumentStatus.RECEIVED,
  RagDocumentStatus.EXTRACTING,
  RagDocumentStatus.CHUNKING,
]);

function isUniqueConstraintError(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return true;
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === 'P2002');
}

@Injectable()
export class RagIngestService {
  constructor(private readonly db: PrismaService) {}

  async acquireDocument(input: {
    classId: string;
    subjectId: string;
    contentHash: string;
    title: string;
    sourceName: string;
    mimeType: string;
    totalPages?: number;
  }) {
    const existing = await this.db.ragDocument.findUnique({
      where: {
        classId_subjectId_contentHash: {
          classId: input.classId,
          subjectId: input.subjectId,
          contentHash: input.contentHash,
        },
      },
      include: {
        chunks: {
          orderBy: { chunkIndex: 'asc' },
          select: { id: true, subjectId: true, documentId: true, title: true, sourceName: true, chunkIndex: true, pageNumber: true, ingestMode: true, content: true, createdAt: true },
        },
      },
    });

    if (existing && existing.status === RagDocumentStatus.COMPLETED && existing.chunks.length > 0) {
      return { deduplicated: true as const, document: existing };
    }

    const isInFlight = Boolean(existing && IN_FLIGHT_RAG_STATUSES.has(existing.status));
    const updatedAtMs = existing?.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
    const isStaleInFlight = Boolean(
      isInFlight && Number.isFinite(updatedAtMs) && updatedAtMs > 0 && (Date.now() - updatedAtMs) >= STALE_IN_FLIGHT_MS,
    );

    if (isInFlight && !isStaleInFlight) {
      throw new ConflictException('Este material já está em processamento para esta disciplina. Aguarde a conclusão antes de reenviar.');
    }

    if (existing) {
      const claimed = await this.db.ragDocument.updateMany({
        where: {
          id: existing.id,
          status: existing.status,
          ...(isStaleInFlight ? { updatedAt: existing.updatedAt } : {}),
        },
        data: {
          title: input.title,
          sourceName: input.sourceName,
          mimeType: input.mimeType,
          status: RagDocumentStatus.RECEIVED,
          totalPages: input.totalPages ?? existing.totalPages ?? 1,
          lastProcessedPage: 0,
          errorDetail: null,
        },
      });
      if (claimed.count === 0) {
        throw new ConflictException('Este material já está em processamento para esta disciplina. Aguarde a conclusão antes de reenviar.');
      }
      return {
        deduplicated: false as const,
        document: {
          ...existing,
          title: input.title,
          sourceName: input.sourceName,
          mimeType: input.mimeType,
          status: RagDocumentStatus.RECEIVED,
          totalPages: input.totalPages ?? existing.totalPages ?? 1,
          lastProcessedPage: 0,
          errorDetail: null,
        },
      };
    }

    try {
      const created = await this.db.ragDocument.create({
        data: {
          classId: input.classId,
          subjectId: input.subjectId,
          title: input.title,
          sourceName: input.sourceName,
          mimeType: input.mimeType,
          contentHash: input.contentHash,
          status: RagDocumentStatus.RECEIVED,
          totalPages: input.totalPages ?? 1,
          lastProcessedPage: 0,
        },
      });
      return { deduplicated: false as const, document: created };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException('Este material já está em processamento para esta disciplina. Aguarde a conclusão antes de reenviar.');
      }
      throw error;
    }
  }

  async transitionStatus(
    documentId: string,
    fromStatus: RagDocumentStatus,
    toStatus: RagDocumentStatus,
    extraData: Partial<{ totalPages: number; lastProcessedPage: number; errorDetail: string | null }> = {},
  ): Promise<RagDocumentStatus> {
    if (!ALLOWED_RAG_TRANSITIONS[fromStatus]?.includes(toStatus)) {
      throw new ConflictException(`Transição de estado inválida para o documento: ${fromStatus} -> ${toStatus}.`);
    }
    const updated = await this.db.ragDocument.updateMany({
      where: { id: documentId, status: fromStatus },
      data: { status: toStatus, ...extraData },
    });
    if (updated.count === 0) {
      throw new ConflictException('O estado do documento foi alterado concorrentemente durante a ingestão.');
    }
    return toStatus;
  }

  async commitChunksAndComplete(input: {
    documentId: string;
    classId: string;
    subjectId: string;
    title: string;
    sourceName: string;
    chunks: string[];
    pageCount: number;
    ingestMode: 'deterministic' | 'multimodal_ai' | 'local_condensed';
  }) {
    try {
      return await this.db.$transaction(async tx => {
        await tx.ragDocumentChunk.deleteMany({ where: { documentId: input.documentId } });
        const createdChunks = [];
        for (let chunkIndex = 0; chunkIndex < input.chunks.length; chunkIndex++) {
          createdChunks.push(await tx.ragDocumentChunk.create({
            data: {
              classId: input.classId,
              subjectId: input.subjectId,
              documentId: input.documentId,
              title: input.title,
              sourceName: input.sourceName,
              chunkIndex,
              pageNumber: estimateChunkPageNumber(chunkIndex, input.chunks.length, input.pageCount),
              ingestMode: input.ingestMode,
              content: input.chunks[chunkIndex],
            },
            select: { id: true, subjectId: true, documentId: true, title: true, sourceName: true, chunkIndex: true, pageNumber: true, ingestMode: true, content: true, createdAt: true },
          }));
        }
        const completed = await tx.ragDocument.updateMany({
          where: { id: input.documentId, status: RagDocumentStatus.CHUNKING },
          data: {
            status: RagDocumentStatus.COMPLETED,
            totalPages: input.pageCount,
            lastProcessedPage: input.pageCount,
            errorDetail: null,
          },
        });
        if (completed.count === 0) {
          throw new ConflictException('O estado do documento foi alterado concorrentemente antes da conclusão.');
        }
        return createdChunks;
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 1800) : 'Falha ao persistir os trechos indexados.';
      try {
        await this.db.ragDocument.updateMany({
          where: { id: input.documentId, status: RagDocumentStatus.CHUNKING },
          data: {
            status: RagDocumentStatus.FAILED,
            totalPages: input.pageCount,
            errorDetail: detail,
          },
        });
      } catch {
        // Preserva o erro original caso o banco também falhe ao gravar FAILED.
      }
      throw error;
    }
  }
}

@Controller() @UseGuards(SessionGuard)
export class RagIngestController {
  private readonly ingestService: RagIngestService;

  constructor(
    private readonly db: PrismaService,
    private readonly access: AccessService,
    private readonly telemetry: OfficeTelemetryService,
    private readonly ingestClient: AiIngestClient,
    @Optional() ingestService?: RagIngestService,
  ) {
    this.ingestService = ingestService ?? new RagIngestService(db);
  }

  private async requireWriter(classId: string, subjectId: string, req: AuthRequest) {
    if (!req.principal.roles.some(role => role === 'teacher' || role === 'admin')) {
      throw new NotFoundException('Acervo não disponível para esta conta.');
    }
    await this.access.requireClass(classId, req.principal);
    const subject = await this.db.subject.findFirst({ where: { id: subjectId, classId }, select: { id: true } });
    if (!subject) throw new NotFoundException('Disciplina não disponível nesta turma.');
  }

  @Post('classes/:classId/rag-chunks')
  async ingest(@Param('classId', ParseUUIDPipe) classId: string, @Body() dto: IngestRagDto, @Req() req: AuthRequest) {
    await this.requireWriter(classId, dto.subjectId, req);
    if (dto.content.length > MAX_SOURCE_CHARS) throw new BadRequestException(`O trecho deve ter no máximo ${MAX_SOURCE_CHARS} caracteres.`);
    const contentHash = computeRagContentHash(dto.content);
    const acquired = await this.ingestService.acquireDocument({
      classId,
      subjectId: dto.subjectId,
      contentHash,
      title: dto.title,
      sourceName: dto.sourceName,
      mimeType: 'text/plain',
      totalPages: 1,
    });
    if (acquired.deduplicated) {
      return acquired.document.chunks;
    }

    const document = acquired.document;
    let currentStatus: RagDocumentStatus = RagDocumentStatus.RECEIVED;
    const runId = randomUUID();
    this.telemetry.publish(classId, {
      type: 'ingest.started',
      runId,
      room: 'ingest',
      status: 'WORKING',
      details: `Indexando texto (${dto.title})`,
      timestamp: new Date().toISOString(),
    });

    currentStatus = await this.ingestService.transitionStatus(document.id, currentStatus, RagDocumentStatus.EXTRACTING);
    currentStatus = await this.ingestService.transitionStatus(document.id, currentStatus, RagDocumentStatus.CHUNKING);
    const chunks = splitRagContent(dto.content);
    if (!chunks.length) {
      await this.ingestService.transitionStatus(document.id, currentStatus, RagDocumentStatus.FAILED, {
        errorDetail: 'O conteúdo não contém texto para indexar.',
      });
      throw new BadRequestException('O conteúdo não contém texto para indexar.');
    }

    let created;
    try {
      created = await this.ingestService.commitChunksAndComplete({
        documentId: document.id,
        classId,
        subjectId: dto.subjectId,
        title: dto.title,
        sourceName: dto.sourceName,
        chunks,
        pageCount: 1,
        ingestMode: 'deterministic',
      });
    } catch (error) {
      this.telemetry.publish(classId, {
        type: 'ingest.failed',
        runId,
        room: 'ingest',
        status: 'ALERT',
        details: `Falha ao persistir trechos de ${dto.title}`,
        timestamp: new Date().toISOString(),
      });
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException('Não foi possível concluir a indexação do material. Tente novamente.');
    }

    const summary = buildIngestSummary(dto.content, dto.title);
    const suggestedQuestion = buildSuggestedQuestion(dto.title, dto.content);
    this.telemetry.publish(classId, {
      type: 'ingest.completed',
      runId,
      subjectId: dto.subjectId,
      room: 'ingest',
      status: 'COMPLETED',
      details: `${created.length} trecho(s) indexados (extracao rapida)`,
      timestamp: new Date().toISOString(),
      ingestMeta: {
        subjectId: dto.subjectId,
        title: dto.title,
        sourceName: dto.sourceName,
        totalChunks: created.length,
        summary,
        suggestedQuestion,
        ingestMode: 'deterministic',
        sourceMode: 'deterministic_no_ai',
        modelUsed: 'deterministic',
        isAiGenerated: false,
        firstChunkId: created[0]?.id,
      },
    });
    return created;
  }

  @Post('classes/:classId/rag-chunks/upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  async uploadFile(
    @Param('classId', ParseUUIDPipe) classId: string,
    @UploadedFile() file: UploadedRagFile | undefined,
    @Body() dto: UploadRagDto,
    @Req() req: AuthRequest,
  ) {
    await this.requireWriter(classId, dto.subjectId, req);
    if (!file || !file.buffer?.length) {
      throw new BadRequestException('Selecione um arquivo válido para enviar ao acervo.');
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new PayloadTooLargeException('O arquivo excede o limite máximo de 20 MB.');
    }

    const originalName = path.basename(file.originalname || 'material');
    const ext = path.extname(originalName).toLowerCase();
    const spec = EXTENSION_MIME[ext];
    if (!spec) {
      throw new BadRequestException('Formato não suportado. Envie .pdf, .docx, .txt, .md, .png, .jpg ou .webp.');
    }

    const runId = randomUUID();
    const title = (dto.title || path.basename(originalName, ext)).slice(0, 160) || 'Material enviado';
    const sourceName = (dto.sourceName || originalName).slice(0, 255);
    const mimeType = (file.mimetype || spec.mime).slice(0, 120);
    const forceAi = dto.transcribeWithAi === 'true' || dto.transcribeWithAi === '1';
    const preferLocal = dto.preferLocal === 'true' || dto.preferLocal === '1';
    const contentHash = computeRagContentHash(file.buffer);
    const acquired = await this.ingestService.acquireDocument({
      classId,
      subjectId: dto.subjectId,
      contentHash,
      title,
      sourceName,
      mimeType,
      totalPages: 1,
    });
    if (acquired.deduplicated) {
      const existing = acquired.document;
      const joinedExisting = existing.chunks.map(chunk => chunk.content).join('\n\n');
      const existingMode = (existing.chunks[0]?.ingestMode as 'deterministic' | 'multimodal_ai' | 'local_condensed' | undefined) || 'deterministic';
      return {
        documentId: existing.id,
        contentHash,
        status: existing.status,
        deduplicated: true,
        chunks: existing.chunks,
        title: existing.title,
        sourceName: existing.sourceName,
        summary: buildIngestSummary(joinedExisting, existing.title),
        suggestedQuestion: buildSuggestedQuestion(existing.title, joinedExisting),
        totalChunks: existing.chunks.length,
        ingestMode: existingMode,
        sourceMode: 'deterministic_no_ai' as const,
        modelUsed: 'idempotent_cache',
        isAiGenerated: false,
        pageCount: existing.totalPages,
        densityCharsPerPage: Math.round(cleanTextForDensity(joinedExisting).length / Math.max(1, existing.totalPages)),
        truncatedToCap: false,
      };
    }

    const document = acquired.document;
    let currentStatus: RagDocumentStatus = RagDocumentStatus.RECEIVED;

    this.telemetry.publish(classId, {
      type: 'ingest.started',
      runId,
      room: 'ingest',
      status: 'WORKING',
      details: `Analisando ${originalName} (${Math.max(1, Math.round(file.size / 1024))} KB)`,
      timestamp: new Date().toISOString(),
    });

    currentStatus = await this.ingestService.transitionStatus(document.id, currentStatus, RagDocumentStatus.EXTRACTING);

    let extractedText = '';
    let pageCount = 1;
    try {
      if (spec.kind === 'text') {
        extractedText = file.buffer.toString('utf8');
      } else if (spec.kind === 'docx') {
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        extractedText = result.value || '';
        pageCount = Math.max(1, Math.ceil(extractedText.length / 2200));
      } else if (spec.kind === 'pdf') {
        const parser = new PDFParse({ data: file.buffer });
        try {
          const parsed = await parser.getText();
          extractedText = (parsed.text || '').replace(/--\s*\d+\s+of\s+\d+\s*--/g, '').trim();
          pageCount = Math.max(1, Number(parsed.total || 1));
        } finally {
          await parser.destroy();
        }
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 1800) : 'Falha ao extrair conteúdo do arquivo.';
      await this.ingestService.transitionStatus(document.id, currentStatus, RagDocumentStatus.FAILED, { errorDetail: detail });
      this.telemetry.publish(classId, {
        type: 'ingest.failed',
        runId,
        room: 'ingest',
        status: 'ALERT',
        details: `Falha ao ler ${originalName}`,
        timestamp: new Date().toISOString(),
      });
      throw new BadRequestException('Não foi possível ler o arquivo enviado; verifique se o PDF ou DOCX não está corrompido ou protegido por senha.');
    }

    const normalizedExtracted = cleanTextForDensity(extractedText);
    const densityCharsPerPage = spec.kind === 'image' ? 0 : Math.round(normalizedExtracted.length / pageCount);
    const needsMultimodal =
      spec.kind === 'image'
      || (spec.kind === 'pdf' && densityCharsPerPage < MIN_DENSITY_CHARS_PER_PAGE)
      || forceAi;

    let finalText = extractedText.trim();
    let ingestMode: 'deterministic' | 'multimodal_ai' | 'local_condensed' = 'deterministic';
    let sourceMode: 'deterministic_no_ai' | 'gemini' | 'gemini_lite' | 'ollama_local' = 'deterministic_no_ai';
    let modelUsed = 'deterministic';
    let isAiGenerated = false;

    if (needsMultimodal || (preferLocal && normalizedExtracted.length >= 40)) {
      currentStatus = await this.ingestService.transitionStatus(document.id, currentStatus, RagDocumentStatus.OCR_PENDING, {
        totalPages: pageCount,
        lastProcessedPage: 0,
        errorDetail: null,
      });
      try {
        const aiResult = await this.ingestClient.transcribeDocument({
          userId: req.principal.id,
          classId,
          subjectId: dto.subjectId,
          fileName: originalName,
          mimeType,
          fileBuffer: spec.kind === 'image' || spec.kind === 'pdf' ? file.buffer : undefined,
          extractedText: extractedText.slice(0, 12000),
          preferLocal,
        });
        finalText = aiResult.text;
        sourceMode = aiResult.sourceMode;
        modelUsed = aiResult.modelUsed;
        isAiGenerated = aiResult.isAiGenerated;
        ingestMode = sourceMode === 'ollama_local' ? 'local_condensed' : 'multimodal_ai';
        if (sourceMode === 'ollama_local') {
          this.telemetry.publish(classId, {
            type: 'ingest.fallback',
            runId,
            room: 'ingest',
            status: 'FALLBACK_LOCAL',
            details: `${originalName} estruturado via Ollama (${modelUsed})`,
            timestamp: new Date().toISOString(),
          });
        }
      } catch (error) {
        const errDetail = error instanceof Error ? error.message.slice(0, 1800) : 'Receptor Data indisponível para transcrição visual/OCR.';
        if (normalizedExtracted.length >= 20) {
          finalText = extractedText.trim();
          ingestMode = 'deterministic';
          sourceMode = 'deterministic_no_ai';
          modelUsed = 'deterministic';
          isAiGenerated = false;
          this.telemetry.publish(classId, {
            type: 'ingest.fallback',
            runId,
            room: 'ingest',
            status: 'FALLBACK_DETERMINISTIC',
            details: `${originalName} indexado via extração rápida (IA multimodal indisponível)`,
            timestamp: new Date().toISOString(),
          });
        } else {
          await this.ingestService.transitionStatus(document.id, currentStatus, RagDocumentStatus.OCR_PENDING, {
            totalPages: pageCount,
            lastProcessedPage: 0,
            errorDetail: errDetail,
          });
          this.telemetry.publish(classId, {
            type: 'ingest.failed',
            runId,
            room: 'ingest',
            status: 'ALERT',
            details: `${originalName} sem texto legível e Receptor Data indisponível`,
            timestamp: new Date().toISOString(),
          });
          throw new BadRequestException('O arquivo parece conter apenas imagens e o Receptor Data está indisponível no momento.');
        }
      }
    }

    currentStatus = await this.ingestService.transitionStatus(document.id, currentStatus, RagDocumentStatus.CHUNKING, {
      totalPages: pageCount,
    });

    const truncatedToCap = finalText.length > MAX_SOURCE_CHARS;
    const boundedText = truncatedToCap ? finalText.slice(0, MAX_SOURCE_CHARS) : finalText;
    const chunks = splitRagContent(boundedText);
    if (!chunks.length) {
      await this.ingestService.transitionStatus(document.id, currentStatus, RagDocumentStatus.FAILED, {
        totalPages: pageCount,
        errorDetail: 'O arquivo não gerou trechos indexáveis.',
      });
      this.telemetry.publish(classId, {
        type: 'ingest.failed',
        runId,
        room: 'ingest',
        status: 'ALERT',
        details: `${originalName} não gerou trechos indexáveis`,
        timestamp: new Date().toISOString(),
      });
      throw new BadRequestException('O arquivo não contém texto ou conteúdo visual legível para indexar.');
    }

    let saved;
    try {
      saved = await this.ingestService.commitChunksAndComplete({
        documentId: document.id,
        classId,
        subjectId: dto.subjectId,
        title,
        sourceName,
        chunks,
        pageCount,
        ingestMode,
      });
    } catch (error) {
      this.telemetry.publish(classId, {
        type: 'ingest.failed',
        runId,
        room: 'ingest',
        status: 'ALERT',
        details: `Falha ao persistir trechos de ${originalName}`,
        timestamp: new Date().toISOString(),
      });
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException('Não foi possível concluir a indexação do material. Tente novamente.');
    }
    const summary = buildIngestSummary(boundedText, title);
    const suggestedQuestion = buildSuggestedQuestion(title, boundedText);

    this.telemetry.publish(classId, {
      type: 'ingest.completed',
      runId,
      subjectId: dto.subjectId,
      room: 'ingest',
      status: 'COMPLETED',
      details: `${saved.length} trecho(s) indexados (${ingestMode})`,
      timestamp: new Date().toISOString(),
      ingestMeta: {
        subjectId: dto.subjectId,
        title,
        sourceName,
        totalChunks: saved.length,
        summary,
        suggestedQuestion,
        ingestMode,
        sourceMode,
        modelUsed,
        isAiGenerated,
        firstChunkId: saved[0]?.id,
      },
    });

    return {
      documentId: document.id,
      contentHash,
      status: RagDocumentStatus.COMPLETED,
      deduplicated: false,
      chunks: saved,
      title,
      sourceName,
      summary,
      suggestedQuestion,
      totalChunks: saved.length,
      ingestMode,
      sourceMode,
      modelUsed,
      isAiGenerated,
      pageCount,
      densityCharsPerPage,
      truncatedToCap,
    };
  }

  @Get('classes/:classId/rag-chunks')
  async search(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Query() query: SearchRagDto,
    @Req() req: AuthRequest,
  ) {
    await this.requireWriter(classId, query.subjectId, req);
    return searchRagChunks(this.db, { classId, subjectId: query.subjectId, query: query.query });
  }
}
