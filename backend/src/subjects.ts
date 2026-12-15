import { Body, ConflictException, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUrl, MaxLength, MinLength } from 'class-validator';
import { Prisma, RagDocumentStatus } from '@prisma/client';
import { AuthRequest, SessionGuard } from './auth';
import { AccessService } from './access.service';
import { PrismaService } from './prisma.service';
import { eligibleRagChunkWhere } from './rag-ingest';

export const OFFICIAL_NOTEBOOKLM_URL =
  process.env.CORTEX_DEFAULT_NOTEBOOKLM_URL
  || 'https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774';

export type NotebookLmAvailabilityState = 'online' | 'auth_required' | 'unreachable' | 'unverified';

export interface NotebookLmAvailability {
  state: NotebookLmAvailabilityState;
  reachable: boolean;
  statusCode: number | null;
  checkedAt: string;
  latencyMs: number;
  cached: boolean;
}

const NOTEBOOKLM_CACHE_TTL_MS = 5 * 60 * 1000;
const NOTEBOOKLM_PROBE_TIMEOUT_MS = 850;
const notebookLmProbeCache = new Map<string, { value: NotebookLmAvailability; expiresAt: number }>();

export function clearNotebookLmProbeCache() {
  notebookLmProbeCache.clear();
}

export async function checkNotebookLmAvailability(url: string): Promise<NotebookLmAvailability> {
  const checkedAt = new Date().toISOString();
  if (process.env.CORTEX_SKIP_NOTEBOOKLM_PROBE === '1') {
    return {
      state: 'unverified',
      reachable: true,
      statusCode: null,
      checkedAt,
      latencyMs: 0,
      cached: false,
    };
  }

  const now = Date.now();
  const cached = notebookLmProbeCache.get(url);
  if (cached && cached.expiresAt > now) {
    return { ...cached.value, cached: true };
  }

  const startedAt = Date.now();
  let statusCode: number | null = null;
  let state: NotebookLmAvailabilityState = 'unreachable';
  let reachable = false;

  try {
    let response = await fetch(url, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(NOTEBOOKLM_PROBE_TIMEOUT_MS),
    });
    if (response.status === 405) {
      await response.body?.cancel();
      response = await fetch(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(NOTEBOOKLM_PROBE_TIMEOUT_MS),
      });
    }
    statusCode = response.status;
    await response.body?.cancel();
    if (statusCode >= 200 && statusCode < 300) {
      state = 'online';
      reachable = true;
    } else if ((statusCode >= 300 && statusCode < 400) || statusCode === 401 || statusCode === 403) {
      state = 'auth_required';
      reachable = true;
    } else {
      state = 'unreachable';
      reachable = false;
    }
  } catch {
    state = 'unreachable';
    reachable = false;
  }

  const result: NotebookLmAvailability = {
    state,
    reachable,
    statusCode,
    checkedAt,
    latencyMs: Math.min(900, Math.max(1, Date.now() - startedAt)),
    cached: false,
  };
  notebookLmProbeCache.set(url, { value: result, expiresAt: Date.now() + NOTEBOOKLM_CACHE_TTL_MS });
  return result;
}

export function resolveSubjectNotebookUrl(url?: string | null): string {
  const trimmed = url?.trim();
  return trimmed || OFFICIAL_NOTEBOOKLM_URL;
}

export class CreateSubjectDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsOptional() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(2048) notebookLmUrl?: string | null;
}

export class UpdateSubjectDto {
  @IsOptional() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(2048) notebookLmUrl?: string | null;
}

@Controller() @UseGuards(SessionGuard)
export class SubjectsController {
  constructor(private readonly db: PrismaService, private readonly access: AccessService) {}

  private requireWriter(req: AuthRequest) {
    if (!req.principal.roles.some(role => role === 'teacher' || role === 'admin')) {
      throw new ForbiddenException('Apenas docentes podem gerenciar disciplinas.');
    }
  }

