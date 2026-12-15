import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  LearningGapKind,
  LearningGapStatus,
  Prisma,
  StudentReviewTrackStatus,
  StudentStudySignalType,
} from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AccessService } from './access.service';
import { AiInternalGuard } from './ai-bridge';
import { AuthRequest, SessionGuard } from './auth';
import { PrismaService } from './prisma.service';
import { eligibleRagChunkWhere, searchRagChunks } from './rag-ingest';

const INTERNAL_LABEL_RE = /\b(tentativa_cola|erro_conceitual|duvida_recorrente|gabarito|resposta\s+pronta|cola)\b/gi;
const REQUIRED_PROGRESS_FOR_RESOLUTION = 2;

export type ReviewTrackDeliveryStatus = 'READY' | 'FALLBACK_DETERMINISTIC';

export function sanitizeGapForStudent(description: string, kind: LearningGapKind): string {
  if (kind === LearningGapKind.tentativa_cola) {
    return 'Praticar a resolução passo a passo com autonomia usando pistas do material da disciplina.';
  }
  const cleaned = (description || '').replace(INTERNAL_LABEL_RE, 'estudo guiado').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return kind === LearningGapKind.erro_conceitual
      ? 'Revisar os conceitos-base deste tema com exemplos guiados do acervo.'
      : 'Reforçar os pontos que geraram dúvida recorrente com exercícios curtos.';
  }
  if (kind === LearningGapKind.erro_conceitual) {
    return cleaned.replace(/^Poss[ií]vel\s+estudo\s+guiado/i, 'Ponto de revisão conceitual');
  }
  return cleaned;
}

export function normalizeTopicKey(topic: string): string {
  return (topic || '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildDeterministicReviewSteps(
  targetTopic: string,
  chunks: Array<{ id: string; title: string; content: string }>,
) {
  const anchorChunk = chunks[0];
  const secondChunk = chunks[1] || anchorChunk;
  const citationIds = chunks.slice(0, 3).map(c => c.id);
  return [
    {
      step: 1,
      title: `Retomar a base de ${targetTopic}`,
      instruction: anchorChunk
        ? `Releia o trecho "${anchorChunk.title}" e destaque com suas palavras a ideia central.`
        : `Revise os conceitos essenciais de ${targetTopic} no material da disciplina.`,
      chunkIds: anchorChunk ? [anchorChunk.id] : [],
    },
    {
      step: 2,
      title: 'Conectar causa e exemplo',
      instruction: secondChunk
        ? `Compare o trecho "${secondChunk.title}" com um exemplo prático e anote o que mais gerou dúvida.`
        : `Explique em 2 frases um exemplo concreto de ${targetTopic}.`,
      chunkIds: secondChunk ? [secondChunk.id] : [],
    },
    {
      step: 3,
      title: 'Checagem de progresso autônomo',
      instruction: `Responda a uma pergunta guiada sobre ${targetTopic} sem consultar resposta pronta para registrar progresso.`,
      chunkIds: citationIds,
    },
  ];
}

export class RequestStudentReviewTrackDto {
  @IsOptional()
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  targetTopic?: string;
}

export class ResolveStudentGapDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  targetTopic!: string;
}

export class InternalReviewContextQueryDto {
  @IsUUID('4') userId!: string;
  @IsUUID('4') subjectId!: string;
}

export class InternalSaveReviewTrackDto {
  @IsUUID('4') userId!: string;
  @IsUUID('4') subjectId!: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  targetTopic!: string;
  @IsIn(['READY', 'FALLBACK_DETERMINISTIC'])
  trackStatus!: ReviewTrackDeliveryStatus;
  @IsArray()
  @IsUUID('4', { each: true })
  allowedChunkIds!: string[];
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  gapIds?: string[];
  @IsArray()
  steps!: Record<string, unknown>[];
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  summary?: string;
  @IsOptional()
  @IsString()
  @MaxLength(40)
  sourceMode?: string;
  @IsOptional()
  @IsString()
  @MaxLength(120)
  modelUsed?: string;
}

