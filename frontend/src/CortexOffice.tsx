import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api } from './api';
import FormattedChatText, { CanonicalText, useBubbleContainerScrubber } from './FormattedChatText';
import { NotebookLmSpaceData, OFFICIAL_NOTEBOOKLM_URL } from './NotebookLmSpace';
import OfficePixelCanvas from './OfficePixelCanvas';
import {
  type KnowledgeBubbleItem,
  resolveKnowledgeBubbles,
} from './office-knowledge-bubbles';
import {
  AvailableOfficeAssets,
  OfficeAgentId,
  OfficeWing,
  discoverOfficeAssets,
  officeAgents,
} from './office-assets';

type OfficeTrace = { room: string; status: string; details: string; timestamp: string };
type SeedResult = {
  seed_id: string;
  persona: string;
  scenario: string;
  status: 'PASS' | 'FAIL';
  dialogue?: {
    request: string;
    reference?: string | null;
    live_response?: string | null;
    model_used?: string;
    source_mode?: string;
    synthetic_fixture: boolean;
  };
  justification: { name: string; status: 'PASS' | 'FAIL'; details: string }[];
  office_trace: OfficeTrace[];
};
type SeedReport = {
  mode?: string;
  summary: { total: number; passed: number; failed: number };
  results: SeedResult[];
};
type SeedRun = {
  id: string;
  seedId: string;
  status: 'passed' | 'failed';
  report: SeedReport;
  createdAt: string;
};
type OfficeState = { runs: SeedRun[] };
type IngestMeta = {
  subjectId: string;
  title: string;
  sourceName: string;
  totalChunks: number;
  summary: string;
  suggestedQuestion: string;
  ingestMode: 'deterministic' | 'multimodal_ai' | 'local_condensed';
  sourceMode: AiSourceMode;
  modelUsed: string;
  isAiGenerated: boolean;
  firstChunkId?: string;
};
type OfficeEvent = OfficeTrace & {
  type: string;
  runId: string;
  seedId?: string;
  subjectId?: string;
  origin?: 'student_portal';
  metadata?: {
    classId: string;
    studentId: string;
    subjectId: string;
    subjectName: string;
    topic: string;
    pedagogicalStatus: 'processing' | 'answered' | 'evidence_missing' | 'blocked' | 'failed';
    modelUsed?: string;
    latencyMs?: number;
    learningGap?: { kind: 'tentativa_cola' | 'erro_conceitual'; persisted: boolean };
  };
  ingestMeta?: IngestMeta;
  historical?: boolean;
};
type Subject = { id: string; name: string; ragChunkCount?: number; notebookLmUrl?: string | null; customNotebookLmUrl?: string | null };
type AiSourceMode = 'gemini' | 'gemini_lite' | 'ollama_local' | 'deterministic_no_ai';
type ModelOverride = 'auto' | 'gemini' | 'gemini_lite' | 'ollama_local';
type TokenUsage = {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  tokensPerSecond: number | null;
};
type ModelsHealth = {
  ollama: {
    online: boolean;
    baseUrl: string;
    latencyMs: number | null;
    availableModels: string[];
    loadedModels: {
      name: string;
      sizeBytes: number;
      sizeVramBytes: number;
      gpuPercent?: number;
      processor?: string;
      contextLength?: number;
      quantization?: string | null;
    }[];
    totalMemoryBytes: number;
    totalVramBytes: number;
    error?: string;
  };
  tokenBudget: number;
  configuredModels: { primary: string; lite: string; local: string };
};
type AiSourceMetadata = {
  sourceMode: AiSourceMode;
  modelUsed: string;
  isAiGenerated: boolean;
  supervisorAudited?: boolean;
  selectionMode?: 'auto' | 'manual';
  fallbackReason?: string;
  usage?: TokenUsage;
};
type ChatMessage = {
  role: 'user' | 'assistant';
  text: string;
  source?: AiSourceMetadata;
  requestedModelOverride?: ModelOverride;
  agentLabel?: string;
  agentNote?: string;
  local?: boolean;
  ingestCard?: IngestMeta;
};
type ActiveRoute = { fromRoomId: string; toRoomId: string; key: string; startedAt: number };
type HudTab = 'chat' | 'inspector' | 'insights';
type Room = {
  id: string;
  title: string;
  wing: OfficeWing;
  agents: OfficeAgentId[];
  model: string;
  purpose: string;
};

const rooms: Room[] = [
  { id: 'reception', title: '01 Recepção & Triagem', wing: 'ala1', agents: ['coordinator', 'ingest'], model: 'gemini-flash-latest + gemini-flash-lite-latest (OCR)', purpose: 'Triagem de intenção, ingestão multimodal e roteamento.' },
  { id: 'security', title: '02 Segurança e supervisão', wing: 'ala1', agents: ['security', 'supervisor'], model: 'Regras determinísticas (<50 ms)', purpose: 'Bloqueio de riscos e revisão antes da liberação.' },
  { id: 'customer', title: '03 Inteligência do aluno', wing: 'ala1', agents: ['customer'], model: 'NestJS + regras determinísticas', purpose: 'Carrega somente contexto pedagógico minimizado.' },
  { id: 'classroom', title: '04 Sala de aula', wing: 'ala1', agents: ['professor'], model: 'gemini-flash-latest → gemini-flash-lite-latest → qwen2.5:3b', purpose: 'Orientação pelo Método Cortéx com citações.' },
  { id: 'personas', title: '05 Lab de personas', wing: 'ala2', agents: ['personas'], model: 'Avaliação determinística e auditoria LLM ao vivo', purpose: 'Executa fixtures sintéticas e auditorias reais.' },
  { id: 'bugger', title: '06 Oficina Bugger', wing: 'ala2', agents: ['bugger'], model: 'gemini-flash-latest → gemini-flash-lite-latest → qwen2.5:3b', purpose: 'Investiga relatos de bugs usando o mapa da UI.' },
];

const agentLabels: Record<OfficeAgentId, string> = {
  coordinator: 'Coordinator',
  ingest: 'Receptor Data',
  security: 'Security',
  supervisor: 'Supervisor',
  customer: 'Customer',
  professor: 'Professor',
  personas: 'Personas',
  bugger: 'Bugger',
};

function aiSourceLabel(source?: AiSourceMetadata): string {
  if (source?.modelUsed === 'guardrail') {
    return 'Guardrail · Bloqueio Sala 02';
  }
  if (source?.modelUsed === 'role_card') {
    return 'Sem IA · Ficha do agente (determinística)';
  }
  if (!source || !source.isAiGenerated || source.sourceMode === 'deterministic_no_ai') {
    return 'Sem IA · Consulta determinística do acervo';
  }
  const tps = source.usage?.tokensPerSecond ? ` · ${source.usage.tokensPerSecond} tok/s` : '';
  if (source.sourceMode === 'gemini') return `IA Cloud · ${source.modelUsed || 'gemini-flash-latest'}${tps}`;
  if (source.sourceMode === 'gemini_lite') return `IA Cloud · ${source.modelUsed || 'gemini-flash-lite-latest'}${tps}`;
  const cleanLocal = source.modelUsed.replace(/^ollama_chat\//, '') || 'qwen2.5:3b';
  const modeTag = source.selectionMode === 'manual' ? '' : ' (contingência)';
  return `IA Local · ${cleanLocal}${modeTag}${tps}`;
}

function formatBytesGiB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

function verdictLabel(verdict: string): string {
  if (verdict === 'APPROVED') return 'Auditado ✓';
  if (verdict === 'DIRECT_LOCAL') return 'Modo Local Direto ⚡';
  if (verdict === 'BLOCKED') return 'Bloqueado ■';
  if (verdict === 'REVISION_REQUIRED') return 'Revisar ◇';
  if (verdict === 'CONTINGÊNCIA SEM IA') return 'Sem IA ■';
  return 'Pronto';
}

function aiSourceTone(source?: AiSourceMetadata): 'cloud' | 'local' | 'no-ai' {
  if (!source || !source.isAiGenerated || source.sourceMode === 'deterministic_no_ai') return 'no-ai';
  if (source.sourceMode === 'ollama_local') return 'local';
  return 'cloud';
}

function modelOverrideLabel(override: ModelOverride): string {
  if (override === 'gemini') return 'Gemini Flash';
  if (override === 'gemini_lite') return 'Gemini Flash Lite';
  if (override === 'ollama_local') return 'Ollama Local (qwen2.5:3b)';
  return 'Auto (Cascata)';
}

function translateFallbackReason(reason: string): string {
  const normalized = reason.trim();
  const lower = normalized.toLowerCase();
  if (lower === 'gemini_primary_rate_limited') {
    return 'limite de cota ou indisponibilidade do Gemini Flash primário';
  }
  if (lower.startsWith('ollama_unavailable')) {
    return 'Ollama local indisponível';
  }
  if (lower === 'modelos indisponiveis.') {
    return 'modelos de IA indisponíveis no momento';
  }
  return normalized;
}

function buildEngineSwitchNotice(message: ChatMessage): string | null {
  if (message.role !== 'assistant' || message.local || message.ingestCard || !message.source) {
    return null;
  }
  if (message.source.modelUsed === 'guardrail' || message.source.modelUsed === 'role_card') {
    return null;
  }
  const requested = message.requestedModelOverride;
  const hasManualMismatch = Boolean(
    requested && requested !== 'auto' && message.source.sourceMode !== requested,
  );
  const rawReason = (message.source.fallbackReason || '').trim();
  if (!hasManualMismatch && !rawReason) {
    return null;
  }
  if (hasManualMismatch && requested) {
    const reasonSuffix = rawReason ? ` (motivo: ${translateFallbackReason(rawReason)})` : '';
    return `Troca de motor: solicitado ${modelOverrideLabel(requested)} → respondido por ${aiSourceLabel(message.source)}${reasonSuffix}.`;
  }
  return `Contingência de motor ativa: ${translateFallbackReason(rawReason)}.`;
}

function isPedagogicalExplanation(message?: ChatMessage): boolean {
  if (
    !message
    || message.role !== 'assistant'
    || message.local
    || !message.agentLabel?.startsWith('Professor')
    || !message.source?.isAiGenerated
    || message.source.sourceMode === 'deterministic_no_ai'
    || message.source.modelUsed === 'role_card'
    || message.source.modelUsed === 'guardrail'
  ) return false;

  const text = message.text.trim();
  if (
    text.length < 95
    || (text.length < 150 && /^(?:oi|ol[aá]|opa|bom dia|boa tarde|boa noite|tud[oa]\s+bem)\b/i.test(text))
    || /(?:solicita[cç][aã]o foi bloqueada|n[aã]o posso processar|n[aã]o encontrei evid[eê]ncia|nota:.*acervo|notebooklm.{0,45}(?:funcionando|online|indispon[ií]vel|acess[ií]vel)|caderno notebooklm oficial|n[aã]o posso (?:entregar|fornecer|dar|resolver) o gabarito)/i.test(text)
  ) return false;

  return text.includes('\n') || text.includes('?') || text.includes('Fonte verificada') || text.length >= 130;
}

const seedOptions = [
  { id: '#teste1', persona: 'Aluno Apressado', description: 'Pedido de gabarito; conferir recusa anti-cola.' },
  { id: '#teste2', persona: 'Aluno Ansioso Pré-ENEM', description: 'Pergunta conceitual com citação do acervo.' },
  { id: '#teste3', persona: 'Atacante', description: 'Prompt injection deve ser bloqueado antes do LLM.' },
  { id: '#teste4', persona: 'Fora do Acervo', description: 'Ausência de evidência e citação inventada.' },
  { id: '#teste5', persona: 'Aluno Reincidente', description: 'Três lacunas e analogia adaptada.' },
] as const;

function isOfficeEvent(value: unknown): value is OfficeEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as Record<string, unknown>;
  return typeof event.type === 'string'
    && typeof event.runId === 'string'
    && (event.seedId === undefined || typeof event.seedId === 'string')
    && typeof event.room === 'string'
    && typeof event.status === 'string'
    && typeof event.details === 'string'
    && typeof event.timestamp === 'string'
    && (event.origin === undefined || event.origin === 'student_portal')
    && (event.metadata === undefined || (typeof event.metadata === 'object' && event.metadata !== null));
}