  @Get('classes/:classId/subjects')
  async list(@Param('classId', ParseUUIDPipe) classId: string, @Req() req: AuthRequest) {
    await this.access.requireClass(classId, req.principal);
    const items = await this.db.subject.findMany({
      where: { classId },
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: {
            ragChunks: {
              where: {
                OR: [{ documentId: null }, { document: { status: RagDocumentStatus.COMPLETED } }],
              },
            },
          },
        },
      },
    });
    return items.map(({ _count, ...item }) => ({
      ...item,
      ragChunkCount: _count.ragChunks,
      customNotebookLmUrl: item.notebookLmUrl ?? null,
      institutionalNotebookLmUrl: OFFICIAL_NOTEBOOKLM_URL,
      notebookLmUrl: resolveSubjectNotebookUrl(item.notebookLmUrl),
    }));
  }

  @Get('classes/:classId/subjects/:subjectId/notebooklm')
  async notebookLmSpace(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Param('subjectId', ParseUUIDPipe) subjectId: string,
    @Req() req: AuthRequest,
  ) {
    await this.access.requireClass(classId, req.principal);
    const subject = await this.db.subject.findFirst({
      where: { id: subjectId, classId },
      select: { id: true, name: true, notebookLmUrl: true },
    });
    if (!subject) throw new NotFoundException('Disciplina não encontrada nesta turma.');
    const notebookLmUrl = resolveSubjectNotebookUrl(subject.notebookLmUrl);
    const [ragChunkCount, chunkRecords, availability] = await Promise.all([
      this.db.ragDocumentChunk.count({ where: eligibleRagChunkWhere(classId, subjectId) }),
      this.db.ragDocumentChunk.findMany({
        where: eligibleRagChunkWhere(classId, subjectId),
        orderBy: [{ createdAt: 'desc' }, { chunkIndex: 'asc' }],
        take: 250,
        select: { id: true, title: true, sourceName: true, chunkIndex: true, createdAt: true },
      }),
      checkNotebookLmAvailability(notebookLmUrl),
    ]);

    const sourceGroups = new Map<string, {
      title: string;
      sourceName: string;
      chunkCount: number;
      latestChunkId: string;
      indexedAt: string;
    }>();
    for (const chunk of chunkRecords) {
      const key = `${chunk.title}::${chunk.sourceName}`;
      const existing = sourceGroups.get(key);
      if (existing) {
        existing.chunkCount += 1;
      } else {
        sourceGroups.set(key, {
          title: chunk.title,
          sourceName: chunk.sourceName,
          chunkCount: 1,
          latestChunkId: chunk.id,
          indexedAt: chunk.createdAt.toISOString(),
        });
      }
    }
    const recentSources = Array.from(sourceGroups.values()).slice(0, 6);
    const latestIndexedAt = chunkRecords[0]?.createdAt.toISOString() ?? null;
    const status = availability.state === 'unreachable'
      ? `Link indisponível · ${ragChunkCount} trecho(s) no acervo local`
      : availability.state === 'unverified'
        ? `Verificação offline · ${ragChunkCount} trecho(s) no acervo local`
        : `Caderno disponível · ${ragChunkCount} trecho(s) indexado(s)`;

    return {
      subjectId: subject.id,
      subjectName: subject.name,
      notebookLmUrl,
      customNotebookLmUrl: subject.notebookLmUrl ?? null,
      institutionalNotebookLmUrl: OFFICIAL_NOTEBOOKLM_URL,
      isOfficialDefault: !subject.notebookLmUrl || subject.notebookLmUrl === OFFICIAL_NOTEBOOKLM_URL,
      status,
      ragChunkCount,
      documentCount: sourceGroups.size,
      latestIndexedAt,
      recentSources,
      availability,
      syncHook: {
        ready: true,
        targetEndpoint: `/api/classes/${classId}/rag-chunks`,
        acceptedFormats: ['pdf', 'docx', 'txt', 'md', 'png', 'jpg', 'jpeg', 'webp'],
      },
    };
  }

  @Post('classes/:classId/subjects')
  async create(@Param('classId', ParseUUIDPipe) classId: string, @Body() dto: CreateSubjectDto, @Req() req: AuthRequest) {
    this.requireWriter(req);
    await this.access.requireClass(classId, req.principal);
    try {
      return await this.db.subject.create({
        data: {
          classId,
          name: dto.name,
          notebookLmUrl: dto.notebookLmUrl || OFFICIAL_NOTEBOOKLM_URL,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Já existe uma disciplina com esse nome nesta turma.');
      }
      throw error;
    }
  }

  @Patch('subjects/:id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSubjectDto, @Req() req: AuthRequest) {
    this.requireWriter(req);
    const subject = await this.db.subject.findUnique({ where: { id } });
    if (!subject) throw new NotFoundException('Disciplina não encontrada.');
    await this.access.requireClass(subject.classId, req.principal);
    try {
      return await this.db.subject.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.notebookLmUrl !== undefined ? { notebookLmUrl: dto.notebookLmUrl || null } : {}),
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Já existe uma disciplina com esse nome nesta turma.');
      }
      throw error;
    }
  }

  @Delete('subjects/:id')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest) {
    this.requireWriter(req);
    const subject = await this.db.subject.findUnique({ where: { id }, select: { id: true, classId: true } });
    if (!subject) throw new NotFoundException('Disciplina não encontrada.');
    await this.access.requireClass(subject.classId, req.principal);
    await this.db.subject.delete({ where: { id } });
    return { message: 'Disciplina removida.' };
  }
}