export class InternalResolveGapsDto {
  @IsUUID('4') userId!: string;
  @IsUUID('4') subjectId!: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  targetTopic!: string;
}

@Injectable()
export class ReviewTracksService {
  constructor(private readonly db: PrismaService) {}

  async consolidateStudentGaps(input: { studentId: string; classId: string; subjectId: string }) {
    const [subject, openGaps, studyRecords] = await Promise.all([
      this.db.subject.findFirst({
        where: { id: input.subjectId, classId: input.classId },
        select: { id: true, name: true },
      }),
      this.db.learningGap.findMany({
        where: {
          studentId: input.studentId,
          classId: input.classId,
          subjectId: input.subjectId,
          status: { in: [LearningGapStatus.aberta, LearningGapStatus.em_revisao] },
        },
        select: { id: true, kind: true, status: true, topic: true, description: true, createdAt: true },
        orderBy: [{ createdAt: 'desc' }],
        take: 50,
      }),
      this.db.studentStudyRecord.findMany({
        where: {
          studentId: input.studentId,
          classId: input.classId,
          subjectId: input.subjectId,
        },
        select: { id: true, topic: true, signalType: true, createdAt: true },
        orderBy: [{ createdAt: 'desc' }],
        take: 100,
      }),
    ]);

    const fallbackTopic = studyRecords[0]?.topic || subject?.name || 'Revisão geral';
    const progressByTopic = new Map<string, number>();
    const attentionByTopic = new Map<string, number>();
    for (const record of studyRecords) {
      const key = normalizeTopicKey(record.topic);
      if (record.signalType === StudentStudySignalType.progresso) {
        progressByTopic.set(key, (progressByTopic.get(key) || 0) + 1);
      } else {
        attentionByTopic.set(key, (attentionByTopic.get(key) || 0) + 1);
      }
    }

    const groups = new Map<string, {
      topic: string;
      gapIds: string[];
      statuses: Set<LearningGapStatus>;
      studentFriendlyNotes: string[];
      gapCount: number;
      attentionSignals: number;
      progressCount: number;
      isRecurrent: boolean;
    }>();

    for (const gap of openGaps) {
      const topic = (gap.topic || '').trim() || fallbackTopic;
      const key = normalizeTopicKey(topic);
      const current = groups.get(key) || {
        topic,
        gapIds: [],
        statuses: new Set<LearningGapStatus>(),
        studentFriendlyNotes: [],
        gapCount: 0,
        attentionSignals: attentionByTopic.get(key) || 0,
        progressCount: progressByTopic.get(key) || 0,
        isRecurrent: false,
      };
      current.gapIds.push(gap.id);
      current.statuses.add(gap.status);
      current.gapCount += 1;
      const safeNote = sanitizeGapForStudent(gap.description, gap.kind);
      if (!current.studentFriendlyNotes.includes(safeNote)) {
        current.studentFriendlyNotes.push(safeNote);
      }
      current.isRecurrent = current.gapCount >= 2 || current.attentionSignals >= 2;
      groups.set(key, current);
    }

    const consolidatedTopics = [...groups.values()]
      .sort((a, b) => Number(b.isRecurrent) - Number(a.isRecurrent) || b.gapCount - a.gapCount || a.topic.localeCompare(b.topic))
      .map(item => ({
        topic: item.topic,
        gapIds: item.gapIds,
        statuses: [...item.statuses],
        gapCount: item.gapCount,
        progressCount: item.progressCount,
        isRecurrent: item.isRecurrent,
        studentFriendlyNotes: item.studentFriendlyNotes,
      }));

    const primaryTopic = consolidatedTopics[0]?.topic || fallbackTopic;
    let chunks = await searchRagChunks(this.db, {
      classId: input.classId,
      subjectId: input.subjectId,
      query: primaryTopic,
      limit: 6,
    });
    if (!chunks.length) {
      chunks = await this.db.ragDocumentChunk.findMany({
        where: eligibleRagChunkWhere(input.classId, input.subjectId),
        orderBy: [{ chunkIndex: 'asc' }, { createdAt: 'asc' }],
        take: 6,
      });
    }

    return {
      subjectName: subject?.name || '',
      primaryTopic,
      consolidatedTopics,
      allowedChunkIds: chunks.map(c => c.id),
      chunks: chunks.map(c => ({
        id: c.id,
        title: c.title,
        sourceName: c.sourceName,
        chunkIndex: c.chunkIndex,
        pageNumber: c.pageNumber ?? null,
        content: c.content,
      })),
    };
  }

