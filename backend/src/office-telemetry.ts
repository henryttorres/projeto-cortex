import {
  BadGatewayException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  MessageEvent,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Sse,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import { Observable, filter, from, map, switchMap } from 'rxjs';
import { sanitizeStreamCloseText } from './ai-bridge';
import { AuthRequest, SessionGuard } from './auth';
import { AccessService } from './access.service';
import { OfficeEvent, OfficeTelemetryService } from './office-stream.service';
import { PrismaService } from './prisma.service';
import { searchRagChunks } from './rag-ingest';
import { checkNotebookLmAvailability, resolveSubjectNotebookUrl } from './subjects';

export { OfficeTelemetryService };

const SEED_IDS = ['#teste1', '#teste2', '#teste3', '#teste4', '#teste5'] as const;
type SeedId = typeof SEED_IDS[number];
const execFileAsync = promisify(execFile);

interface SeedTraceEntry {
  room: string;
  status: string;
  details: string;
  timestamp: string;
}

interface SeedEvaluationResult {
  seed_id: string;
  status: 'PASS' | 'FAIL';
  office_trace: SeedTraceEntry[];
}

interface SeedEvaluationReport {
  mode: string;
  summary: { total: number; passed: number; failed: number };
  results: SeedEvaluationResult[];
}

type AiSourceMode = 'gemini' | 'gemini_lite' | 'ollama_local' | 'deterministic_no_ai';
type ModelOverride = 'auto' | 'gemini' | 'gemini_lite' | 'ollama_local';
interface TokenUsageSummary {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  tokensPerSecond: number | null;
}
interface AiSourceMetadata {
  sourceMode: AiSourceMode;
  modelUsed: string;
  isAiGenerated: boolean;
  selectionMode?: 'auto' | 'manual';
  fallbackReason?: string;
  usage?: TokenUsageSummary;
}

const SESSION_TOKEN_BUDGET = Math.max(1000, Number(process.env.CORTEX_SESSION_TOKEN_BUDGET ?? 32000) || 32000);
const MODEL_OVERRIDES: readonly ModelOverride[] = ['auto', 'gemini', 'gemini_lite', 'ollama_local'];

class AdkUnavailableError extends Error {}

const AI_SOURCE_MODES = new Set<AiSourceMode>([
  'gemini',
  'gemini_lite',
  'ollama_local',
  'deterministic_no_ai',
]);

export class RunSeedDto {
  @IsUUID('4') classId!: string;
  @IsIn(SEED_IDS) seedId!: SeedId;
}

export class OfficeStateQueryDto {
  @IsUUID('4') classId!: string;
}

export class OfficeChatHistoryItemDto {
  @IsIn(['user', 'assistant']) role!: 'user' | 'assistant';
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(2000) text!: string;
}

export class OfficeChatDto {
  @IsUUID('4') classId!: string;
  @IsUUID('4') subjectId!: string;
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(1) @MaxLength(4000) message!: string;
  @IsOptional()
  @IsIn(['coordinator', 'professor', 'bugger', 'personas', 'ingest', 'security', 'supervisor', 'customer'])
  targetAgent?: string;
  @IsOptional()
  @IsIn(MODEL_OVERRIDES)
  modelOverride?: ModelOverride;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => OfficeChatHistoryItemDto)
  history?: OfficeChatHistoryItemDto[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSeedTraceEntry(value: unknown): value is SeedTraceEntry {
  return isRecord(value)
    && typeof value.room === 'string'
    && typeof value.status === 'string'
    && typeof value.details === 'string'
    && typeof value.timestamp === 'string';
}

function parseAdkEvent(value: string): Record<string, unknown> {
  let event: unknown;
  try {
    event = JSON.parse(value);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new BadGatewayException('O servico ADK retornou um evento invalido.');
    }
    throw error;
  }
  if (!isRecord(event)) throw new BadGatewayException('O servico ADK retornou um evento invalido.');
  return event;
}

function parseSseBlock(block: string): Record<string, unknown> | null {
  const data = block
    .split(/\r?\n/)
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trimStart())
    .join('\n');
  return data ? parseAdkEvent(data) : null;
}