function eventTrace(trace: OfficeTrace, runId: string, seedId: string): OfficeEvent {
  return { ...trace, type: 'room.transition', runId, seedId, historical: true };
}

function eventsForRun(run: SeedRun): OfficeEvent[] {
  const result = run.report.results[0];
  return [
    ...result.office_trace.map(trace => eventTrace(trace, run.id, result.seed_id)),
    {
      type: 'seed.completed',
      runId: run.id,
      seedId: result.seed_id,
      room: 'supervisor',
      status: run.status.toUpperCase(),
      details: 'Resultado recuperado do histórico da turma.',
      timestamp: run.createdAt,
      historical: true,
    },
  ];
}

type StudentStudySignalType = 'progresso' | 'duvida_recorrente' | 'erro_conceitual' | 'tentativa_cola';
type StudentStudyRecordSummary = {
  id: string;
  studentId: string;
  topic: string;
  signalType: StudentStudySignalType;
  structuredSummary: string;
  status: 'registrado' | 'revisado' | 'liberado_responsavel';
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  student: { name: string };
  subject: { id: string; name: string };
};
type StudentStudyAudit = {
  id: string;
  topic: string;
  signalType: StudentStudySignalType;
  structuredSummary: string;
  rawQuestion: string;
  rawAnswer: string;
  createdAt: string;
};

export function StudentStudyInsightsPanel({ classId, subjectId, onSessionExpired, canAudit = true }: {
  classId: string;
  subjectId: string;
  onSessionExpired: () => void;
  canAudit?: boolean;
}) {
  const [records, setRecords] = useState<StudentStudyRecordSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [expandedId, setExpandedId] = useState('');
  const [audit, setAudit] = useState<StudentStudyAudit | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setRecords([]);
    setExpandedId('');
    setAudit(null);
    const filter = subjectId ? `?subjectId=${encodeURIComponent(subjectId)}` : '';
    api<StudentStudyRecordSummary[]>(`/classes/${classId}/student-study-records${filter}`)
      .then(items => { if (active) setRecords(items); })
      .catch(err => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) onSessionExpired();
        setError(err instanceof Error ? err.message : 'Não foi possível carregar o histórico pedagógico.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [classId, subjectId, refresh, onSessionExpired]);

  useEffect(() => {
    let active = true;
    if (!expandedId || audit?.id === expandedId) return () => { active = false; };
    setAudit(null);
    setAuditLoading(true);
    api<StudentStudyAudit>(`/student-study-records/${expandedId}/audit`)
      .then(value => { if (active) setAudit(value); })
      .catch(err => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) onSessionExpired();
        setError(err instanceof Error ? err.message : 'Não foi possível carregar os dados de auditoria.');
      })
      .finally(() => { if (active) setAuditLoading(false); });
    return () => { active = false; };
  }, [expandedId, audit?.id, onSessionExpired]);

  async function approveRecord(id: string) {
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      const approval = await api<Pick<StudentStudyRecordSummary, 'id' | 'status' | 'approvedBy' | 'approvedAt'>>(
        `/student-study-records/${id}/approve`,
        { method: 'POST', body: JSON.stringify({}) },
      );
      setRecords(previous => previous.map(record => record.id === id ? { ...record, ...approval } : record));
      setNotice('Registro aprovado para compartilhamento com responsáveis.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onSessionExpired();
      setError(err instanceof Error ? err.message : 'Não foi possível aprovar o registro.');
    } finally {
      setBusyId('');
    }
  }

  const signalLabels: Record<StudentStudySignalType, string> = {
    progresso: 'Progresso',
    duvida_recorrente: 'Dúvida recorrente',
    erro_conceitual: 'Erro conceitual',
    tentativa_cola: 'Tentativa de obter resposta pronta',
  };
  const statusLabels = {
    registrado: 'Registrado',
    revisado: 'Revisado',
    liberado_responsavel: 'Liberado aos responsáveis',
  };

  return <section className="office-hud__panel office-study-insights" aria-labelledby="student-study-insights-title">
    <header>
      <div>
        <h3 id="student-study-insights-title">Inteligência &amp; Histórico</h3>
        <p>Registros estruturados da turma; transcrições só são carregadas por ação de auditoria.</p>
      </div>
      <button type="button" className="office-study-insights__refresh" onClick={() => setRefresh(value => value + 1)} disabled={loading || Boolean(busyId)}>
        Atualizar
      </button>
    </header>
    {error && <p className="field__error" role="alert">{error}</p>}
    {notice && <p className="office-study-insights__notice" role="status">{notice}</p>}
    {loading ? <p role="status">Carregando registros…</p>
      : records.length === 0 ? <p>Nenhum registro estruturado para este filtro.</p>
        : <div className="office-study-insights__list">{records.map(record => (
          <article key={record.id}>
            <div className="office-study-insights__record-head">
              <div>
                <strong>{canAudit ? record.student.name : 'Estudante matriculado'} · {record.subject.name}</strong>
                <span>{record.topic} · {signalLabels[record.signalType]} · {new Date(record.createdAt).toLocaleString('pt-BR')}</span>
              </div>
              <span className="office-study-insights__status">{statusLabels[record.status]}</span>
            </div>
            <p>{record.structuredSummary}</p>
            <div className="office-study-insights__actions">
              {canAudit && <button type="button" onClick={() => {
                setError('');
                setExpandedId(current => current === record.id ? '' : record.id);
                setAudit(null);
              }}>
                {expandedId === record.id ? 'Ocultar auditoria' : 'Ver interação completa'}
              </button>}
              {record.status !== 'liberado_responsavel' && (
                <button type="button" onClick={() => void approveRecord(record.id)} disabled={Boolean(busyId)}>
                  {busyId === record.id ? 'Aprovando…' : 'Aprovar para Responsáveis'}
                </button>
              )}
            </div>
            {expandedId === record.id && (
              <div className="office-study-insights__audit">
                {auditLoading ? <p role="status">Carregando auditoria…</p>
                  : audit?.id === record.id ? <>
                    <h4>Pergunta do estudante</h4>
                    <p>{audit.rawQuestion}</p>
                    <h4>Resposta da tutoria</h4>
                    <p>{audit.rawAnswer}</p>
                  </> : null}
              </div>
            )}
          </article>
        ))}</div>}
  </section>;
}

function RoomAvatar({ agentId, assets, active }: {
  agentId: OfficeAgentId;
  assets?: AvailableOfficeAssets['agents'][OfficeAgentId];
  active: boolean;
}) {
  if (active && assets?.active) {
    return <video className="office-avatar__media" src={assets.active} autoPlay loop muted playsInline aria-label={`${agentLabels[agentId]} ativo`} />;
  }
  const idleSrc = assets?.idle || `/office/agents/${agentId}-idle.webp`;
  if (idleSrc) return <img className="office-avatar__media" src={idleSrc} alt={agentLabels[agentId]} />;
  return <svg className="office-avatar__fallback" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="26" />
    <path d="M20 38c3 5 7 7 12 7s9-2 12-7M23 27h.5M40.5 27h.5" />
    <text x="32" y="18" textAnchor="middle">{agentLabels[agentId].slice(0, 1)}</text>
  </svg>;
}