  async saveReviewTrack(input: {
    studentId: string;
    classId: string;
    subjectId: string;
    targetTopic: string;
    trackStatus: ReviewTrackDeliveryStatus;
    allowedChunkIds: string[];
    gapIds?: string[];
    steps: Record<string, unknown>[];
    summary?: string;
    sourceMode?: string;
    modelUsed?: string;
  }) {
    const cleanTopic = input.targetTopic.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!cleanTopic) throw new BadRequestException('Informe o tópico alvo da trilha de revisão.');

    return this.db.$transaction(async tx => {
      const requestedChunkIds = [...new Set((input.allowedChunkIds || []).filter(Boolean))];
      const eligibleChunkRows = requestedChunkIds.length
        ? await tx.ragDocumentChunk.findMany({
          where: {
            id: { in: requestedChunkIds },
            ...eligibleRagChunkWhere(input.classId, input.subjectId),
          },
          select: { id: true },
        })
        : [];
      const eligibleSet = new Set(eligibleChunkRows.map(c => c.id));
      const verifiedChunkIds = requestedChunkIds.filter(id => eligibleSet.has(id));

      const existing = await tx.studentReviewTrack.findFirst({
        where: {
          studentId: input.studentId,
          classId: input.classId,
          subjectId: input.subjectId,
          targetTopic: cleanTopic,
          status: StudentReviewTrackStatus.ativa,
        },
        orderBy: { updatedAt: 'desc' },
      });

      const statePayload: Prisma.InputJsonValue = {
        trackStatus: input.trackStatus,
        allowedChunkIds: verifiedChunkIds,
        gapIds: input.gapIds ?? [],
        steps: input.steps as Prisma.InputJsonValue,
        summary: input.summary || `Trilha de revisão guiada sobre ${cleanTopic}.`,
        sourceMode: input.sourceMode || (input.trackStatus === 'READY' ? 'gemini' : 'deterministic_no_ai'),
        modelUsed: input.modelUsed || (input.trackStatus === 'READY' ? 'adk_review_graph' : 'deterministic'),
      };

      const track = existing
        ? await tx.studentReviewTrack.update({
          where: { id: existing.id },
          data: {
            stateJson: statePayload,
            iterationCount: { increment: 1 },
          },
        })
        : await tx.studentReviewTrack.create({
          data: {
            studentId: input.studentId,
            classId: input.classId,
            subjectId: input.subjectId,
            targetTopic: cleanTopic,
            stateJson: statePayload,
            status: StudentReviewTrackStatus.ativa,
            iterationCount: 1,
          },
        });

      let targetGapIds: string[] = [];
      if (input.gapIds?.length) {
        targetGapIds = input.gapIds;
      } else {
        const cleanTopicKey = normalizeTopicKey(cleanTopic);
        const candidateGaps = await tx.learningGap.findMany({
          where: {
            studentId: input.studentId,
            classId: input.classId,
            subjectId: input.subjectId,
            status: LearningGapStatus.aberta,
          },
          select: { id: true, topic: true },
        });
        targetGapIds = candidateGaps
          .filter(g => !g.topic || normalizeTopicKey(g.topic) === cleanTopicKey)
          .map(g => g.id);
      }

      const transitioned = targetGapIds.length
        ? await tx.learningGap.updateMany({
          where: {
            id: { in: targetGapIds },
            studentId: input.studentId,
            classId: input.classId,
            subjectId: input.subjectId,
            status: LearningGapStatus.aberta,
          },
          data: { status: LearningGapStatus.em_revisao },
        })
        : { count: 0 };

      return {
        track,
        transitionedGapsCount: transitioned.count,
      };
    });
  }

  async evaluateAndResolveGaps(input: {
    studentId: string;
    classId: string;
    subjectId: string;
    targetTopic: string;
  }) {
    const targetKey = normalizeTopicKey(input.targetTopic);
    const progressRecords = await this.db.studentStudyRecord.findMany({
      where: {
        studentId: input.studentId,
        classId: input.classId,
        subjectId: input.subjectId,
        signalType: StudentStudySignalType.progresso,
      },
      select: { id: true, topic: true },
    });
    const matchingProgressCount = progressRecords.filter(r => normalizeTopicKey(r.topic) === targetKey).length;
    if (matchingProgressCount < REQUIRED_PROGRESS_FOR_RESOLUTION) {
      return {
        resolved: false,
        resolvedCount: 0,
        progressCount: matchingProgressCount,
        requiredProgress: REQUIRED_PROGRESS_FOR_RESOLUTION,
      };
    }

    const now = new Date();
    const [openGaps, activeTracks] = await Promise.all([
      this.db.learningGap.findMany({
        where: {
          studentId: input.studentId,
          classId: input.classId,
          subjectId: input.subjectId,
          status: { in: [LearningGapStatus.aberta, LearningGapStatus.em_revisao] },
        },
        select: { id: true, topic: true },
      }),
      this.db.studentReviewTrack.findMany({
        where: {
          studentId: input.studentId,
          classId: input.classId,
          subjectId: input.subjectId,
          status: StudentReviewTrackStatus.ativa,
        },
        select: { id: true, targetTopic: true },
      }),
    ]);
    const matchingGapIds = openGaps
      .filter(g => !g.topic || normalizeTopicKey(g.topic) === targetKey)
      .map(g => g.id);
    const matchingTrackIds = activeTracks
      .filter(t => normalizeTopicKey(t.targetTopic) === targetKey)
      .map(t => t.id);

    const resolvedCount = await this.db.$transaction(async tx => {
      let count = 0;
      if (matchingGapIds.length) {
        const res = await tx.learningGap.updateMany({
          where: {
            id: { in: matchingGapIds },
            status: { in: [LearningGapStatus.aberta, LearningGapStatus.em_revisao] },
          },
          data: { status: LearningGapStatus.resolvida, resolvedAt: now },
        });
        count = res.count;
      }
      if (matchingTrackIds.length) {
        await tx.studentReviewTrack.updateMany({
          where: {
            id: { in: matchingTrackIds },
            status: StudentReviewTrackStatus.ativa,
          },
          data: { status: StudentReviewTrackStatus.concluida },
        });
      }
      return count;
    });

    return {
      resolved: true,
      resolvedCount,
      resolvedAt: now.toISOString(),
      progressCount: matchingProgressCount,
      requiredProgress: REQUIRED_PROGRESS_FOR_RESOLUTION,
    };
  }

  async getStudentTracks(input: { studentId: string; classId: string; subjectId: string }) {
    const [consolidated, tracks] = await Promise.all([
      this.consolidateStudentGaps(input),
      this.db.studentReviewTrack.findMany({
        where: {
          studentId: input.studentId,
          classId: input.classId,
          subjectId: input.subjectId,
        },
        orderBy: [{ updatedAt: 'desc' }],
        take: 10,
      }),
    ]);
    return {
      subjectName: consolidated.subjectName,
      primaryTopic: consolidated.primaryTopic,
      allowedChunkIds: consolidated.allowedChunkIds,
      consolidatedTopics: consolidated.consolidatedTopics,
      activeTrack: tracks.find(t => t.status === StudentReviewTrackStatus.ativa) || tracks[0] || null,
      tracks,
    };
  }
}