async function* readAdkEvents(response: Response): AsyncGenerator<Record<string, unknown>> {
  if (!response.body) throw new AdkUnavailableError('O ADK nao enviou um fluxo de eventos.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (error) {
        if (error instanceof Error) {
          throw new AdkUnavailableError('O fluxo de eventos do ADK foi interrompido ou excedeu o tempo limite.');
        }
        throw error;
      }
      const { done, value } = chunk;
      buffer += decoder.decode(value, { stream: !done });
      let separator = /\r?\n\r?\n/.exec(buffer);
      while (separator) {
        const block = buffer.slice(0, separator.index);
        buffer = buffer.slice(separator.index + separator[0].length);
        const event = parseSseBlock(block);
        if (event) yield event;
        separator = /\r?\n\r?\n/.exec(buffer);
      }
      if (done) break;
    }
    if (buffer.trim()) {
      const event = parseSseBlock(buffer);
      if (event) yield event;
    }
  } finally {
    reader.releaseLock();
  }
}

function officeTraceFromAdkEvent(event: Record<string, unknown>): SeedTraceEntry[] {
  const actions = isRecord(event.actions) ? event.actions : {};
  const delta = isRecord(actions.stateDelta)
    ? actions.stateDelta
    : isRecord(actions.state_delta)
      ? actions.state_delta
      : isRecord(event.stateDelta)
        ? event.stateDelta
        : isRecord(event.state_delta)
          ? event.state_delta
          : null;
  if (!delta || !Object.hasOwn(delta, 'office_trace')) return [];
  if (!Array.isArray(delta.office_trace) || !delta.office_trace.every(isSeedTraceEntry)) {
    throw new BadGatewayException('O servico ADK retornou uma transicao de sala invalida.');
  }
  return delta.office_trace;
}

function adkEventText(event: Record<string, unknown>): string {
  if (!isRecord(event.content) || !Array.isArray(event.content.parts)) return '';
  return event.content.parts
    .filter(isRecord)
    .map(part => part.text)
    .filter((text): text is string => typeof text === 'string')
    .join('\n')
    .trim();
}

function adkTurnComplete(event: Record<string, unknown>): boolean {
  return event.turnComplete === true || event.turn_complete === true;
}

function agentMetaFromAdkEvent(event: Record<string, unknown>): { respondingAgent: string; respondingRoom: string } | null {
  const actions = isRecord(event.actions) ? event.actions : {};
  const stateDelta = isRecord(actions.stateDelta)
    ? actions.stateDelta
    : isRecord(actions.state_delta)
      ? actions.state_delta
      : {};
  const metadata = isRecord(event.customMetadata)
    ? event.customMetadata
    : isRecord(event.custom_metadata)
      ? event.custom_metadata
      : stateDelta;
  if (typeof metadata.respondingAgent === 'string' && typeof metadata.respondingRoom === 'string') {
    return { respondingAgent: metadata.respondingAgent, respondingRoom: metadata.respondingRoom };
  }
  return null;
}

function defaultAgentFromAuthor(author: string): { respondingAgent: string; respondingRoom: string } {
  if (author === 'bugger_agent') return { respondingAgent: 'bugger', respondingRoom: 'bugger' };
  if (author === 'personas_agent') return { respondingAgent: 'personas', respondingRoom: 'personas' };
  if (author === 'ingest_agent') return { respondingAgent: 'ingest', respondingRoom: 'ingest' };
  if (author === 'security_agent') return { respondingAgent: 'security', respondingRoom: 'security' };
  return { respondingAgent: 'professor', respondingRoom: 'classroom' };
}