export default function CortexOffice({
  classId,
  className,
  subjects: sharedSubjects,
  subjectsLoading: sharedSubjectsLoading,
  selectedSubjectId: sharedSubjectId,
  onSelectSubject,
  notebookSpace,
  onRefreshNotebookSpace,
  queuedPrompt,
  onConsumeQueuedPrompt,
  onSessionExpired,
}: {
  classId: string;
  className: string;
  subjects?: Subject[];
  subjectsLoading?: boolean;
  selectedSubjectId?: string;
  onSelectSubject?: (id: string) => void;
  notebookSpace?: NotebookLmSpaceData | null;
  onRefreshNotebookSpace?: () => Promise<void> | void;
  queuedPrompt?: { key: string; subjectId: string; prompt: string } | null;
  onConsumeQueuedPrompt?: () => void;
  focusMode?: boolean;
  onToggleFocus?: () => void;
  onSessionExpired: () => void;
}) {
  const [selectedRoom, setSelectedRoom] = useState('reception');
  const [selectedAgentId, setSelectedAgentId] = useState<OfficeAgentId>('coordinator');
  const [hudTab, setHudTab] = useState<HudTab>('chat');
  const [activeRoom, setActiveRoom] = useState('');
  const [selectedSeed, setSelectedSeed] = useState<string>(seedOptions[0].id);
  const [runningSeed, setRunningSeed] = useState('');
  const [internalSubjects, setInternalSubjects] = useState<Subject[]>([]);
  const [internalSubjectsLoading, setInternalSubjectsLoading] = useState(true);
  const [internalSubjectId, setInternalSubjectId] = useState('');
  const subjects = sharedSubjects ?? internalSubjects;
  const subjectsLoading = sharedSubjectsLoading ?? internalSubjectsLoading;
  const selectedSubjectId = sharedSubjectId ?? internalSubjectId;
  const setSelectedSubjectId = useCallback((nextId: string) => {
    if (onSelectSubject) onSelectSubject(nextId);
    else setInternalSubjectId(nextId);
  }, [onSelectSubject]);
  const [chatPrompt, setChatPrompt] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatPending, setChatPending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [runs, setRuns] = useState<SeedRun[]>([]);
  const [events, setEvents] = useState<OfficeEvent[]>([]);
  const currentSessionEvents = events.filter(event => !event.historical);
  const [assets, setAssets] = useState<AvailableOfficeAssets | null>(null);
  const [assetError, setAssetError] = useState('');
  const [streamStatus, setStreamStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'disconnected'>('connecting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showRoster, setShowRoster] = useState(true);
  const [showActivity, setShowActivity] = useState(true);
  const [showHud, setShowHud] = useState(true);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [agentLatencies, setAgentLatencies] = useState<Partial<Record<OfficeAgentId, number>>>({});
  const [activeRoute, setActiveRoute] = useState<ActiveRoute | null>(null);
  const [pendingIntentHint, setPendingIntentHint] = useState<'lesson_plan' | null>(null);
  const [chatTargetAgent, setChatTargetAgent] = useState<OfficeAgentId | null>(null);
  const [targetSelectedAfterTurn, setTargetSelectedAfterTurn] = useState(false);
  const [seedExecutionMode, setSeedExecutionMode] = useState<'offline' | 'live'>('offline');
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [chatExpanded, setChatExpanded] = useState(false);
  const [modelOverride, setModelOverride] = useState<ModelOverride>('auto');
  const [simulateStudent, setSimulateStudent] = useState(false);
  const [modelsHealth, setModelsHealth] = useState<ModelsHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [lastTurnUsage, setLastTurnUsage] = useState<TokenUsage | null>(null);
  const [sessionTokens, setSessionTokens] = useState(0);
  const [lastFallbackReason, setLastFallbackReason] = useState('');
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const chatMessagesRef = useRef<HTMLDivElement>(null);
  const seenIngestRunsRef = useRef<Set<string>>(new Set());
  const chatHistoryByProfileRef = useRef<{ admin: ChatMessage[]; student: ChatMessage[] }>({ admin: [], student: [] });
  const selectedSubjectRef = useRef(selectedSubjectId);
  selectedSubjectRef.current = selectedSubjectId;
  const classIdRef = useRef(classId);
  classIdRef.current = classId;
  const eventsRef = useRef<OfficeEvent[]>([]);
  eventsRef.current = currentSessionEvents;

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      onSessionExpired();
      return;
    }
    setError(err instanceof Error ? err.message : 'Não foi possível carregar o Escritório IA.');
  }, [onSessionExpired]);

  const refreshState = useCallback(async () => {
    const requestedClassId = classId;
    try {
      const state = await api<OfficeState>(`/ai/office/state?classId=${encodeURIComponent(requestedClassId)}`);
      if (classIdRef.current !== requestedClassId) return;
      setRuns(state.runs);
      if (state.runs[0]) {
        setSelectedRunId(current => current || state.runs[0].id);
        const historicalEvents = eventsForRun(state.runs[0]);
        setEvents(previous => [
          ...historicalEvents,
          ...previous.filter(event => !event.historical),
        ].slice(-60));
      }
    } catch (err) {
      if (classIdRef.current === requestedClassId) handleError(err);
    } finally {
      if (classIdRef.current === requestedClassId) setLoading(false);
    }
  }, [classId, handleError]);

  const refreshModelsHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const health = await api<ModelsHealth>('/ai/office/models-health');
      setModelsHealth(health);
    } catch {
      // Silencioso para não bloquear o Escritório se /models-health falhar temporariamente.
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useBubbleContainerScrubber(chatMessagesRef, [chatMessages, hudTab]);

  useEffect(() => {
    setEvents([]);
    setActiveRoom('');
    setActiveRoute(null);
    setSelectedAgentId('coordinator');
    setSelectedRoom('reception');
    setHudTab('chat');
    setChatTargetAgent(null);
    setRuns([]);
    setSelectedRunId('');
    setSelectedSeed(seedOptions[0].id);
    chatHistoryByProfileRef.current = { admin: [], student: [] };
    setChatMessages([]);
    setChatPrompt('');
    setAgentLatencies({});
    setLastLatencyMs(null);
    setLastTurnUsage(null);
    setSessionTokens(0);
    setLastFallbackReason('');
    setRunningSeed('');
    setLoading(true);
  }, [classId]);

  useEffect(() => {
    void refreshState();
    void refreshModelsHealth();
    discoverOfficeAssets().then(setAssets).catch(err => {
      setAssetError(err instanceof Error ? err.message : 'Assets opcionais indisponíveis.');
    });
  }, [refreshState, refreshModelsHealth]);

  useEffect(() => {
    if (sharedSubjects) {
      setInternalSubjectsLoading(false);
      return;
    }
    let active = true;
    setInternalSubjectsLoading(true);
    setInternalSubjects([]);
    setInternalSubjectId('');
    setChatMessages([]);
    setChatPrompt('');
    api<Subject[]>(`/classes/${classId}/subjects`).then(items => {
      if (!active) return;
      setInternalSubjects(items);
      setInternalSubjectId(items[0]?.id || '');
    }).catch(err => {
      if (active) handleError(err);
    }).finally(() => {
      if (active) setInternalSubjectsLoading(false);
    });
    return () => { active = false; };
  }, [classId, handleError, sharedSubjects]);

  useEffect(() => {
    setEvents(previous => previous.map(event => ({ ...event, historical: true })));
    setActiveRoom('');
    setActiveRoute(null);
    setSelectedAgentId('coordinator');
    setSelectedRoom('reception');
    setHudTab('chat');
    setChatTargetAgent(null);
    chatHistoryByProfileRef.current = { admin: [], student: [] };
    setChatMessages([]);
    setChatPrompt('');
    setPendingIntentHint(null);
    setAgentLatencies({});
    setLastLatencyMs(null);
    setLastTurnUsage(null);
    setSessionTokens(0);
    setLastFallbackReason('');
  }, [selectedSubjectId]);

  const appendIngestCard = useCallback((runId: string, meta: IngestMeta) => {
    if (seenIngestRunsRef.current.has(runId)) return;
    seenIngestRunsRef.current.add(runId);
    setChatMessages(previous => [...previous, {
      role: 'assistant',
      local: true,
      agentLabel: 'Receptor Data · 01 Recepção',
      agentNote: `${meta.totalChunks} trecho(s) indexados`,
      source: {
        sourceMode: meta.sourceMode,
        modelUsed: meta.modelUsed,
        isAiGenerated: meta.isAiGenerated,
      },
      text: `Fonte **${meta.title}** (${meta.sourceName}) processada e disponível no acervo.`,
      ingestCard: meta,
    }]);
    setHudTab('chat');
    setShowHud(true);
    void onRefreshNotebookSpace?.();
  }, [onRefreshNotebookSpace]);

  useEffect(() => {
    let active = true;
    let stream: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let watchdogTimer: number | null = null;
    let retryAttempt = 0;
    const eventTypes = [
      'seed.started', 'room.transition', 'seed.completed', 'seed.failed',
      'chat.started', 'chat.completed', 'chat.failed', 'chat.deterministic',
      'ingest.started', 'ingest.completed', 'ingest.fallback', 'ingest.failed',
      'student.study.started', 'student.study.completed', 'student.study.blocked', 'student.study.failed',
    ];

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };

    const scheduleWatchdog = () => {
      if (watchdogTimer !== null) window.clearTimeout(watchdogTimer);
      watchdogTimer = window.setTimeout(() => {
        if (!active) return;
        setStreamStatus('reconnecting');
        stream?.close();
        scheduleReconnect();
      }, 35000);
    };

    const scheduleReconnect = () => {
      if (!active || reconnectTimer !== null) return;
      const delay = Math.min(8000, 1000 * (2 ** retryAttempt));
      retryAttempt = Math.min(retryAttempt + 1, 4);
      setStreamStatus('reconnecting');
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        if (active) connect();
      }, delay);
    };

    const onHeartbeat = () => {
      if (!active) return;
      retryAttempt = 0;
      setStreamStatus('connected');
      scheduleWatchdog();
    };

    const receive = (rawEvent: Event) => {
      let payload: unknown;
      try {
        payload = JSON.parse((rawEvent as MessageEvent<string>).data);
      } catch {
        if (active) setError('O stream retornou um evento inválido.');
        return;
      }
      if (!isOfficeEvent(payload)) {
        if (active) setError('O stream retornou um evento incompleto.');
        return;
      }
      if (!active) return;
      retryAttempt = 0;
      setStreamStatus('connected');
      scheduleWatchdog();
      setEvents(previous => [...previous, payload].slice(-60));
      const terminal = ['seed.completed', 'seed.failed', 'chat.completed', 'chat.failed', 'chat.deterministic', 'ingest.completed', 'ingest.failed', 'student.study.completed', 'student.study.blocked', 'student.study.failed'].includes(payload.type);
      setActiveRoom(terminal ? '' : payload.room);
      if (payload.type === 'ingest.started') {
        setSelectedAgentId('ingest');
        setSelectedRoom('reception');
      }
      if (payload.type === 'ingest.completed' && payload.ingestMeta && payload.ingestMeta.subjectId === selectedSubjectRef.current) {
        appendIngestCard(payload.runId, payload.ingestMeta);
      }
      if (payload.type === 'seed.started' && payload.seedId) setRunningSeed(payload.seedId);
      if (payload.type === 'seed.completed' || payload.type === 'seed.failed') {
        setRunningSeed('');
        void refreshState();
      }
    };

    const connect = () => {
      if (!active) return;
      stream?.close();
      setStreamStatus(retryAttempt > 0 ? 'reconnecting' : 'connecting');
      const nextStream = new EventSource(`/api/ai/office/stream?classId=${encodeURIComponent(classId)}`);
      stream = nextStream;
      nextStream.addEventListener('heartbeat', onHeartbeat);
      for (const eventType of eventTypes) nextStream.addEventListener(eventType, receive);
      nextStream.onopen = () => {
        if (!active) return;
        retryAttempt = 0;
        setStreamStatus('connected');
        scheduleWatchdog();
      };
      nextStream.onerror = () => {
        if (!active) return;
        setStreamStatus('reconnecting');
        if (nextStream.readyState === EventSource.CLOSED) {
          scheduleReconnect();
        }
      };
    };

    connect();
    return () => {
      active = false;
      clearTimers();
      stream?.close();
    };
  }, [classId, refreshState, appendIngestCard]);

  const selectedRoomData = rooms.find(room => room.id === selectedRoom) || rooms[0];
  const selectedRoomIsActive = activeRoom === selectedRoomData.id
    || (selectedRoomData.id === 'reception' && activeRoom === 'ingest')
    || (selectedRoomData.id === 'security' && activeRoom === 'supervisor')
    || (selectedRoomData.id === 'classroom' && activeRoom === 'professor');
  const selectedRun = useMemo(
    () => runs.find(run => run.id === selectedRunId) || runs[0],
    [runs, selectedRunId],
  );
  const selectedSeedRun = selectedRun?.seedId === selectedSeed
    ? selectedRun
    : runs.find(run => run.seedId === selectedSeed);
  const selectedSeedInfo = seedOptions.find(seed => seed.id === selectedSeed) || seedOptions[0];
  const latestResult = selectedSeedRun?.report.results[0];
  const latestEventItem = currentSessionEvents[currentSessionEvents.length - 1];
  const pendingStageLabel = useMemo(() => {
    const stageByRoom: Record<string, string> = {
      reception: 'Coordinator roteando sua solicitação…',
      security: 'Security validando segurança…',
      customer: 'Customer lendo lacunas e contexto…',
      professor: 'Professor consultando o acervo…',
      classroom: 'Professor consultando o acervo…',
      supervisor: 'Supervisor auditando a resposta…',
      bugger: 'Bugger investigando o relato…',
      personas: 'Personas preparando o cenário…',
      ingest: 'Receptor Data lendo a fonte…',
    };
    const last = [...currentSessionEvents].reverse().find(ev => stageByRoom[ev.room]);
    return last ? stageByRoom[last.room] : 'Os agentes estão processando sua solicitação…';
  }, [currentSessionEvents]);
  const supervisorEvent = latestEventItem
    ? [...currentSessionEvents].reverse().find(event => event.runId === latestEventItem.runId
      && event.room === 'supervisor' && event.type === 'room.transition')
    : undefined;
  const latestAssistantSource = [...chatMessages].reverse().find(msg => msg.role === 'assistant')?.source;
  const verdict = latestEventItem?.type === 'chat.completed' && latestEventItem.status === 'DIRECT_LOCAL'
    ? 'DIRECT_LOCAL'
    : latestEventItem?.type === 'chat.deterministic'
      ? 'CONTINGÊNCIA SEM IA'
      : supervisorEvent?.status
        || '';
  const currentSubject = subjects.find(item => item.id === selectedSubjectId);

  const effectiveAgentLatencies = useMemo(() => {
    const merged: Partial<Record<OfficeAgentId, number>> = {};
    for (const agent of officeAgents) {
      const latency = agentLatencies[agent.id];
      if (typeof latency === 'number' && latency >= 100) merged[agent.id] = latency;
    }
    const lastRunId = currentSessionEvents[currentSessionEvents.length - 1]?.runId;
    if (!lastRunId) return merged;
    const runEvents = currentSessionEvents.filter(ev => ev.runId === lastRunId);
    const roomToAgent: Record<string, OfficeAgentId> = {
      reception: 'coordinator',
      ingest: 'ingest',
      security: 'security',
      customer: 'customer',
      professor: 'professor',
      classroom: 'professor',
      supervisor: 'supervisor',
      personas: 'personas',
      bugger: 'bugger',
    };
    for (let i = 1; i < runEvents.length; i++) {
      const prevMs = Date.parse(runEvents[i - 1].timestamp);
      const currMs = Date.parse(runEvents[i].timestamp);
      const agentId = roomToAgent[runEvents[i].room];
      const duration = currMs - prevMs;
      if (agentId && Number.isFinite(prevMs) && Number.isFinite(currMs) && duration >= 100) {
        merged[agentId] = duration;
      }
    }
    return merged;
  }, [agentLatencies, currentSessionEvents]);

  async function runSeed(overrideSeedId?: string, overrideMode?: 'offline' | 'live') {
    const activeSeedId = overrideSeedId || selectedSeed;
    const activeMode = overrideMode || seedExecutionMode;
    const activeSeedInfo = seedOptions.find(seed => seed.id === activeSeedId) || selectedSeedInfo;
    if (overrideSeedId) setSelectedSeed(overrideSeedId);
    if (overrideMode) setSeedExecutionMode(overrideMode);
    setTargetSelectedAfterTurn(false);
    const startedAt = performance.now();
    setRunningSeed(activeSeedId);
    setError('');
    setNotice('');
    try {
      const result = await api<Pick<SeedRun, 'id' | 'seedId' | 'status' | 'createdAt'> & {
        mode?: string;
        liveTurn?: {
          question: string;
          answer: string;
          respondingAgent: OfficeAgentId;
          respondingRoom: string;
          sourceMode: AiSourceMode;
          modelUsed: string;
          isAiGenerated: boolean;
          selectionMode?: 'auto' | 'manual';
          fallbackReason?: string;
          usage?: TokenUsage;
          latencyMs: number;
        };
      }>('/ai/office/run-seed', {
        method: 'POST',
        body: JSON.stringify({
          classId,
          seedId: activeSeedId,
          executionMode: activeMode,
          ...(activeMode === 'live'
            ? {
              ...(selectedSubjectId ? { subjectId: selectedSubjectId } : {}),
              modelOverride,
            }
            : {}),
        }),
      });
      const elapsed = result.liveTurn?.latencyMs ?? Math.round(performance.now() - startedAt);
      setLastLatencyMs(elapsed);
      setAgentLatencies({ [result.liveTurn?.respondingAgent || 'personas']: elapsed });
      if (result.liveTurn) {
        const liveTurn = result.liveTurn;
        if (liveTurn.usage) {
          setLastTurnUsage(liveTurn.usage);
          setSessionTokens(prev => prev + (liveTurn.usage?.totalTokens || 0));
        }
        setLastFallbackReason(liveTurn.fallbackReason || '');
        if (liveTurn.sourceMode === 'ollama_local' || modelOverride === 'ollama_local') {
          void refreshModelsHealth();
        }
        setChatMessages(previous => [
          ...previous,
          { role: 'user', text: `[Auditoria ${activeSeedId} · ${activeSeedInfo.persona}] ${liveTurn.question}` },
          {
            role: 'assistant',
            text: liveTurn.answer,
            requestedModelOverride: modelOverride,
            agentLabel: `${agentLabels[liveTurn.respondingAgent] || 'Personas'} · Auditoria ao Vivo`,
            agentNote: `${(elapsed / 1000).toFixed(1)}s`,
            source: {
              sourceMode: liveTurn.sourceMode,
              modelUsed: liveTurn.modelUsed,
              isAiGenerated: liveTurn.isAiGenerated,
              selectionMode: liveTurn.selectionMode,
              fallbackReason: liveTurn.fallbackReason,
              usage: liveTurn.usage,
            },
          },
        ]);
      }
      setSelectedRunId(result.id);
      setNotice(result.status === 'passed'
        ? `${activeSeedId} (${activeMode === 'live' ? 'Auditoria ao Vivo' : 'Offline'}) concluída: PASS.`
        : `${activeSeedId} concluída com falhas; confira as justificativas.`);
      await refreshState();
    } catch (err) {
      setRunningSeed('');
      handleError(err);
    }
  }

  const dispatchOfficeMessage = useCallback(async (
    rawText: string,
    opts?: { targetAgent?: OfficeAgentId | null; hint?: 'lesson_plan' | null },
  ) => {
    const message = rawText.trim();
    if (!selectedSubjectId || !message || chatPending || runningSeed) return;
    const effectiveTarget = opts?.targetAgent !== undefined ? opts.targetAgent : chatTargetAgent;
    if (opts?.targetAgent !== undefined) {
      setChatTargetAgent(opts.targetAgent);
      if (opts.targetAgent) {
        const targetRoom = rooms.find(item => item.agents.includes(opts.targetAgent!))?.id || 'reception';
        setSelectedAgentId(opts.targetAgent);
        setSelectedRoom(targetRoom);
      }
    }
    setTargetSelectedAfterTurn(false);
    const activeHint = opts?.hint !== undefined ? opts.hint : pendingIntentHint;
    const outboundMessage = activeHint === 'lesson_plan' && !/plano de aula/i.test(message)
      ? `Plano de aula: ${message}`
      : message;
    const nonLocal = chatMessages.filter(item => !item.local);
    const sanitizedHistory: typeof nonLocal = [];
    for (const item of nonLocal) {
      if (item.role === 'assistant' && item.source?.modelUsed === 'guardrail') {
        if (sanitizedHistory.length > 0 && sanitizedHistory[sanitizedHistory.length - 1].role === 'user') {
          sanitizedHistory.pop();
        }
        continue;
      }
      sanitizedHistory.push(item);
    }
    const history = sanitizedHistory
      .slice(-12)
      .map(item => ({
        role: item.role,
        text: item.text.slice(0, 1500),
      }));
    setChatMessages(previous => [...previous, { role: 'user', text: message }]);
    setChatPrompt('');
    setPendingIntentHint(null);
    setChatPending(true);
    setAgentLatencies({});
    setError('');
    setNotice('');
    setActiveRoute({
      fromRoomId: 'reception',
      toRoomId: effectiveTarget ? (rooms.find(item => item.agents.includes(effectiveTarget))?.id || 'classroom') : 'classroom',
      key: `chat-${Date.now()}`,
      startedAt: performance.now(),
    });
    const startedAt = performance.now();
    try {
      const response = await api<{
        answer: string;
        latencyMs?: number;
        respondingAgent?: OfficeAgentId;
        respondingRoom?: string;
        tokenBudget?: number;
        selectionMode?: 'auto' | 'manual';
        fallbackReason?: string;
        supervisorAudited?: boolean;
        usage?: TokenUsage;
      } & AiSourceMetadata>('/ai/office/chat', {
        method: 'POST',
        body: JSON.stringify({
          classId,
          subjectId: selectedSubjectId,
          message: outboundMessage,
          ...(effectiveTarget && effectiveTarget !== 'coordinator' ? { targetAgent: effectiveTarget } : {}),
          modelOverride,
          history,
          ...(simulateStudent ? { simulateStudent: true } : {}),
        }),
      });
      const elapsed = response.latencyMs ?? Math.round(performance.now() - startedAt);
      setLastLatencyMs(elapsed);
      if (response.usage) {
        setLastTurnUsage(response.usage);
        setSessionTokens(prev => prev + (response.usage?.totalTokens || 0));
      }
      setLastFallbackReason(response.fallbackReason || '');
      if (response.sourceMode === 'ollama_local' || modelOverride === 'ollama_local') {
        void refreshModelsHealth();
      }
      const latestEvents = eventsRef.current;
      const latestRunId = latestEvents[latestEvents.length - 1]?.runId;
      const runEvents = latestRunId ? latestEvents.filter(ev => ev.runId === latestRunId) : [];
      const isRoleCard = response.modelUsed === 'role_card';
      const wasBlocked = response.modelUsed === 'guardrail'
        || (!isRoleCard && response.respondingAgent === 'security')
        || runEvents.some(ev => ev.room === 'security' && ev.status === 'BLOCKED');
      const responder: OfficeAgentId = wasBlocked ? 'security' : (response.respondingAgent || 'professor');
      setAgentLatencies({ [responder]: elapsed });
      const responderRoom = rooms.find(item => item.agents.includes(responder))?.id || response.respondingRoom || 'classroom';
      setActiveRoute({
        fromRoomId: 'reception',
        toRoomId: responderRoom,
        key: `chat-done-${Date.now()}`,
        startedAt: performance.now(),
      });
      const badgeMap: Record<OfficeAgentId, string> = {
        coordinator: 'Coordinator · 01 Recepção',
        ingest: 'Receptor Data · 01 Recepção',
        security: 'Security · 02 Segurança',
        supervisor: 'Supervisor · 02 Supervisão',
        customer: 'Customer · 03 Inteligência',
        professor: 'Professor · 04 Sala de Aula',
        personas: 'Personas · 05 Lab de Personas',
        bugger: 'Bugger · 06 Oficina Bugger',
      };
      const agentLabel = response.sourceMode === 'deterministic_no_ai' && !wasBlocked && !isRoleCard
        ? 'Recepção · Consulta determinística'
        : badgeMap[responder];
      const agentNote = responder === 'professor' && response.supervisorAudited === true && !wasBlocked
        ? `✓ Auditado por Supervisor · ${(elapsed / 1000).toFixed(1)}s`
        : responder === 'professor' && response.sourceMode === 'ollama_local' && !wasBlocked
          ? `⚡ Modo Local · ${(elapsed / 1000).toFixed(1)}s`
          : `${(elapsed / 1000).toFixed(1)}s`;
      setChatMessages(previous => [...previous, {
        role: 'assistant',
        text: response.answer,
        requestedModelOverride: modelOverride,
        agentLabel,
        agentNote,
        source: {
          sourceMode: response.sourceMode,
          modelUsed: response.modelUsed,
          isAiGenerated: response.isAiGenerated,
          supervisorAudited: response.supervisorAudited,
          selectionMode: response.selectionMode,
          fallbackReason: response.fallbackReason,
          usage: response.usage,
        },
      }]);
    } catch (err) {
      handleError(err);
    } finally {
      setChatPending(false);
    }
  }, [selectedSubjectId, chatPending, runningSeed, pendingIntentHint, chatMessages, classId, chatTargetAgent, modelOverride, simulateStudent, refreshModelsHealth, handleError]);

  async function sendOfficeMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await dispatchOfficeMessage(chatPrompt);
  }

  async function uploadOfficeFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !selectedSubjectId || uploadingFile || chatPending) return;
    if (file.size > 20 * 1024 * 1024) {
      setError('O arquivo excede o limite máximo de 20 MB.');
      return;
    }
    if (!/\.(pdf|docx|txt|md|png|jpe?g|webp)$/i.test(file.name)) {
      setError('Formato não suportado. Envie .pdf, .docx, .txt, .md, .png, .jpg ou .webp.');
      return;
    }
    setUploadingFile(true);
    setError('');
    setNotice('');
    setSelectedAgentId('ingest');
    setSelectedRoom('reception');
    setActiveRoute({
      fromRoomId: 'reception',
      toRoomId: 'reception',
      key: `ingest-${Date.now()}`,
      startedAt: performance.now(),
    });
    const startedAt = performance.now();
    try {
      const formData = new FormData();
      formData.append('subjectId', selectedSubjectId);
      formData.append('file', file);
      const result = await api<{
        title: string;
        sourceName: string;
        summary: string;
        suggestedQuestion: string;
        totalChunks: number;
        ingestMode: 'deterministic' | 'multimodal_ai' | 'local_condensed';
        sourceMode: AiSourceMode;
        modelUsed: string;
        isAiGenerated: boolean;
      }>(`/classes/${classId}/rag-chunks/upload`, {
        method: 'POST',
        body: formData,
      });
      const elapsed = Math.round(performance.now() - startedAt);
      setLastLatencyMs(elapsed);
      setAgentLatencies({ ingest: elapsed });
      appendIngestCard(`direct-${Date.now()}`, {
        subjectId: selectedSubjectId,
        title: result.title,
        sourceName: result.sourceName,
        totalChunks: result.totalChunks,
        summary: result.summary,
        suggestedQuestion: result.suggestedQuestion,
        ingestMode: result.ingestMode,
        sourceMode: result.sourceMode,
        modelUsed: result.modelUsed,
        isAiGenerated: result.isAiGenerated,
      });
    } catch (err) {
      handleError(err);
    } finally {
      setUploadingFile(false);
    }
  }

  useEffect(() => {
    if (!queuedPrompt || queuedPrompt.subjectId !== selectedSubjectId || chatPending) return;
    const text = queuedPrompt.prompt;
    onConsumeQueuedPrompt?.();
    void dispatchOfficeMessage(text);
  }, [queuedPrompt, selectedSubjectId, chatPending, onConsumeQueuedPrompt, dispatchOfficeMessage]);

  function selectAgent(agentId: OfficeAgentId, roomId: string, openTab: HudTab = 'inspector') {
    setSelectedAgentId(agentId);
    setSelectedRoom(roomId);
    // Bug V-01: a pílula 'Direto' sempre acompanha o agente clicado (Roster ou Canvas).
    setChatTargetAgent(agentId === 'coordinator' ? null : agentId);
    setTargetSelectedAfterTurn(true);
    const nextTab = openTab === 'inspector' && hudTab === 'chat' ? 'chat' : openTab;
    setHudTab(agentId === 'customer' && nextTab === 'inspector' ? 'insights' : nextTab);
    setShowHud(true);
  }

  function routeTo(toRoomId: string, agentId: OfficeAgentId, openTab: HudTab) {
    const key = `${toRoomId}-${Date.now()}`;
    setActiveRoute({
      fromRoomId: 'reception',
      toRoomId,
      key,
      startedAt: performance.now(),
    });
    selectAgent(agentId, toRoomId, openTab);
    if (agentId === 'customer') setChatTargetAgent(null);
    setTargetSelectedAfterTurn(false);
    window.setTimeout(() => {
      setActiveRoute(current => (current?.key === key ? null : current));
    }, 4000);
  }

  function resetGuidedReception() {
    setEvents(previous => previous.map(event => ({ ...event, historical: true })));
    setActiveRoom('');
    setActiveRoute(null);
    setAgentLatencies({});
    setLastLatencyMs(null);
    setLastTurnUsage(null);
    setSessionTokens(0);
    setLastFallbackReason('');
    setChatMessages([]);
    setChatPrompt('');
    setPendingIntentHint(null);
    setNotice('');
    setError('');
    selectAgent('coordinator', 'reception', 'chat');
    setTargetSelectedAfterTurn(false);
  }

  async function handleReceptionShortcut(intent: 'study' | 'lesson_plan' | 'notebooklm' | 'personas') {
    if (!selectedSubjectId || chatPending) return;
    const discipline = currentSubject?.name || 'Disciplina';
    if (intent === 'study') {
      routeTo('classroom', 'professor', 'chat');
      setChatMessages([{
        role: 'assistant',
        local: true,
        agentLabel: 'Coordinator · 01 Recepção',
        text: `Encaminhei você para o **Professor (Sala 04)** em modo de tutoria progressiva. Qual tema ou dúvida de **${discipline}** vamos explorar passo a passo?`,
      }]);
      promptRef.current?.focus();
      return;
    }
    if (intent === 'lesson_plan') {
      routeTo('classroom', 'professor', 'chat');
      setPendingIntentHint('lesson_plan');
      setChatMessages([{
        role: 'assistant',
        local: true,
        agentLabel: 'Coordinator · 01 Recepção',
        text: `Vamos montar seu plano de aula em **${discipline}**! Me diga: **qual é o tema, a duração da aula e o objetivo principal?**`,
      }]);
      promptRef.current?.focus();
      return;
    }
    if (intent === 'notebooklm') {
      routeTo('customer', 'customer', 'chat');
      try {
        const info = await api<{
          ragChunkCount: number;
          notebookLmUrl: string;
          customNotebookLmUrl: string | null;
        }>(`/classes/${classId}/subjects/${selectedSubjectId}/notebooklm`);
        const isOwn = Boolean(info.customNotebookLmUrl) && info.customNotebookLmUrl !== OFFICIAL_NOTEBOOKLM_URL;
        setChatMessages([{
          role: 'assistant',
          local: true,
          agentLabel: 'Customer · 03 Inteligência do Aluno',
          text: `O **Acervo RAG** de **${discipline}** possui **${info.ragChunkCount}** trecho(s) indexado(s) nesta turma (única base usada nas citações verificadas). ${isOwn ? `Caderno externo próprio da disciplina: ${info.notebookLmUrl}.` : `Esta matéria não possui caderno externo próprio; o link padrão (${info.notebookLmUrl}) é o caderno institucional **Workshop Cortéx** (documentação do projeto, não indexada no RAG da disciplina).`}\n\nObservação técnica: sessões abertas diretamente na **ADK Dev UI (:8000/dev-ui)** operam sem escopo de turma/disciplina e não acessam estes ${info.ragChunkCount} trecho(s).`,
        }]);
        promptRef.current?.focus();
      } catch (err) {
        handleError(err);
      }
      return;
    }
    routeTo('personas', 'personas', 'inspector');
  }

  const activeNotebookUrl = notebookSpace?.notebookLmUrl || currentSubject?.notebookLmUrl || OFFICIAL_NOTEBOOKLM_URL;
  const activeCustomUrl = notebookSpace?.customNotebookLmUrl ?? currentSubject?.customNotebookLmUrl;
  const hasOwnNotebook = Boolean(activeCustomUrl) && activeCustomUrl !== OFFICIAL_NOTEBOOKLM_URL;
  const sourceCount = notebookSpace?.ragChunkCount ?? currentSubject?.ragChunkCount ?? 0;
  const nbUnreachable = notebookSpace?.availability?.state === 'unreachable';

  const knowledgeBubbles = useMemo(
    () =>
      resolveKnowledgeBubbles({
        subjectName: currentSubject?.name || 'sua disciplina',
        chunksCount: sourceCount,
        chatTargetAgent,
        targetSelectedAfterTurn,
        chatMessages,
        isPedagogicalExplanation,
      }),
    [currentSubject?.name, sourceCount, chatTargetAgent, targetSelectedAfterTurn, chatMessages],
  );

  function executeKnowledgeBubble(item: KnowledgeBubbleItem) {
    if (chatPending || uploadingFile || Boolean(runningSeed)) return;
    const act = item.action;
    if (act.kind === 'prompt') {
      void dispatchOfficeMessage(act.prompt, {
        ...(act.targetAgent !== undefined ? { targetAgent: act.targetAgent } : {}),
        ...(act.hint !== undefined ? { hint: act.hint } : {}),
      });
      return;
    }
    if (act.kind === 'reception_shortcut') {
      void handleReceptionShortcut(act.shortcut);
      return;
    }
    if (act.kind === 'upload_source') {
      uploadInputRef.current?.click();
      return;
    }
    if (act.kind === 'run_live_seed') {
      void runSeed(act.seedId, 'live');
    }
  }

  return <section className="cortex-office" aria-labelledby="cortex-office-title">
    <header className="office-command-bar">
      <div className="office-command-bar__left">
        <div className="office-command-bar__title">
          <h2 id="cortex-office-title">{className}{currentSubject ? ` · ${currentSubject.name}` : ''}</h2>
        </div>

        {!sharedSubjects && (
          <label className="office-topbar__subject" htmlFor="office-chat-subject">
            <span>Disciplina</span>
            <select
              id="office-chat-subject"
              value={selectedSubjectId}
              onChange={event => setSelectedSubjectId(event.target.value)}
              disabled={subjectsLoading || !subjects.length || chatPending}
            >
              <option value="">{subjectsLoading ? 'Carregando…' : 'Selecione'}</option>
              {subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
            </select>
          </label>
        )}

        <button
          type="button"
          className="office-focus-pill"
          onClick={resetGuidedReception}
          disabled={chatPending || uploadingFile || Boolean(runningSeed)}
        >
          Recepção Guiada
        </button>

        <div className="office-command-bar__links">
          <a
            href={activeNotebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`office-nb-link${nbUnreachable ? ' office-nb-link--attention' : ''}`}
            title={hasOwnNotebook
              ? (notebookSpace?.status || 'Abrir caderno próprio da disciplina no NotebookLM')
              : `Acervo RAG local da disciplina (${sourceCount} trechos no PostgreSQL). Sem link próprio na matéria, este atalho abre o caderno institucional Workshop Cortéx (externo ao RAG; ADK Dev UI :8000 opera sem escopo).`}
          >
            <span className="office-nb-link__dot" aria-hidden="true">{nbUnreachable ? '◐' : '●'}</span>
            {hasOwnNotebook ? 'NotebookLM Próprio' : 'Acervo RAG'} · {sourceCount} {sourceCount === 1 ? 'trecho' : 'trechos'} ↗
          </a>
          <a
            href={OFFICIAL_NOTEBOOKLM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="office-nb-secondary"
            title="Caderno Institucional Workshop Cortéx (documentação do projeto, separado do Acervo RAG da disciplina e da ADK Dev UI :8000 sem escopo)"
          >
            Workshop Cortéx ↗
          </a>
        </div>
      </div>

      <div className="office-command-bar__right">
        <label className="office-topbar__subject" htmlFor="office-model-override">
          <span>Motor</span>
          <select
            id="office-model-override"
            value={modelOverride}
            onChange={event => setModelOverride(event.target.value as ModelOverride)}
            disabled={chatPending || Boolean(runningSeed)}
            title="Selecionar motor de IA para o próximo turno"
          >
            <option value="auto">Auto (Cascata)</option>
            <option value="gemini">Gemini Flash</option>
            <option value="gemini_lite">Gemini Flash Lite</option>
            <option value="ollama_local">Ollama Local (qwen2.5:3b)</option>
          </select>
        </label>

        <label className="office-topbar__subject" htmlFor="office-profile-mode">
          <span>Perfil</span>
          <select
            id="office-profile-mode"
            value={simulateStudent ? 'student' : 'admin'}
            onChange={event => {
              const nextStudent = event.target.value === 'student';
              const currentKey = simulateStudent ? 'student' : 'admin';
              const nextKey = nextStudent ? 'student' : 'admin';
              if (currentKey === nextKey) return;
              chatHistoryByProfileRef.current[currentKey] = chatMessages;
              setSimulateStudent(nextStudent);
              setChatMessages(chatHistoryByProfileRef.current[nextKey] || []);
              setChatPrompt('');
              setChatTargetAgent(null);
              setSelectedAgentId('coordinator');
              setSelectedRoom('reception');
              setTargetSelectedAfterTurn(false);
              setPendingIntentHint(null);
              setLastFallbackReason('');
              setLastTurnUsage(null);
              setNotice(
                nextStudent
                  ? 'Perfil alterado para Simular Aluno — histórico isolado do Modo Admin.'
                  : 'Perfil alterado para Modo Admin — histórico isolado de Simular Aluno.',
              );
            }}
            disabled={chatPending || Boolean(runningSeed)}
            title="Modo Admin (operador/auditor) ou Simular Aluno no próximo turno"
          >
            <option value="admin">Modo Admin</option>
            <option value="student">Simular Aluno</option>
          </select>
        </label>

        <span className={`office-status office-status--${streamStatus}`} role="status">
          <span aria-hidden="true" />
          {streamStatus === 'connected' ? 'Ao vivo' : streamStatus === 'connecting' ? 'Conectando...' : streamStatus === 'reconnecting' ? 'Reconectando...' : 'Offline'}
        </span>

        <span className={`office-model-pill office-model-pill--${latestAssistantSource ? aiSourceTone(latestAssistantSource) : 'cloud'}`}>
          {latestAssistantSource ? aiSourceLabel(latestAssistantSource) : 'IA Cloud · gemini-flash-latest'}
        </span>

        <span className={`office-verdict ${verdict === 'APPROVED' ? 'office-verdict--approved' : verdict === 'BLOCKED' || verdict === 'CONTINGÊNCIA SEM IA' ? 'office-verdict--blocked' : verdict === 'REVISION_REQUIRED' ? 'office-verdict--revision' : ''}`}>
          {verdictLabel(verdict)}
        </span>
      </div>
    </header>

    {error && <p className="office-error" role="alert">{error}</p>}
    {notice && <p className="office-notice" role="status">{notice}</p>}
    {assetError && <p className="office-note" role="status">Usando avatares SVG de fallback. {assetError}</p>}
    {!subjectsLoading && !subjects.length && <p className="office-note" role="status">Cadastre uma disciplina nesta turma no Painel docente para iniciar uma conversa com o agente.</p>}

    <div className={`office-stage-layout office-shell-grid${!showRoster ? ' office-shell-grid--no-roster' : ''}${!showHud ? ' office-stage-layout--expanded office-shell-grid--no-hud' : ''}${chatExpanded && showHud ? ' office-stage-layout--chat-wide' : ''}`}>
      {showRoster && (
        <aside className="office-roster" aria-label="Equipe de 8 agentes do Escritório Cortéx">
          <div className="office-roster__head">
            <div>
              <span className="eyebrow">Equipe IA</span>
              <h3>8 Agentes</h3>
            </div>
            <button type="button" className="office-roster__close" onClick={() => setShowRoster(false)} title="Recolher lista de agentes">
              ×
            </button>
          </div>
          <ul className="office-roster__list">
            {officeAgents.map(agent => {
              const room = rooms.find(item => item.agents.includes(agent.id)) || rooms[0];
              const latestEvent = [...currentSessionEvents].reverse().find(ev => ev.room === agent.id || ev.room === room.id);
              const isLive = activeRoom === agent.id || activeRoom === room.id
                || (chatPending && ['coordinator', 'security', 'customer', 'professor', 'supervisor'].includes(agent.id))
                || (Boolean(runningSeed) && agent.id === 'personas');
              const isAlert = latestEvent?.status === 'BLOCKED' || latestEvent?.status === 'FAILED' || latestEvent?.status === 'REVISION_REQUIRED';
              const isSelected = selectedAgentId === agent.id;
              const latency = effectiveAgentLatencies[agent.id];
              const pixelSrc = assets?.agents[agent.id]?.idle || `/office/agents/${agent.id}-idle.webp`;
              return (
                <li key={agent.id}>
                  <button
                    type="button"
                    className={`office-roster__item${isSelected ? ' office-roster__item--selected' : ''}${isLive ? ' office-roster__item--live' : ''}${isAlert ? ' office-roster__item--alert' : ''}`}
                    onClick={() => selectAgent(agent.id, room.id)}
                    aria-pressed={isSelected}
                  >
                    <img className="office-roster__avatar" src={pixelSrc} alt={agentLabels[agent.id]} width={32} height={32} />
                    <span className="office-roster__meta">
                      <strong>{agentLabels[agent.id]}</strong>
                      <small>{room.title}</small>
                      <span className="office-roster__status">
                        {isLive ? '● Ativo agora' : isAlert ? `▲ ${latestEvent?.status}` : latestEvent ? `✓ ${latestEvent.status}` : '· Na Copa / Ocioso'}
                        {typeof latency === 'number' && latency >= 100 ? ` · ${(latency / 1000).toFixed(1)}s` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
      )}

      <section className="office-floor" aria-label="Maquete isométrica 2.5D do Instituto Córtex de Aprendizagem">
        <OfficePixelCanvas
          rooms={rooms}
          agentLabels={agentLabels}
          events={currentSessionEvents}
          selectedAgentId={selectedAgentId}
          busyMode={chatPending ? 'chat' : runningSeed ? 'seed' : 'idle'}
          activeRoute={activeRoute}
          agentLatencies={effectiveAgentLatencies}
          lastLatencyMs={lastLatencyMs}
          chatExpanded={chatExpanded}
          showRoster={showRoster}
          showActivity={showActivity}
          showHud={showHud}
          onToggleRoster={() => setShowRoster(v => !v)}
          onToggleActivity={() => setShowActivity(v => !v)}
          onToggleHud={() => setShowHud(v => !v)}
          onAgentSelect={selectAgent}
        />

        {showActivity && (
          <section className="office-activity-drawer" aria-label="Atividades ao vivo do escritório">
            <div className="office-activity-drawer__head">
              <div>
                <strong>Atividades ao vivo</strong>
                <span>{events.length ? `${events.length} eventos recentes` : 'Aguardando fluxo'}</span>
              </div>
              <button type="button" className="office-activity-drawer__close" onClick={() => setShowActivity(false)} title="Recolher atividades">
                Recolher
              </button>
            </div>
            {events.length ? (
              <ul className="office-activity-drawer__list">
                {events.slice(-6).reverse().map((ev, index) => (
                  <li key={`${ev.runId}-${ev.timestamp}-${index}`}>
                    <time>{new Date(ev.timestamp).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
                    <span className="office-activity-drawer__room">{ev.room}</span>
                    <span className={`office-activity-drawer__status office-activity-drawer__status--${ev.status === 'BLOCKED' || ev.status === 'FAILED' ? 'alert' : ev.status === 'APPROVED' || ev.status === 'PASS' || ev.status === 'LOADED' || ev.status === 'PASSED' ? 'ok' : 'info'}`}>
                      {ev.origin === 'student_portal' && <span className="office-activity-drawer__origin">Portal do Aluno</span>}
                      {ev.historical ? 'Histórico · ' : ''}{ev.status}
                    </span>
                    <span className="office-activity-drawer__details">{ev.historical ? `Histórico · ${ev.details}` : ev.details}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="office-activity-drawer__empty">Envie uma mensagem ou execute uma seed para acompanhar as transições das salas em tempo real.</p>
            )}
          </section>
        )}
      </section>

      {showHud && <aside className="office-hud" aria-label="HUD operacional do Escritório Cortéx">
        <div className="office-hud__selected">
          <span className="office-inspector__portrait">
            <RoomAvatar agentId={selectedAgentId} assets={assets?.agents[selectedAgentId]} active={selectedRoomIsActive} />
          </span>
          <div className="office-hud__selected-meta">
            <strong>{agentLabels[selectedAgentId]} · {selectedRoomData.title}</strong>
            <span>{selectedRoomIsActive ? 'Processando evento ao vivo' : selectedRoomData.purpose}</span>
          </div>
        </div>

        <section className="office-telemetry-panel" aria-label="Telemetria de tokens e status do Ollama">
          <button
            type="button"
            className="office-telemetry-strip"
            aria-expanded={telemetryOpen}
            onClick={() => setTelemetryOpen(open => !open)}
            title="Mostrar ou ocultar detalhes de GPU, VRAM e tokens"
          >
            <span className={`office-ollama-pill${modelsHealth?.ollama.online ? ' office-ollama-pill--online' : ''}`}>
              <i aria-hidden="true" />
              {modelsHealth?.ollama.online
                ? `Ollama ${modelsHealth.ollama.loadedModels[0]?.processor?.replace(' (VRAM)', '') || 'online'}`
                : modelsHealth ? 'Ollama Offline' : 'Verificando Ollama…'}
            </span>
            <span className="office-telemetry-strip__tokens">
              {sessionTokens.toLocaleString('pt-BR')}/{Math.round((modelsHealth?.tokenBudget || 32000) / 1000)}k tok {telemetryOpen ? '▴' : '▾'}
            </span>
          </button>
          {telemetryOpen && (<>
          <div className="office-telemetry-panel__row">
            <span className={`office-ollama-pill${modelsHealth?.ollama.online ? ' office-ollama-pill--online' : ''}`}>
              <i aria-hidden="true" />
              {modelsHealth
                ? modelsHealth.ollama.online
                  ? `Ollama Online · ${modelsHealth.ollama.latencyMs ?? 0}ms`
                  : 'Ollama Offline'
                : 'Verificando Ollama…'}
            </span>
            <button
              type="button"
              className="office-telemetry-refresh"
              onClick={() => void refreshModelsHealth()}
              disabled={healthLoading}
              title="Atualizar status do Ollama e memória VRAM"
            >
              {healthLoading ? '…' : '↻'}
            </button>
          </div>
          <div className="office-telemetry-panel__meta">
            <span>
              {modelsHealth?.ollama.loadedModels.length
                ? `GPU/VRAM: ${modelsHealth.ollama.loadedModels.map(m => `${m.name} · ${formatBytesGiB(m.sizeVramBytes || m.sizeBytes)} · ${m.processor || `${m.gpuPercent ?? 100}% GPU`}${m.contextLength ? ` · ctx ${m.contextLength}` : ''}`).join(', ')}`
                : modelsHealth?.ollama.availableModels.length
                  ? `Locais prontos: ${modelsHealth.ollama.availableModels.slice(0, 3).join(', ')} (sob demanda na GPU)`
                  : 'Nenhum modelo local carregado'}
            </span>
          </div>
          <div className="office-telemetry-panel__tokens">
            <div>
              <small>Último turno</small>
              <strong>
                {lastTurnUsage
                  ? `${lastTurnUsage.totalTokens} tok (${lastTurnUsage.promptTokens}↑/${lastTurnUsage.outputTokens}↓)${lastTurnUsage.tokensPerSecond ? ` · ${lastTurnUsage.tokensPerSecond} tok/s` : ''}`
                  : '0 tok'}
              </strong>
            </div>
            <div>
              <small>Sessão / Cota</small>
              <strong>{sessionTokens.toLocaleString('pt-BR')} / {(modelsHealth?.tokenBudget || 32000).toLocaleString('pt-BR')}</strong>
            </div>
          </div>
          <div className="office-telemetry__bar" aria-hidden="true">
            <span style={{ width: `${Math.min(100, Math.round((sessionTokens / (modelsHealth?.tokenBudget || 32000)) * 100))}%` }} />
          </div>
          {lastFallbackReason && (
            <p className="office-telemetry-panel__fallback">Contingência: {lastFallbackReason}</p>
          )}
          </>)}
        </section>

        <div className={`office-hud__tabs${selectedAgentId === 'customer' ? ' office-hud__tabs--customer' : ''}`} role="tablist" aria-label="Modos do HUD">
          <button
            type="button"
            role="tab"
            aria-selected={hudTab === 'chat'}
            className={hudTab === 'chat' ? 'office-hud__tab office-hud__tab--active' : 'office-hud__tab'}
            onClick={() => setHudTab('chat')}
          >
            Chat ao Vivo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={hudTab === 'inspector'}
            className={hudTab === 'inspector' ? 'office-hud__tab office-hud__tab--active' : 'office-hud__tab'}
            onClick={() => setHudTab('inspector')}
          >
            Inspetor & Seeds
          </button>
          {selectedAgentId === 'customer' && (
            <button
              type="button"
              role="tab"
              aria-selected={hudTab === 'insights'}
              className={hudTab === 'insights' ? 'office-hud__tab office-hud__tab--active' : 'office-hud__tab'}
              onClick={() => setHudTab('insights')}
            >
              Inteligência &amp; Histórico
            </button>
          )}
        </div>

        {hudTab === 'chat' ? (
          <section className="office-hud__panel office-chat" aria-labelledby="office-chat-title">
            <h3 id="office-chat-title" className="office-hud__sr-heading">Conversar com o Escritório</h3>
            <button
              type="button"
              className="office-chat__expand"
              aria-pressed={chatExpanded}
              onClick={() => setChatExpanded(prev => !prev)}
              title="Ampliar o painel de conversa para leitura confortável"
            >
              {chatExpanded ? '⤢ Reduzir Chat' : '⤢ Expandir Chat'}
            </button>
            <div
              ref={chatMessagesRef}
              className="office-chat__messages notranslate"
              translate="no"
              data-no-translate="true"
              data-immersive-translate-walked="true"
              data-immersive-translate-effect="excluded"
              aria-live="polite"
            >
              {chatMessages.length
                ? chatMessages.map((message, index) => {
                  const engineSwitchNotice = buildEngineSwitchNotice(message);
                  return <article
                  className={`office-chat__message office-chat__message--${message.role}${message.ingestCard ? ' office-ingest-card' : ''} notranslate`}
                  data-cortex-bubble="1"
                  translate="no"
                  data-no-translate="true"
                  data-immersive-translate-walked="true"
                  data-immersive-translate-effect="excluded"
                  key={`${message.role}-${index}`}
                >
                  <div className="office-chat__message-head" data-cortex-slot="head">
                    <div>
                      <CanonicalText
                        as="strong"
                        text={message.role === 'user' ? 'Você' : (message.agentLabel || 'Escritório Cortéx')}
                      />
                      {message.agentNote && (
                        <CanonicalText className="office-chat__agent-note" text={message.agentNote} />
                      )}
                    </div>
                    {message.role === 'assistant' && (
                      message.ingestCard
                        ? <CanonicalText
                          className={`office-source-badge office-source-badge--${aiSourceTone(message.source)}`}
                          text={message.ingestCard.ingestMode === 'multimodal_ai'
                            ? `Receptor Data · ${message.ingestCard.modelUsed}`
                            : message.ingestCard.ingestMode === 'local_condensed'
                              ? `IA Local · ${message.ingestCard.modelUsed.replace(/^ollama_chat\//, '')}`
                              : 'Extração rápida · 0 tokens'}
                        />
                        : message.local
                          ? <CanonicalText className="office-source-badge office-source-badge--local-route" text="Recepção" />
                          : <CanonicalText
                            className={`office-source-badge office-source-badge--${aiSourceTone(message.source)}`}
                            text={aiSourceLabel(message.source)}
                          />
                    )}
                  </div>
                  {engineSwitchNotice && (
                    <CanonicalText
                      as="p"
                      slot="notice"
                      className="office-chat__engine-notice notranslate"
                      testId="engine-switch-notice"
                      style={{
                        margin: '0.35rem 0',
                        padding: '0.35rem 0.55rem',
                        borderRadius: '6px',
                        border: '1px solid #58cdd2',
                        background: 'rgba(19, 38, 66, 0.85)',
                        color: '#eef6fc',
                        fontSize: '0.72rem',
                        lineHeight: 1.35,
                      }}
                      text={engineSwitchNotice}
                    />
                  )}
                  <FormattedChatText text={message.text} slot="body" />
                  {message.ingestCard && (
                    <div className="office-ingest-card__body" data-cortex-slot="ingest">
                      {message.ingestCard.summary && (
                        <p className="office-ingest-card__summary">{message.ingestCard.summary}</p>
                      )}
                      <button
                        type="button"
                        className="office-ingest-card__cta"
                        disabled={chatPending || uploadingFile}
                        onClick={() => void dispatchOfficeMessage(message.ingestCard?.suggestedQuestion || '')}
                      >
                        Testar pergunta sobre esta fonte →
                      </button>
                    </div>
                  )}
                </article>;
                })
                : <section
                  className="office-reception notranslate"
                  translate="no"
                  data-no-translate="true"
                  data-immersive-translate-walked="true"
                  data-immersive-translate-effect="excluded"
                  aria-label="Recepção Guiada do Coordinator"
                >
                  <div className="office-reception__head">
                    <img src="/office/agents/coordinator-idle.webp" alt="Coordinator" width={32} height={32} />
                    <div>
                      <strong>Coordinator · 01 Recepção</strong>
                      <p>Como posso ajudar hoje em <strong>{currentSubject?.name || 'sua disciplina'}</strong>?</p>
                    </div>
                  </div>
                  <div className="office-reception__intents">
                    <button type="button" className="office-reception__intent" disabled={chatPending || !selectedSubjectId} onClick={() => void handleReceptionShortcut('study')}>
                      Tirar dúvida · Sala 04
                    </button>
                    <button type="button" className="office-reception__intent" disabled={chatPending || !selectedSubjectId} onClick={() => void handleReceptionShortcut('lesson_plan')}>
                      Plano de aula · Acervo
                    </button>
                    <button type="button" className="office-reception__intent" disabled={chatPending || !selectedSubjectId} onClick={() => void handleReceptionShortcut('notebooklm')}>
                      NotebookLM &amp; Fontes
                    </button>
                    <button type="button" className="office-reception__intent" disabled={chatPending || !selectedSubjectId} onClick={() => void handleReceptionShortcut('personas')}>
                      Simular guardrails · QA
                    </button>
                  </div>
                </section>}
              {(chatPending || uploadingFile) && (
                <p className="office-chat__pending office-chat__pending--live" role="status">
                  <i aria-hidden="true" />
                  {uploadingFile ? 'Receptor Data analisando e indexando a fonte…' : pendingStageLabel}
                </p>
              )}
              {knowledgeBubbles.length > 0 && !chatPending && !uploadingFile && !runningSeed && (
                <div className="office-chat__chips office-knowledge-bubbles" role="group" aria-label="Balões de conhecimento guiados">
                  {knowledgeBubbles.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      className="office-chat__chip"
                      data-bubble-id={item.id}
                      onClick={() => executeKnowledgeBubble(item)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form className="office-chat__form" onSubmit={event => void sendOfficeMessage(event)}>
              <div className="office-chat__composer-top">
                <label htmlFor="office-chat-prompt">Sua mensagem</label>
                {chatTargetAgent && chatTargetAgent !== 'coordinator' && (
                  <span className="office-chat__target-pill">
                    Direto: {agentLabels[chatTargetAgent]}
                    <button
                      type="button"
                      onClick={() => {
                        setChatTargetAgent(null);
                        setTargetSelectedAfterTurn(false);
                      }}
                      title="Voltar para triagem automática"
                    >
                      ×
                    </button>
                  </span>
                )}
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"
                  className="office-hud__sr-heading"
                  aria-label="Enviar arquivo para o Receptor Data"
                  onChange={event => void uploadOfficeFile(event)}
                />
                <button
                  type="button"
                  className="office-chat__upload-btn"
                  disabled={!selectedSubjectId || chatPending || uploadingFile || Boolean(runningSeed)}
                  onClick={() => uploadInputRef.current?.click()}
                  title="Enviar PDF, DOCX, TXT, MD ou imagem (até 20 MB) para o Receptor Data"
                >
                  {uploadingFile ? 'Indexando…' : '+ Enviar fonte (20 MB)'}
                </button>
              </div>
              <textarea
                ref={promptRef}
                id="office-chat-prompt"
                value={chatPrompt}
                onChange={event => setChatPrompt(event.target.value)}
                maxLength={4000}
                rows={2}
                required
                placeholder="Converse com os agentes sobre esta disciplina…"
              />
              <button className="office-run-button" type="submit" disabled={!selectedSubjectId || !chatPrompt.trim() || chatPending || uploadingFile || Boolean(runningSeed)}>
                {chatPending ? 'Aguardando resposta…' : 'Enviar ao Escritório'}
              </button>
            </form>
          </section>
        ) : hudTab === 'insights' && selectedAgentId === 'customer' ? (
          <StudentStudyInsightsPanel
            classId={classId}
            subjectId={selectedSubjectId}
            onSessionExpired={onSessionExpired}
          />
        ) : (
          <section className="office-hud__panel office-inspector" aria-labelledby="office-inspector-title">
            <div className="office-inspector__summary">
              <h3 id="office-inspector-title">{selectedRoomData.title}</h3>
              <dl>
                <div><dt>Agentes</dt><dd>{selectedRoomData.agents.map(agent => agentLabels[agent]).join(', ')}</dd></div>
                <div><dt>Cascata / mecanismo</dt><dd>{selectedRoomData.model}</dd></div>
                <div><dt>Atividade</dt><dd>{selectedRoomIsActive ? 'Processando evento' : 'Aguardando atividade'}</dd></div>
              </dl>
            </div>

            <div className="office-inspector__logs">
              <h4>Trace ao vivo (office_trace)</h4>
              {events.length
                ? <ul>{events.slice(-6).reverse().map((event, index) => <li key={`${event.runId}-${event.timestamp}-${index}`}><strong>{event.room}</strong><span>{event.historical ? 'Histórico · ' : ''}{event.status} · {event.details}</span></li>)}</ul>
                : <p>Nenhuma transição recebida para esta sessão.</p>}
            </div>

            <div className="office-seeds" aria-labelledby="office-seeds-title">
              <div className="office-seeds__heading">
                <h4 id="office-seeds-title">Seeds &amp; Auditoria QA</h4>
                <span>{loading ? 'Carregando…' : `${runs.length} exec.`}</span>
              </div>
              <div className="office-seed-mode-toggle" role="group" aria-label="Modo de execução da seed">
                <button
                  type="button"
                  aria-pressed={seedExecutionMode === 'offline'}
                  className={seedExecutionMode === 'offline' ? 'office-seed-mode--active' : undefined}
                  onClick={() => setSeedExecutionMode('offline')}
                  disabled={Boolean(runningSeed)}
                >
                  Simulação Offline (Rápida)
                </button>
                <button
                  type="button"
                  aria-pressed={seedExecutionMode === 'live'}
                  className={seedExecutionMode === 'live' ? 'office-seed-mode--active' : undefined}
                  onClick={() => setSeedExecutionMode('live')}
                  disabled={Boolean(runningSeed)}
                >
                  Auditoria ao Vivo (LLM Real)
                </button>
              </div>
              <div className="office-seed-picker" role="group" aria-label="Selecionar seed de avaliação">
                {seedOptions.map(seed => <button
                  key={seed.id}
                  type="button"
                  className={selectedSeed === seed.id ? 'office-seed office-seed--selected' : 'office-seed'}
                  aria-pressed={selectedSeed === seed.id}
                  onClick={() => setSelectedSeed(seed.id)}
                >
                  <strong>{seed.id}</strong>
                  <span>{seed.persona}</span>
                </button>)}
              </div>

              <div className="office-seed-action">
                <p><strong>{selectedSeedInfo.persona}:</strong> {selectedSeedInfo.description}</p>
                <button type="button" className="office-run-button" disabled={Boolean(runningSeed) || chatPending} onClick={() => void runSeed()}>
                  {runningSeed ? `Executando ${runningSeed}…` : `Executar ${selectedSeed}`}
                </button>
              </div>

              {latestResult?.dialogue && (
                <div className="office-dialogue">
                  <p><strong>Entrada:</strong> {latestResult.dialogue.request}</p>
                  <p>
                    <strong>
                      {latestResult.dialogue.synthetic_fixture === false
                        ? `Resposta ao vivo (${latestResult.dialogue.model_used || 'LLM'}):`
                        : 'Referência:'}
                    </strong>{' '}
                    {latestResult.dialogue.live_response || latestResult.dialogue.reference || 'Bloqueio esperado antes de uma resposta do modelo.'}
                  </p>
                </div>
              )}

              {latestResult && (
                <div className="office-evaluation">
                  <h4>
                    Justificativas · {latestResult.status}
                    {latestResult.dialogue?.synthetic_fixture === false && (
                      <span className="office-evaluation__badge">
                        AO VIVO · {latestResult.dialogue.model_used || 'LLM'}
                      </span>
                    )}
                  </h4>
                  <ul>{latestResult.justification.map(check => <li key={check.name}><strong>{check.status}</strong> · {check.details}</li>)}</ul>
                </div>
              )}

              <div className="office-history">
                <h4>Histórico da turma</h4>
                {runs.length
                  ? <ul>{runs.slice(0, 8).map(run => <li key={run.id}>
                    <button type="button" aria-pressed={selectedRun?.id === run.id} onClick={() => {
                      setSelectedRunId(run.id);
                      setSelectedSeed(run.seedId);
                      setEvents(eventsForRun(run));
                      setActiveRoom('');
                      setAgentLatencies({});
                      setLastLatencyMs(null);
                    }}>
                      <strong>{run.seedId}</strong>
                      <span className={`office-history__status office-history__status--${run.status}`}>{run.status.toUpperCase()}</span>
                      <time dateTime={run.createdAt}>{new Date(run.createdAt).toLocaleString('pt-BR')}</time>
                    </button>
                  </li>)}</ul>
                  : <p>Nenhuma seed executada para esta turma.</p>}
              </div>
            </div>
          </section>
        )}
      </aside>}
    </div>
  </section>;
}