export function toStudentTrackResponse(track: {
  id: string;
  targetTopic: string;
  status: StudentReviewTrackStatus;
  iterationCount: number;
  updatedAt: Date;
  stateJson: Prisma.JsonValue;
} | null) {
  if (!track) return null;
  const raw = (track.stateJson && typeof track.stateJson === 'object' && !Array.isArray(track.stateJson))
    ? track.stateJson as Record<string, unknown>
    : {};
  return {
    id: track.id,
    targetTopic: track.targetTopic,
    status: track.status,
    iterationCount: track.iterationCount,
    updatedAt: track.updatedAt,
    stateJson: {
      ...(raw.trackStatus !== undefined ? { trackStatus: raw.trackStatus } : {}),
      ...(raw.summary !== undefined ? { summary: raw.summary } : {}),
      ...(raw.steps !== undefined ? { steps: raw.steps } : {}),
      ...(raw.allowedChunkIds !== undefined ? { allowedChunkIds: raw.allowedChunkIds } : {}),
    },
  };
}

function toStudentTopicResponse<T extends { gapIds?: string[] }>(topic: T): Omit<T, 'gapIds'> {
  const { gapIds: _omitted, ...safe } = topic;
  return safe;
}

@Controller('student/subjects')
@UseGuards(SessionGuard)
export class StudentReviewTracksController {
  constructor(
    private readonly db: PrismaService,
    private readonly tracks: ReviewTracksService,
  ) {}