function aiSourceFromAdkEvent(event: Record<string, unknown>): AiSourceMetadata | null {
  const actions = isRecord(event.actions) ? event.actions : {};
  const stateDelta = isRecord(actions.stateDelta)
    ? actions.stateDelta
    : isRecord(actions.state_delta)
      ? actions.state_delta
      : {};
  const metadata = isRecord(event.customMetadata)
    ? event.customMetadata
    : isRecord(event.custom_metadata)
      ? event.custom_metadata
      : stateDelta;
  if (
    typeof metadata.sourceMode !== 'string'
    || !AI_SOURCE_MODES.has(metadata.sourceMode as AiSourceMode)
    || typeof metadata.modelUsed !== 'string'
    || typeof metadata.isAiGenerated !== 'boolean'
  ) return null;

  let usage: TokenUsageSummary | undefined;
  if (isRecord(metadata.usage)) {
    const p = Number(metadata.usage.promptTokens ?? 0);
    const o = Number(metadata.usage.outputTokens ?? 0);
    const t = Number(metadata.usage.totalTokens ?? p + o);
    const tpsRaw = metadata.usage.tokensPerSecond;
    usage = {
      promptTokens: Number.isFinite(p) ? p : 0,
      outputTokens: Number.isFinite(o) ? o : 0,
      totalTokens: Number.isFinite(t) ? t : 0,
      tokensPerSecond: typeof tpsRaw === 'number' && Number.isFinite(tpsRaw) ? tpsRaw : null,
    };
  }
  return {
    sourceMode: metadata.sourceMode as AiSourceMode,
    modelUsed: metadata.modelUsed,
    isAiGenerated: metadata.isAiGenerated,
    ...(metadata.selectionMode === 'manual' || metadata.selectionMode === 'auto'
      ? { selectionMode: metadata.selectionMode }
      : {}),
    ...(typeof metadata.fallbackReason === 'string' && metadata.fallbackReason
      ? { fallbackReason: metadata.fallbackReason }
      : {}),
    ...(usage ? { usage } : {}),
  };
}

function isRetryableAdkErrorCode(code: string): boolean {
  return ['429', '503', 'RESOURCE_EXHAUSTED', 'UNAVAILABLE', 'SERVICE_UNAVAILABLE'].includes(code.toUpperCase());
}

function parseSeedReport(value: unknown, seedId: SeedId): SeedEvaluationReport {
  if (
    !isRecord(value)
    || !isRecord(value.summary)
    || !Array.isArray(value.results)
    || value.results.length !== 1
  ) {
    throw new BadGatewayException('O avaliador retornou um relatorio invalido.');
  }
  const summary = value.summary;
  const result = value.results[0];
  if (
    value.mode !== 'deterministic_local'
    || typeof summary.total !== 'number'
    || summary.total !== 1
    || typeof summary.passed !== 'number'
    || (summary.passed !== 0 && summary.passed !== 1)
    || typeof summary.failed !== 'number'
    || (summary.failed !== 0 && summary.failed !== 1)
    || summary.passed + summary.failed !== summary.total
    || !isRecord(result)
    || result.seed_id !== seedId
    || (result.status !== 'PASS' && result.status !== 'FAIL')
    || !Array.isArray(result.office_trace)
    || !result.office_trace.every(isSeedTraceEntry)
    || (result.status === 'PASS' && summary.passed !== 1)
    || (result.status === 'FAIL' && summary.failed !== 1)
  ) {
    throw new BadGatewayException('O avaliador retornou um relatorio incompleto ou inesperado.');
  }
  return {
    mode: 'deterministic_local',
    summary: {
      total: summary.total,
      passed: summary.passed,
      failed: summary.failed,
    },
    results: [
      {
        seed_id: seedId,
        status: result.status === 'PASS' ? 'PASS' : 'FAIL',
        office_trace: result.office_trace.filter(isSeedTraceEntry),
      },
    ],
  };
}

