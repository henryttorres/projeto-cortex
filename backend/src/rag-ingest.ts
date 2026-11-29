import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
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
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import mammoth from 'mammoth';
import { randomUUID } from 'node:crypto';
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

const PT_STOPWORDS = new Set([
  'para', 'com', 'por', 'uma', 'umas', 'uns', 'dos', 'das', 'nos', 'nas',
  'que', 'como', 'sobre', 'qual', 'quais', 'pelo', 'pela', 'pelos', 'pelas',
  'este', 'esta', 'isso', 'esse', 'essa', 'seu', 'sua', 'seus', 'suas',
  'mais', 'muito', 'tambem', 'entre', 'sem', 'ate', 'aos', 'ser', 'sao',
  'foi', 'era', 'tem', 'ter', 'nao', 'sim', 'base', 'material', 'aula',
  'disciplina', 'explique', 'explicar', 'entender', 'ajude', 'ajudar',
  'voce', 'pode', 'poderia', 'gostaria', 'fale',
]);

function normalizedWords(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR')
    .match(/[\p{L}\p{N}]{3,}/gu) || [];
}

export async function searchRagChunks(
  db: PrismaService,
  input: { classId: string; subjectId: string; query?: string; limit?: number },
) {
  const records = await db.ragDocumentChunk.findMany({
    where: { classId: input.classId, subjectId: input.subjectId },
    orderBy: [{ createdAt: 'desc' }, { chunkIndex: 'asc' }],
    take: 300,
  });
  const limit = Math.min(Math.max(input.limit ?? 8, 1), 20);
  const rawWords = [...new Set(normalizedWords(input.query || ''))];
  if (!rawWords.length) return records.slice(0, limit);
  const contentWords = rawWords.filter(word => !PT_STOPWORDS.has(word));
  if (!contentWords.length) return [];
  return records.map(record => {
    const haystack = normalizedWords(`${record.title} ${record.sourceName} ${record.content}`);
    const wordSet = new Set(haystack);
    const score = contentWords.reduce((total, word) => total + (wordSet.has(word) ? 1 : 0), 0);
    return { record, score };
  }).filter(item => item.score >= 1)
    .sort((left, right) => right.score - left.score || right.record.createdAt.getTime() - left.record.createdAt.getTime())
    .slice(0, limit)
    .map(item => item.record);
}

function cleanTextForDensity(value: string): string {
  return value.replace(/--\s*\d+\s+of\s+\d+\s*--/gi, '').replace(/\s+/g, ' ').trim();
}

@Controller() @UseGuards(SessionGuard)
export class RagIngestController {
  constructor(
    private readonly db: PrismaService,
    private readonly access: AccessService,
    private readonly telemetry: OfficeTelemetryService,
    private readonly ingestClient: AiIngestClient,
  ) {}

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
    const chunks = splitRagContent(dto.content);
    if (!chunks.length) throw new BadRequestException('O conteúdo não contém texto para indexar.');
    const runId = randomUUID();
    this.telemetry.publish(classId, {
      type: 'ingest.started',
      runId,
      room: 'ingest',
      status: 'WORKING',
      details: `Indexando texto (${dto.title})`,
      timestamp: new Date().toISOString(),
    });
    const created = await this.db.$transaction(chunks.map((content, chunkIndex) => this.db.ragDocumentChunk.create({
      data: { classId, subjectId: dto.subjectId, title: dto.title, sourceName: dto.sourceName, chunkIndex, content },
      select: { id: true, subjectId: true, title: true, sourceName: true, chunkIndex: true, content: true, createdAt: true },
    })));
    this.telemetry.publish(classId, {
      type: 'ingest.completed',
      runId,
      room: 'ingest',
      status: 'COMPLETED',
      details: `${created.length} trecho(s) indexados (extracao rapida)`,
      timestamp: new Date().toISOString(),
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
    const forceAi = dto.transcribeWithAi === 'true' || dto.transcribeWithAi === '1';
    const preferLocal = dto.preferLocal === 'true' || dto.preferLocal === '1';

    this.telemetry.publish(classId, {
      type: 'ingest.started',
      runId,
      room: 'ingest',
      status: 'WORKING',
      details: `Analisando ${originalName} (${Math.max(1, Math.round(file.size / 1024))} KB)`,
      timestamp: new Date().toISOString(),
    });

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
    } catch {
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
      try {
        const aiResult = await this.ingestClient.transcribeDocument({
          userId: req.principal.id,
          classId,
          subjectId: dto.subjectId,
          fileName: originalName,
          mimeType: file.mimetype || spec.mime,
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
      } catch {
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

    const truncatedToCap = finalText.length > MAX_SOURCE_CHARS;
    const boundedText = truncatedToCap ? finalText.slice(0, MAX_SOURCE_CHARS) : finalText;
    const chunks = splitRagContent(boundedText);
    if (!chunks.length) {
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

    const saved = await this.db.$transaction(chunks.map((content, chunkIndex) => this.db.ragDocumentChunk.create({
      data: { classId, subjectId: dto.subjectId, title, sourceName, chunkIndex, content },
      select: { id: true, subjectId: true, title: true, sourceName: true, chunkIndex: true, content: true, createdAt: true },
    })));

    this.telemetry.publish(classId, {
      type: 'ingest.completed',
      runId,
      room: 'ingest',
      status: 'COMPLETED',
      details: `${saved.length} trecho(s) indexados (${ingestMode})`,
      timestamp: new Date().toISOString(),
    });

    return {
      chunks: saved,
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