  private async resolveEnrolledStudent(subjectId: string, req: AuthRequest) {
    if (!req.principal.roles.includes('student')) {
      throw new ForbiddenException('Apenas estudantes podem consultar sua trilha de revisão.');
    }
    const subject = await this.db.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, name: true, classId: true },
    });
    const student = subject
      ? await this.db.student.findFirst({
        where: { accountId: req.principal.id, enrollments: { some: { classId: subject.classId, active: true } } },
        select: { id: true },
      })
      : null;
    if (!subject || !student) {
      throw new ForbiddenException('Disciplina fora das suas turmas com matrícula ativa.');
    }
    return { studentId: student.id, classId: subject.classId, subjectId: subject.id };
  }

  @Get(':subjectId/review-track')
  async getTrack(
    @Param('subjectId', ParseUUIDPipe) subjectId: string,
    @Req() req: AuthRequest,
  ) {
    const scope = await this.resolveEnrolledStudent(subjectId, req);
    const result = await this.tracks.getStudentTracks(scope);
    return {
      subjectName: result.subjectName,
      primaryTopic: result.primaryTopic,
      allowedChunkIds: result.allowedChunkIds,
      consolidatedTopics: result.consolidatedTopics.map(toStudentTopicResponse),
      activeTrack: toStudentTrackResponse(result.activeTrack),
      tracks: result.tracks.map(toStudentTrackResponse),
    };
  }

  @Post(':subjectId/review-track')
  async requestTrack(
    @Param('subjectId', ParseUUIDPipe) subjectId: string,
    @Body() dto: RequestStudentReviewTrackDto,
    @Req() req: AuthRequest,
  ) {
    const scope = await this.resolveEnrolledStudent(subjectId, req);
    const consolidated = await this.tracks.consolidateStudentGaps(scope);
    const targetTopic = dto.targetTopic || consolidated.primaryTopic;
    const topicGroup = consolidated.consolidatedTopics.find(
      item => normalizeTopicKey(item.topic) === normalizeTopicKey(targetTopic),
    );
    const steps = buildDeterministicReviewSteps(targetTopic, consolidated.chunks);
    const saved = await this.tracks.saveReviewTrack({
      ...scope,
      targetTopic,
      trackStatus: 'FALLBACK_DETERMINISTIC',
      allowedChunkIds: consolidated.allowedChunkIds,
      gapIds: topicGroup?.gapIds,
      steps,
      summary: `Trilha de revisão ancorada no material de ${consolidated.subjectName || 'estudo'} sobre ${targetTopic}.`,
      sourceMode: 'deterministic_no_ai',
      modelUsed: 'deterministic',
    });
    return {
      track: toStudentTrackResponse(saved.track),
      transitionedGapsCount: saved.transitionedGapsCount,
      allowedChunkIds: consolidated.allowedChunkIds,
      consolidatedTopics: consolidated.consolidatedTopics.map(toStudentTopicResponse),
    };
  }

  @Post(':subjectId/review-track/resolve')
  async resolveTrackGaps(
    @Param('subjectId', ParseUUIDPipe) subjectId: string,
    @Body() dto: ResolveStudentGapDto,
    @Req() req: AuthRequest,
  ) {
    const scope = await this.resolveEnrolledStudent(subjectId, req);
    return this.tracks.evaluateAndResolveGaps({ ...scope, targetTopic: dto.targetTopic });
  }
}

