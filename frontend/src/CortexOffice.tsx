import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api } from './api';
import FormattedChatText from './FormattedChatText';
import NotebookLmSpace, { OFFICIAL_NOTEBOOKLM_URL } from './NotebookLmSpace';
import OfficePixelCanvas from './OfficePixelCanvas';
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
  dialogue?: { request: string; reference?: string | null; synthetic_fixture: boolean };
  justification: { name: string; status: 'PASS' | 'FAIL'; details: string }[];
  office_trace: OfficeTrace[];
};
type SeedReport = {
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
type OfficeEvent = OfficeTrace & { type: string; runId: string; seedId?: string };
type Subject = { id: string; name: string; notebookLmUrl?: string | null; customNotebookLmUrl?: string | null };
type AiSourceMode = 'gemini' | 'gemini_lite' | 'ollama_local' | 'deterministic_no_ai';
type AiSourceMetadata = { sourceMode: AiSourceMode; modelUsed: string; isAiGenerated: boolean };
type ChatMessage = {
  role: 'user' | 'assistant';
  text: string;
  source?: AiSourceMetadata;
  agentLabel?: string;
  agentNote?: string;
  local?: boolean;
};
type ActiveRoute = { fromRoomId: string; toRoomId: string; key: string; startedAt: number };
type HudTab = 'chat' | 'inspector';
type Room = {
  id: string;
  title: string;
  wing: OfficeWing;
  agents: OfficeAgentId[];
  model: string;
  purpose: string;
};

const rooms: Room[] = [
  { id: 'reception', title: '01 Recepção & Triagem', wing: 'ala1', agents: ['coordinator', 'ingest'], model: 'gemini-flash-latest + gemini-2.5-flash-lite (OCR)', purpose: 'Triagem de intenção, ingestão multimodal e roteamento.' },
  { id: 'security', title: '02 Segurança e supervisão', wing: 'ala1', agents: ['security', 'supervisor'], model: 'Regras determinísticas (<50 ms)', purpose: 'Bloqueio de riscos e revisão antes da liberação.' },
  { id: 'customer', title: '03 Inteligência do aluno', wing: 'ala1', agents: ['customer'], model: 'NestJS + regras determinísticas', purpose: 'Carrega somente contexto pedagógico minimizado.' },
  { id: 'classroom', title: '04 Sala de aula', wing: 'ala1', agents: ['professor'], model: 'gemini-flash-latest → gemini-flash-lite-latest → qwen2.5:3b', purpose: 'Orientação pelo Método Cortéx com citações.' },
  { id: 'personas', title: '05 Lab de personas', wing: 'ala2', agents: ['personas'], model: 'Avaliação determinística local', purpose: 'Executa fixtures sintéticas e seeds auditáveis.' },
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
  if (!source || !source.isAiGenerated || source.sourceMode === 'deterministic_no_ai') {
    return 'Sem IA · Consulta determinística do acervo (modelos indisponíveis)';
  }
  if (source.sourceMode === 'gemini') return `IA Cloud · ${source.modelUsed || 'gemini-flash-latest'}`;
  if (source.sourceMode === 'gemini_lite') return `IA Cloud · ${source.modelUsed || 'gemini-flash-lite-latest'}`;
  return `IA Local · ${source.modelUsed.replace(/^ollama_chat\//, '') || 'qwen2.5:3b'} (contingência)`;
}

function aiSourceTone(source?: AiSourceMetadata): 'cloud' | 'local' | 'no-ai' {
  if (!source || !source.isAiGenerated || source.sourceMode === 'deterministic_no_ai') return 'no-ai';
  if (source.sourceMode === 'ollama_local') return 'local';
  return 'cloud';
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
    && typeof event.timestamp === 'string';
}

function eventTrace(trace: OfficeTrace, runId: string, seedId: string): OfficeEvent {
  return { ...trace, type: 'room.transition', runId, seedId };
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
    },
  ];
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