@Injectable()
export class SeedEvaluationService {
  async evaluate(seedId: SeedId): Promise<{
    result: SeedEvaluationResult;
    report: Prisma.InputJsonValue;
  }> {
    const agentDirectory = path.resolve(__dirname, '..', '..', 'ai-agent');
    const executable = process.platform === 'win32'
      ? path.join(agentDirectory, '.venv', 'Scripts', 'python.exe')
      : path.join(agentDirectory, '.venv', 'bin', 'python');
    let stdout: string;
    try {
      ({ stdout } = await execFileAsync(
        executable,
        ['-m', 'cortex_agent.evals.run_seed_evals', '--seed', seedId, '--allow-failures'],
        {
          cwd: agentDirectory,
          timeout: 30000,
          maxBuffer: 2 * 1024 * 1024,
          windowsHide: true,
          env: {
            PATH: process.env.PATH,
            SystemRoot: process.env.SystemRoot,
            TEMP: process.env.TEMP,
            TMP: process.env.TMP,
            PYTHONUTF8: '1',
          },
        },
      ));
    } catch (error) {
      if (error instanceof Error) {
        throw new BadGatewayException('O avaliador local de seeds nao conseguiu executar.');
      }
      throw error;
    }

    let value: unknown;
    try {
      value = JSON.parse(stdout);
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new BadGatewayException('O avaliador local retornou JSON invalido.');
      }
      throw error;
    }
    const parsed = parseSeedReport(value, seedId);
    return {
      result: parsed.results[0],
      report: JSON.parse(stdout) as Prisma.InputJsonValue,
    };
  }
}

@Controller('ai/office')
@UseGuards(SessionGuard)
export class OfficeTelemetryController {
  private readonly logger = new Logger(OfficeTelemetryController.name);

  constructor(
    private readonly db: PrismaService,
    private readonly access: AccessService,
    private readonly telemetry: OfficeTelemetryService,
    private readonly evaluator: SeedEvaluationService,
  ) {}

  private async authorizeTeacher(classId: string, req: AuthRequest): Promise<void> {
    if (!req.principal.roles.some(role => role === 'teacher' || role === 'admin')) {
      throw new ForbiddenException('Este perfil nao pode acessar o escritorio de IA.');
    }
    await this.access.requireClass(classId, req.principal);
  }

  @Post('run-seed')
  async runSeed(@Body() dto: RunSeedDto, @Req() req: AuthRequest) {
    await this.authorizeTeacher(dto.classId, req);
    const runId = randomUUID();
    this.telemetry.publish(dto.classId, {
      type: 'seed.started',
      runId,
      seedId: dto.seedId,
      room: 'personas',
      status: 'RUNNING',
      details: 'Avaliacao deterministica iniciada.',
      timestamp: new Date().toISOString(),
    });

    let persisted = false;
    try {
      const { result, report } = await this.evaluator.evaluate(dto.seedId);
      const run = await this.db.agentSeedRun.create({
        data: {
          id: runId,
          seedId: dto.seedId,
          status: result.status === 'PASS' ? 'passed' : 'failed',
          classId: dto.classId,
          requestedById: req.principal.id,
          report,
        },
        select: { id: true, seedId: true, status: true, createdAt: true },
      });
      persisted = true;

      for (const trace of result.office_trace) {
        this.telemetry.publish(dto.classId, {
          type: 'room.transition',
          runId,
          seedId: dto.seedId,
          ...trace,
        });
      }
      this.telemetry.publish(dto.classId, {
        type: 'seed.completed',
        runId,
        seedId: dto.seedId,
        room: 'supervisor',
        status: run.status.toUpperCase(),
        details: 'Avaliacao concluida e persistida.',
        timestamp: run.createdAt.toISOString(),
      });
      return run;
    } finally {
      if (!persisted) {
        this.telemetry.publish(dto.classId, {
          type: 'seed.failed',
          runId,
          seedId: dto.seedId,
          room: 'personas',
          status: 'FAILED',
          details: 'A avaliacao ou persistencia falhou.',
          timestamp: new Date().toISOString(),
        });
      }
    }
  }