@Controller('internal/ai')
@UseGuards(AiInternalGuard)
export class InternalReviewTracksController {
  constructor(
    private readonly db: PrismaService,
    private readonly access: AccessService,
    private readonly tracks: ReviewTracksService,
  ) {}

  private async authorizeStudentScope(classId: string, subjectId: string, userId: string, studentId: string) {
    const account = await this.db.account.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, active: true, roles: { select: { role: true } } },
    });
    const roles = account?.roles.map(item => item.role) ?? [];
    const isStaff = roles.some(role => ['teacher', 'admin', 'coordinator', 'director'].includes(role));
    const isStudent = roles.includes('student');
    if (!account?.active || (!isStaff && !isStudent)) {
      throw new ForbiddenException('Contexto pedagógico inválido.');
    }
    if (isStaff) {
      await this.access.requireClass(classId, { id: account.id, name: account.name, email: account.email, roles });
      const enrolled = await this.db.enrollment.findFirst({
        where: { classId, studentId, active: true },
        select: { studentId: true },
      });
      if (!enrolled) {
        throw new ForbiddenException('Estudante sem matrícula ativa nesta turma.');
      }
    } else {
      const enrollment = await this.db.enrollment.findFirst({
        where: { classId, active: true, student: { accountId: account.id } },
        select: { studentId: true },
      });
      if (!enrollment || enrollment.studentId !== studentId) {
        throw new ForbiddenException('Estudante fora do contexto autorizado.');
      }
    }
    if (!await this.db.subject.findFirst({ where: { id: subjectId, classId }, select: { id: true } })) {
      throw new ForbiddenException('Disciplina fora do contexto autorizado.');
    }
  }

  @Get('classes/:classId/students/:studentId/review-context')
  async reviewContext(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Query() query: InternalReviewContextQueryDto,
  ) {
    await this.authorizeStudentScope(classId, query.subjectId, query.userId, studentId);
    const [consolidated, activeTrack] = await Promise.all([
      this.tracks.consolidateStudentGaps({ studentId, classId, subjectId: query.subjectId }),
      this.db.studentReviewTrack.findFirst({
        where: { studentId, classId, subjectId: query.subjectId, status: StudentReviewTrackStatus.ativa },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);
    return { ...consolidated, activeTrack };
  }

  @Post('classes/:classId/students/:studentId/review-tracks')
  async saveTrack(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: InternalSaveReviewTrackDto,
  ) {
    await this.authorizeStudentScope(classId, dto.subjectId, dto.userId, studentId);
    return this.tracks.saveReviewTrack({
      studentId,
      classId,
      subjectId: dto.subjectId,
      targetTopic: dto.targetTopic,
      trackStatus: dto.trackStatus,
      allowedChunkIds: dto.allowedChunkIds,
      gapIds: dto.gapIds,
      steps: dto.steps,
      summary: dto.summary,
      sourceMode: dto.sourceMode,
      modelUsed: dto.modelUsed,
    });
  }

  @Post('classes/:classId/students/:studentId/learning-gaps/resolve')
  async resolveGaps(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: InternalResolveGapsDto,
  ) {
    await this.authorizeStudentScope(classId, dto.subjectId, dto.userId, studentId);
    return this.tracks.evaluateAndResolveGaps({
      studentId,
      classId,
      subjectId: dto.subjectId,
      targetTopic: dto.targetTopic,
    });
  }
}