export default function CortexOffice({ classId, className, onSessionExpired }: {
  classId: string;
  className: string;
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
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectsLoading, setSubjectsLoading] = useState(true);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [chatPrompt, setChatPrompt] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatPending, setChatPending] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [runs, setRuns] = useState<SeedRun[]>([]);
  const [events, setEvents] = useState<OfficeEvent[]>([]);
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
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const eventsRef = useRef<OfficeEvent[]>([]);
  eventsRef.current = events;

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      onSessionExpired();
      return;
    }
    setError(err instanceof Error ? err.message : 'Não foi possível carregar o Escritório IA.');
  }, [onSessionExpired]);

  const refreshState = useCallback(async () => {
    try {
      const state = await api<OfficeState>(`/ai/office/state?classId=${encodeURIComponent(classId)}`);
      setRuns(state.runs);
      if (state.runs[0]) {
        setSelectedRunId(current => current || state.runs[0].id);
        setEvents(eventsForRun(state.runs[0]));
      }
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  }, [classId, handleError]);

  useEffect(() => {
    void refreshState();
    discoverOfficeAssets().then(setAssets).catch(err => {
      setAssetError(err instanceof Error ? err.message : 'Assets opcionais indisponíveis.');
    });
  }, [refreshState]);

  useEffect(() => {
    let active = true;
    setSubjectsLoading(true);
    setSubjects([]);
    setSelectedSubjectId('');
    setChatMessages([]);
    setChatPrompt('');
    api<Subject[]>(`/classes/${classId}/subjects`).then(items => {
      if (!active) return;
      setSubjects(items);
      setSelectedSubjectId(items[0]?.id || '');
    }).catch(err => {
      if (active) handleError(err);
    }).finally(() => {
      if (active) setSubjectsLoading(false);
    });
    return () => { active = false; };
  }, [classId, handleError]);

  useEffect(() => {
    let active = true;
    const stream = new EventSource(`/api/ai/office/stream?classId=${encodeURIComponent(classId)}`);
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
      setEvents(previous => [...previous, payload].slice(-60));
      const terminal = ['seed.completed', 'seed.failed', 'chat.completed', 'chat.failed', 'chat.deterministic', 'ingest.completed', 'ingest.failed'].includes(payload.type);
      setActiveRoom(terminal ? '' : payload.room);
      if (payload.type === 'seed.started' && payload.seedId) setRunningSeed(payload.seedId);
      if (payload.type === 'seed.completed' || payload.type === 'seed.failed') {
        setRunningSeed('');
        void refreshState();
      }
    };
    const eventTypes = ['seed.started', 'room.transition', 'seed.completed', 'seed.failed', 'chat.started', 'chat.completed', 'chat.failed', 'chat.deterministic', 'ingest.started', 'ingest.completed', 'ingest.fallback', 'ingest.failed'];
    for (const eventType of eventTypes) stream.addEventListener(eventType, receive);
    stream.onopen = () => { if (active) setStreamStatus('connected'); };
    stream.onerror = () => {
      if (active) setStreamStatus(stream.readyState === EventSource.CLOSED ? 'disconnected' : 'reconnecting');
    };
    return () => {
      active = false;
      stream.close();
    };
  }, [classId, refreshState]);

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
  const latestEventItem = events[events.length - 1];
  const supervisorEvent = [...events].reverse().find(event => event.room === 'supervisor' && event.type === 'room.transition');
  const latestAssistantSource = [...chatMessages].reverse().find(msg => msg.role === 'assistant')?.source;
  const verdict = latestEventItem?.type === 'chat.deterministic' || latestAssistantSource?.sourceMode === 'deterministic_no_ai'
    ? 'CONTINGÊNCIA SEM IA'
    : supervisorEvent?.status
      || selectedRun?.report.results[0]?.office_trace.find(trace => trace.room === 'supervisor')?.status
      || '';
  const currentSubject = subjects.find(item => item.id === selectedSubjectId);

  const effectiveAgentLatencies = useMemo(() => {
    const merged: Partial<Record<OfficeAgentId, number>> = { ...agentLatencies };
    const lastRunId = events[events.length - 1]?.runId;
    if (!lastRunId) return merged;
    const runEvents = events.filter(ev => ev.runId === lastRunId);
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
      if (agentId && Number.isFinite(prevMs) && Number.isFinite(currMs) && currMs >= prevMs) {
        merged[agentId] = Math.max(1, currMs - prevMs);
      }
    }
    return merged;
  }, [agentLatencies, events]);

  async function runSeed() {
    const startedAt = performance.now();
    setRunningSeed(selectedSeed);
    setError('');
    setNotice('');
    try {
      const result = await api<Pick<SeedRun, 'id' | 'seedId' | 'status' | 'createdAt'>>('/ai/office/run-seed', {
        method: 'POST',
        body: JSON.stringify({ classId, seedId: selectedSeed }),
      });
      const elapsed = Math.round(performance.now() - startedAt);
      setLastLatencyMs(elapsed);
      setAgentLatencies({ personas: elapsed });
      setSelectedRunId(result.id);
      setNotice(result.status === 'passed'
        ? `${selectedSeed} concluída: PASS.`
        : `${selectedSeed} concluída com falhas; confira as justificativas.`);
      await refreshState();
    } catch (err) {
      setRunningSeed('');
      handleError(err);
    }
  }

  async function sendOfficeMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = chatPrompt.trim();
    if (!selectedSubjectId || !message || chatPending || runningSeed) return;
    const outboundMessage = pendingIntentHint === 'lesson_plan' && !/plano de aula/i.test(message)
      ? `Plano de aula: ${message}`
      : message;
    const history = chatMessages
      .filter(item => !item.local)
      .slice(-8)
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
      toRoomId: 'classroom',
      key: `chat-${Date.now()}`,
      startedAt: performance.now(),
    });
    const startedAt = performance.now();
    try {
      const response = await api<{ answer: string } & AiSourceMetadata>('/ai/office/chat', {
        method: 'POST',
        body: JSON.stringify({ classId, subjectId: selectedSubjectId, message: outboundMessage, history }),
      });
      const elapsed = Math.round(performance.now() - startedAt);
      setLastLatencyMs(elapsed);
      setAgentLatencies({ professor: elapsed });
      const latestEvents = eventsRef.current;
      const latestRunId = latestEvents[latestEvents.length - 1]?.runId;
      const runEvents = latestRunId ? latestEvents.filter(ev => ev.runId === latestRunId) : [];
      const wasBlocked = runEvents.some(ev => ev.room === 'security' && ev.status === 'BLOCKED');
      const agentLabel = response.sourceMode === 'deterministic_no_ai'
        ? 'Recepção · Consulta determinística'
        : wasBlocked
          ? 'Security · 02 Segurança'
          : 'Professor · 04 Sala de Aula';
      const agentNote = response.sourceMode !== 'deterministic_no_ai' && !wasBlocked
        ? '✓ Auditado por Supervisor'
        : undefined;
      setChatMessages(previous => [...previous, {
        role: 'assistant',
        text: response.answer,
        agentLabel,
        agentNote,
        source: {
          sourceMode: response.sourceMode,
          modelUsed: response.modelUsed,
          isAiGenerated: response.isAiGenerated,
        },
      }]);
    } catch (err) {
      handleError(err);
    } finally {
      setChatPending(false);
    }
  }

  function selectAgent(agentId: OfficeAgentId, roomId: string, openTab: HudTab = 'inspector') {
    setSelectedAgentId(agentId);
    setSelectedRoom(roomId);
    setHudTab(openTab);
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
    window.setTimeout(() => {
      setActiveRoute(current => (current?.key === key ? null : current));
    }, 4000);
  }

  function resetGuidedReception() {
    setChatMessages([]);
    setPendingIntentHint(null);
    setActiveRoute(null);
    setNotice('');
    setError('');
    selectAgent('coordinator', 'reception', 'chat');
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
          text: `O acervo de **${discipline}** tem **${info.ragChunkCount}** trecho(s) indexado(s). Caderno ativo: **${isOwn ? 'próprio da disciplina' : 'base oficial Cortéx'}** (${info.notebookLmUrl}).\n\nFaça uma pergunta e eu trago o contexto verificado para o Professor.`,
        }]);
        promptRef.current?.focus();
      } catch (err) {
        handleError(err);
      }
      return;
    }
    routeTo('personas', 'personas', 'inspector');
  }

  return <section className="cortex-office" aria-labelledby="cortex-office-title">
    <header className="office-topbar">
      <div className="office-topbar__title">
        <p className="eyebrow">Escritório Virtual Cortéx</p>
        <h2 id="cortex-office-title">{className} · Escritório IA</h2>
      </div>

      <div className="office-topbar__controls">
        <label className="office-topbar__subject" htmlFor="office-chat-subject">
          <span>Disciplina</span>
          <select
            id="office-chat-subject"
            value={selectedSubjectId}
            onChange={event => {
              setSelectedSubjectId(event.target.value);
              setChatMessages([]);
              setPendingIntentHint(null);
            }}
            disabled={subjectsLoading || !subjects.length || chatPending}
          >
            <option value="">{subjectsLoading ? 'Carregando…' : 'Selecione'}</option>
            {subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </label>

        <button
          type="button"
          className="office-focus-pill"
          onClick={resetGuidedReception}
          disabled={chatPending}
        >
          Nova Sessão · Recepção
        </button>

        <span className={`office-status office-status--${streamStatus}`} role="status">
          <span aria-hidden="true" />
          SSE {streamStatus === 'connected' ? 'conectado' : streamStatus === 'connecting' ? 'conectando' : streamStatus === 'reconnecting' ? 'reconectando' : 'indisponível'}
        </span>

        <span className={`office-model-pill office-model-pill--${latestAssistantSource ? aiSourceTone(latestAssistantSource) : 'cloud'}`}>
          {latestAssistantSource ? aiSourceLabel(latestAssistantSource) : 'Modelo: gemini-flash-latest'}
        </span>

        <span className={`office-verdict ${verdict === 'APPROVED' ? 'office-verdict--approved' : verdict === 'BLOCKED' || verdict === 'CONTINGÊNCIA SEM IA' ? 'office-verdict--blocked' : verdict === 'REVISION_REQUIRED' ? 'office-verdict--revision' : ''}`}>
          {verdict || 'SEM VEREDITO'}
        </span>
      </div>
    </header>

    <NotebookLmSpace
      variant="compact"
      subjectName={currentSubject?.name}
      notebookUrl={currentSubject?.notebookLmUrl || OFFICIAL_NOTEBOOKLM_URL}
      customNotebookUrl={currentSubject?.customNotebookLmUrl}
    />

    {error && <p className="office-error" role="alert">{error}</p>}
    {notice && <p className="office-notice" role="status">{notice}</p>}
    {assetError && <p className="office-note" role="status">Usando avatares SVG de fallback. {assetError}</p>}
    {!subjectsLoading && !subjects.length && <p className="office-note" role="status">Cadastre uma disciplina nesta turma no Painel docente para iniciar uma conversa com o agente.</p>}

    <div className={`office-stage-layout office-shell-grid${!showRoster ? ' office-shell-grid--no-roster' : ''}${!showHud ? ' office-stage-layout--expanded office-shell-grid--no-hud' : ''}`}>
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
              const latestEvent = [...events].reverse().find(ev => ev.room === agent.id || ev.room === room.id);
              const isLive = activeRoom === agent.id || activeRoom === room.id
                || (chatPending && ['coordinator', 'security', 'customer', 'professor', 'supervisor'].includes(agent.id))
                || (Boolean(runningSeed) && agent.id === 'personas');
              const isAlert = latestEvent?.status === 'BLOCKED' || latestEvent?.status === 'FAILED' || latestEvent?.status === 'REVISION_REQUIRED';
              const isSelected = selectedAgentId === agent.id;
              const latency = effectiveAgentLatencies[agent.id];
              const pixelSrc = assets?.agents[agent.id]?.pixel || `/office/agents/${agent.id}-pixel.png`;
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
                        {typeof latency === 'number' ? ` · ${(latency / 1000).toFixed(1)}s` : ''}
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
          events={events}
          selectedAgentId={selectedAgentId}
          busyMode={chatPending ? 'chat' : runningSeed ? 'seed' : 'idle'}
          activeRoute={activeRoute}
          agentLatencies={effectiveAgentLatencies}
          lastLatencyMs={lastLatencyMs}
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
                      {ev.status}
                    </span>
                    <span className="office-activity-drawer__details">{ev.details}</span>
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

        <div className="office-hud__tabs" role="tablist" aria-label="Modos do HUD">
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
        </div>

        {hudTab === 'chat' ? (
          <section className="office-hud__panel office-chat" aria-labelledby="office-chat-title">
            <h3 id="office-chat-title" className="office-hud__sr-heading">Conversar com o Escritório</h3>
            <div className="office-chat__messages" aria-live="polite">
              {chatMessages.length
                ? chatMessages.map((message, index) => <article className={`office-chat__message office-chat__message--${message.role}`} key={`${message.role}-${index}`}>
                  <div className="office-chat__message-head">
                    <div>
                      <strong>{message.role === 'user' ? 'Você' : (message.agentLabel || 'Escritório Cortéx')}</strong>
                      {message.agentNote && <span className="office-chat__agent-note">{message.agentNote}</span>}
                    </div>
                    {message.role === 'assistant' && (
                      message.local
                        ? <span className="office-source-badge office-source-badge--local-route">Sem IA · Roteamento da Recepção</span>
                        : <span className={`office-source-badge office-source-badge--${aiSourceTone(message.source)}`}>
                          {aiSourceLabel(message.source)}
                        </span>
                    )}
                  </div>
                  <FormattedChatText text={message.text} />
                </article>)
                : <section className="office-reception" aria-label="Recepção Guiada do Coordinator">
                  <div className="office-reception__head">
                    <img src="/office/agents/coordinator-pixel.png" alt="Coordinator" width={40} height={40} />
                    <div>
                      <strong>Coordinator · 01 Recepção</strong>
                      <p>Olá! Sou o Coordinator da Recepção. Como podemos te ajudar hoje em <strong>{currentSubject?.name || 'sua disciplina'}</strong>?</p>
                    </div>
                  </div>
                  <div className="office-reception__intents">
                    <button type="button" className="office-reception__intent" disabled={chatPending || !selectedSubjectId} onClick={() => void handleReceptionShortcut('study')}>
                      Tirar dúvida de estudo (Professor · Sala 04)
                    </button>
                    <button type="button" className="office-reception__intent" disabled={chatPending || !selectedSubjectId} onClick={() => void handleReceptionShortcut('lesson_plan')}>
                      Preparar plano de aula (Professor + Acervo)
                    </button>
                    <button type="button" className="office-reception__intent" disabled={chatPending || !selectedSubjectId} onClick={() => void handleReceptionShortcut('notebooklm')}>
                      Explorar caderno NotebookLM &amp; Acervo (Customer · Sala 03)
                    </button>
                    <button type="button" className="office-reception__intent" disabled={chatPending || !selectedSubjectId} onClick={() => void handleReceptionShortcut('personas')}>
                      Simular aluno / testar guardrails (Personas · Sala 05)
                    </button>
                  </div>
                </section>}
              {chatPending && <p className="office-chat__pending" role="status">O fluxo real dos agentes está em andamento…</p>}
            </div>

            <form className="office-chat__form" onSubmit={event => void sendOfficeMessage(event)}>
              <label htmlFor="office-chat-prompt">Sua mensagem</label>
              <textarea
                ref={promptRef}
                id="office-chat-prompt"
                value={chatPrompt}
                onChange={event => setChatPrompt(event.target.value)}
                maxLength={4000}
                rows={3}
                required
                placeholder="Converse com os agentes sobre esta disciplina…"
              />
              <button className="office-run-button" type="submit" disabled={!selectedSubjectId || !chatPrompt.trim() || chatPending || Boolean(runningSeed)}>
                {chatPending ? 'Aguardando resposta…' : 'Enviar ao Escritório'}
              </button>
            </form>
          </section>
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
                ? <ul>{events.slice(-6).reverse().map((event, index) => <li key={`${event.runId}-${event.timestamp}-${index}`}><strong>{event.room}</strong><span>{event.status} · {event.details}</span></li>)}</ul>
                : <p>Nenhuma transição recebida para esta sessão.</p>}
            </div>

            <div className="office-seeds" aria-labelledby="office-seeds-title">
              <div className="office-seeds__heading">
                <h4 id="office-seeds-title">Seeds determinísticas</h4>
                <span>{loading ? 'Carregando…' : `${runs.length} exec.`}</span>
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
                  <p><strong>Referência:</strong> {latestResult.dialogue.reference || 'Bloqueio esperado antes de uma resposta do modelo.'}</p>
                </div>
              )}

              {latestResult && (
                <div className="office-evaluation">
                  <h4>Justificativas · {latestResult.status}</h4>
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