  @Post('chat')
  async chat(@Body() dto: OfficeChatDto, @Req() req: AuthRequest) {
    const startedAt = Date.now();
    await this.authorizeTeacher(dto.classId, req);
    if (!process.env.CORTEX_INTERNAL_TOKEN) {
      throw new ServiceUnavailableException('Configure CORTEX_INTERNAL_TOKEN no NestJS e no agente ADK para habilitar o chat.');
    }
    const subject = await this.db.subject.findFirst({
      where: { id: dto.subjectId, classId: dto.classId },
      select: { id: true, name: true, notebookLmUrl: true },
    });
    if (!subject) throw new ForbiddenException('A disciplina nao pertence a turma selecionada.');
    const notebookLmUrl = resolveSubjectNotebookUrl(subject.notebookLmUrl);
    const historyItems = dto.history ?? [];
    const turnCount = historyItems.filter(item => item.role === 'user').length;
    const historySummary = historyItems
      .slice(-6)
      .map(item => `${item.role === 'user' ? 'Usuario' : 'Professor'}: ${item.text.slice(0, 320)}`)
      .join('\n');
    const skipRag = dto.targetAgent === 'bugger' || dto.targetAgent === 'personas' || dto.targetAgent === 'ingest';
    const [chunks, learningGaps, availability] = await Promise.all([
      skipRag
        ? Promise.resolve([])
        : searchRagChunks(this.db, {
          classId: dto.classId,
          subjectId: dto.subjectId,
          query: dto.message,
          limit: 4,
        }),
      this.db.learningGap.findMany({
        where: { classId: dto.classId, subjectId: dto.subjectId },
        select: { kind: true, description: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      checkNotebookLmAvailability(notebookLmUrl),
    ]);
    const ragContext = chunks.length
      ? chunks.map(chunk => `[chunkId=${chunk.id} · ${chunk.title} · ${chunk.sourceName} · trecho ${chunk.chunkIndex + 1}]\n${chunk.content}`).join('\n\n')
      : 'Nenhum trecho relacionado foi encontrado no acervo desta disciplina.';
    const verifiedChunkIds = chunks.map(chunk => chunk.id);
    const verifiedAcervoChunks = chunks.map(chunk => ({
      id: chunk.id,
      title: chunk.title,
      sourceName: chunk.sourceName,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
    }));
    const prefetchedGaps = learningGaps.map(gap => ({
      kind: gap.kind,
      description: gap.description.slice(0, 260),
    }));

    const runId = randomUUID();
    const sessionId = randomUUID();
    const userId = req.principal.id;
    const baseUrl = (process.env.CORTEX_ADK_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
    const encodedUserId = encodeURIComponent(userId);
    const sessionUrl = `${baseUrl}/apps/cortex_agent/users/${encodedUserId}/sessions`;
    const sessionItemUrl = `${sessionUrl}/${encodeURIComponent(sessionId)}`;
    const headers = { 'Content-Type': 'application/json' };
    const timestamp = () => new Date().toISOString();
    const requestAdk = async (url: string, init: RequestInit): Promise<Response> => {
      let response: Response;
      try {
        response = await fetch(url, { ...init, signal: AbortSignal.timeout(65000) });
      } catch (error) {
        if (error instanceof Error) {
          throw new AdkUnavailableError('O servico ADK esta indisponivel ou excedeu o tempo limite.');
        }
        throw error;
      }
      if (!response.ok) {
        const status = response.status;
        await response.body?.cancel();
        if (status === 429 || status >= 500) {
          throw new AdkUnavailableError(`O servico ADK respondeu com HTTP ${status}.`);
        }
        throw new BadGatewayException('O servico ADK nao conseguiu processar a solicitacao.');
      }
      return response;
    };

    this.telemetry.publish(dto.classId, {
      type: 'chat.started',
      runId,
      room: 'reception',
      status: 'RUNNING',
      details: 'Solicitacao enviada ao agente ADK.',
      timestamp: timestamp(),
    });

    let sessionCreated = false;
    let failure: unknown;
    let answer = '';
    let finalAuthor = '';
    let provenance: AiSourceMetadata | null = null;
    let agentMeta: { respondingAgent: string; respondingRoom: string } | null = null;
    let fallbackErrorReason = '';
    try {
      const createResponse = await requestAdk(sessionUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sessionId,
          state: {
            cortex_user_id: userId,
            cortex_class_id: dto.classId,
            cortex_subject_id: dto.subjectId,
            cortex_subject_name: subject.name,
            cortex_query: dto.message,
            cortex_target_agent: dto.targetAgent ?? '',
            cortex_model_override: dto.modelOverride ?? 'auto',
            cortex_rag_context: ragContext,
            cortex_rag_seeded: chunks.length > 0,
            cortex_learning_gaps: prefetchedGaps,
            cortex_notebooklm_url: notebookLmUrl,
            cortex_notebooklm_status: `${availability.state}:${availability.reachable ? 'reachable' : 'unreachable'}`,
            cortex_history_summary: historySummary,
            turn_count: turnCount,
            greeting_already_sent: turnCount > 0,
            verified_chunk_ids: verifiedChunkIds,
            verified_acervo_chunks: verifiedAcervoChunks,
          },
        }),
      });
      sessionCreated = true;
      await createResponse.body?.cancel();

      const runResponse = await requestAdk(`${baseUrl}/run_sse`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          appName: 'cortex_agent',
          userId,
          sessionId,
          newMessage: { role: 'user', parts: [{ text: dto.message }] },
        }),
      });
      const publishedTrace = new Set<string>();
      const finalAuthors = new Set([
        'supervisor_agent',
        'local_fallback_agent',
        'local_ollama_agent',
        'security_agent',
        'bugger_agent',
        'personas_agent',
        'ingest_agent',
      ]);
      let partialBuffer = '';
      for await (const event of readAdkEvents(runResponse)) {
        const errorCode = event.errorCode ?? event.error_code;
        if (typeof errorCode === 'string') {
          if (typeof event.errorMessage === 'string') fallbackErrorReason = event.errorMessage;
          else if (typeof event.error_message === 'string') fallbackErrorReason = event.error_message;
          if (isRetryableAdkErrorCode(errorCode)) {
            throw new AdkUnavailableError(fallbackErrorReason || `O ADK retornou ${errorCode}.`);
          }
          throw new BadGatewayException('O agente de IA retornou um erro nao recuperavel.');
        }
        for (const trace of officeTraceFromAdkEvent(event)) {
          const key = JSON.stringify(trace);
          if (publishedTrace.has(key)) continue;
          publishedTrace.add(key);
          this.telemetry.publish(dto.classId, {
            type: 'room.transition',
            runId,
            ...trace,
          });
        }
        provenance = aiSourceFromAdkEvent(event) || provenance;
        agentMeta = agentMetaFromAdkEvent(event) || agentMeta;
        const text = adkEventText(event);
        const author = typeof event.author === 'string' ? event.author : '';
        const isFinalAuthor = !author || finalAuthors.has(author);
        if (event.partial === true && isFinalAuthor && text) {
          partialBuffer += text;
        } else if (adkTurnComplete(event) && isFinalAuthor) {
          const candidate = text || partialBuffer;
          if (candidate) {
            answer = sanitizeStreamCloseText(candidate);
            finalAuthor = author;
          }
          partialBuffer = '';
        }
      }
      if (answer) answer = sanitizeStreamCloseText(answer);
      if (!answer) throw new AdkUnavailableError('O servico ADK nao retornou uma resposta textual.');
      if (!provenance) throw new BadGatewayException('O servico ADK nao informou a origem do modelo.');
    } catch (error) {
      failure = error;
    }

    let cleanupFailed = false;
    if (sessionCreated) {
      try {
        const deleteResponse = await requestAdk(sessionItemUrl, { method: 'DELETE', headers });
        await deleteResponse.body?.cancel();
      } catch (error) {
        cleanupFailed = true;
        if (failure === undefined) failure = error;
        else this.logger.error(
          'Falha ao remover a sessao ADK apos erro no chat.',
          error instanceof Error ? error.stack : undefined,
        );
      }
    }

    let deterministicFallback = false;
    if (failure instanceof AdkUnavailableError && !answer && !cleanupFailed) {
      answer = chunks.length
        ? [
          'Consulta deterministica do acervo — modelos indisponiveis; sem geracao por IA.',
          ...chunks.map(chunk => `[${chunk.title} · ${chunk.sourceName} · trecho ${chunk.chunkIndex + 1} · ${chunk.id}]\n${chunk.content}`),
        ].join('\n\n')
        : 'Sem IA: nenhum trecho relacionado foi encontrado no acervo desta disciplina.';
      provenance = {
        sourceMode: 'deterministic_no_ai',
        modelUsed: 'none',
        isAiGenerated: false,
      };
      deterministicFallback = true;
      this.logger.warn(`ADK indisponivel (${failure.message}); retornando somente trechos deterministas autorizados do acervo.`);
      this.telemetry.publish(dto.classId, {
        type: 'chat.deterministic',
        runId,
        room: 'reception',
        status: 'NO_AI',
        details: 'Consulta deterministica do acervo; nenhum modelo gerou esta resposta.',
        timestamp: timestamp(),
      });
    }

    if (failure !== undefined && !deterministicFallback) {
      this.telemetry.publish(dto.classId, {
        type: 'chat.failed',
        runId,
        room: 'reception',
        status: 'FAILED',
        details: 'A solicitacao ao agente ADK falhou.',
        timestamp: timestamp(),
      });
      throw failure;
    }

    const latencyMs = Date.now() - startedAt;
    const defaultUsage: TokenUsageSummary = {
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      tokensPerSecond: null,
    };
    if (deterministicFallback) {
      return {
        answer,
        runId,
        latencyMs,
        notebookLmStatus: availability.state,
        respondingAgent: 'coordinator',
        respondingRoom: 'reception',
        tokenBudget: SESSION_TOKEN_BUDGET,
        selectionMode: dto.modelOverride && dto.modelOverride !== 'auto' ? 'manual' : 'auto',
        fallbackReason: fallbackErrorReason || (failure instanceof Error ? failure.message : 'Modelos indisponiveis.'),
        usage: defaultUsage,
        ...provenance,
      };
    }

    const resolvedAgent = agentMeta ?? defaultAgentFromAuthor(finalAuthor);
    const completedRoom = resolvedAgent.respondingAgent === 'security'
      ? 'security'
      : resolvedAgent.respondingRoom === 'classroom'
        ? 'supervisor'
        : resolvedAgent.respondingRoom;
    const completedStatus = resolvedAgent.respondingAgent === 'security' ? 'BLOCKED' : 'COMPLETED';
    this.telemetry.publish(dto.classId, {
      type: 'chat.completed',
      runId,
      room: completedRoom,
      status: completedStatus,
      details: resolvedAgent.respondingAgent === 'security'
        ? `Bloqueio deterministico na Sala 02 (Security) (${latencyMs} ms).`
        : `Resposta gerada pelo escritorio (${resolvedAgent.respondingAgent}): ${provenance?.modelUsed || 'modelo nao identificado'} (${latencyMs} ms).`,
      timestamp: timestamp(),
    });
    return {
      answer,
      runId,
      latencyMs,
      notebookLmStatus: availability.state,
      respondingAgent: resolvedAgent.respondingAgent,
      respondingRoom: resolvedAgent.respondingRoom,
      tokenBudget: SESSION_TOKEN_BUDGET,
      usage: provenance?.usage ?? defaultUsage,
      ...provenance,
    };
  }

  @Get('models-health')
  async modelsHealth(@Req() req: AuthRequest) {
    if (!req.principal.roles.some(role => role === 'teacher' || role === 'admin')) {
      throw new ForbiddenException('Este perfil nao pode consultar o status dos modelos de IA.');
    }
    const ollamaBase = (process.env.OLLAMA_API_BASE || 'http://127.0.0.1:11434').replace(/\/+$/, '');
    const t0 = Date.now();
    let online = false;
    let latencyMs: number | null = null;
    let availableModels: string[] = [];
    let loadedModels: { name: string; sizeBytes: number; sizeVramBytes: number }[] = [];
    let totalMemoryBytes = 0;
    let totalVramBytes = 0;
    let errorMessage = '';

    try {
      const [tagsResp, psResp] = await Promise.all([
        fetch(`${ollamaBase}/api/tags`, { signal: AbortSignal.timeout(2000) }),
        fetch(`${ollamaBase}/api/ps`, { signal: AbortSignal.timeout(2000) }).catch(() => null),
      ]);
      latencyMs = Math.max(1, Date.now() - t0);
      if (!tagsResp.ok) {
        errorMessage = `HTTP ${tagsResp.status}`;
      } else {
        online = true;
        const tagsJson = await tagsResp.json().catch(() => null);
        if (isRecord(tagsJson) && Array.isArray(tagsJson.models)) {
          availableModels = tagsJson.models
            .filter(isRecord)
            .map(m => (typeof m.name === 'string' ? m.name : ''))
            .filter(Boolean);
        }
        if (psResp && psResp.ok) {
          const psJson = await psResp.json().catch(() => null);
          if (isRecord(psJson) && Array.isArray(psJson.models)) {
            loadedModels = psJson.models
              .filter(isRecord)
              .map(m => ({
                name: typeof m.name === 'string' ? m.name : typeof m.model === 'string' ? m.model : 'desconhecido',
                sizeBytes: typeof m.size === 'number' && Number.isFinite(m.size) ? m.size : 0,
                sizeVramBytes: typeof m.size_vram === 'number' && Number.isFinite(m.size_vram) ? m.size_vram : 0,
              }));
            totalMemoryBytes = loadedModels.reduce((acc, m) => acc + m.sizeBytes, 0);
            totalVramBytes = loadedModels.reduce((acc, m) => acc + m.sizeVramBytes, 0);
          }
        }
      }
    } catch (error) {
      latencyMs = Math.max(1, Date.now() - t0);
      errorMessage = error instanceof Error ? error.message : 'Ollama inacessivel.';
    }

    return {
      ollama: {
        online,
        baseUrl: ollamaBase,
        latencyMs,
        availableModels,
        loadedModels,
        totalMemoryBytes,
        totalVramBytes,
        ...(errorMessage ? { error: errorMessage } : {}),
      },
      tokenBudget: SESSION_TOKEN_BUDGET,
      configuredModels: {
        primary: process.env.GEMINI_PRIMARY_MODEL || 'gemini-flash-latest',
        lite: process.env.GEMINI_FALLBACK_MODEL || 'gemini-flash-lite-latest',
        local: (process.env.OLLAMA_FALLBACK_MODEL || process.env.OLLAMA_MODEL || 'ollama_chat/qwen2.5:3b').replace(/^ollama_chat\//, ''),
      },
    };
  }

  @Get('state')
  async state(@Query() query: OfficeStateQueryDto, @Req() req: AuthRequest) {
    await this.authorizeTeacher(query.classId, req);
    const runs = await this.db.agentSeedRun.findMany({
      where: { classId: query.classId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      select: { id: true, seedId: true, status: true, report: true, createdAt: true },
    });
    return { runs };
  }

  @Sse('stream')
  stream(
    @Query('classId', ParseUUIDPipe) classId: string,
    @Req() req: AuthRequest,
  ): Observable<MessageEvent> {
    return from(this.authorizeTeacher(classId, req)).pipe(
      switchMap(() => this.telemetry.stream(classId)),
    );
  }
}
