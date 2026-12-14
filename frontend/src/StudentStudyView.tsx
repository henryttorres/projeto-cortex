import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  api,
  ApiError,
  getStudentReviewTrack,
  requestStudentReviewTrack,
  resolveStudentReviewTrack,
  StudentReviewTrackPayload,
} from './api';
import { BubbleMessage, resolveKnowledgeBubbles } from './office-knowledge-bubbles';
import OfficePixelCanvas from './OfficePixelCanvas';

type StudySubject = { id: string; name: string; classId: string; notebookLmUrl: string; ragChunkCount: number };
type Citation = { id: string; title: string; sourceName: string; chunkIndex: number };
type StudyReply = {
  answer: string;
  citations: Citation[];
  notebookLmUrl: string;
  chunksCount: number;
  blocked: boolean;
  sourceMode: 'gemini' | 'gemini_lite' | 'ollama_local' | 'deterministic_no_ai';
};
type StudyMessage = BubbleMessage & { citations?: Citation[]; blocked?: boolean };

const SESSION_MESSAGE = 'Sua sessão mudou ou expirou (outra conta pode ter entrado em outra aba). Recarregue a página ou use uma janela anônima para testar perfis simultâneos.';

function stripCitationArtifacts(text: string, stripInlineChips = false): string {
  const preserved: string[] = [];
  const seenChipKeys = new Set<string>();
  const withPlaceholders = text.replace(/\s*Fonte verificada #([0-9a-f]{8})/gi, (match, id: string) => {
    if (stripInlineChips) return '';
    const key = id.toLowerCase();
    if (seenChipKeys.has(key)) return '';
    seenChipKeys.add(key);
    const token = `__CORTEX_CHIP_${preserved.length}__`;
    preserved.push(match.trim());
    return ` ${token}`;
  });
  let cleaned = withPlaceholders
    .replace(/\s*\[(?:Fonte\s+id=)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:[;,][^\]]*)?\]/gi, '')
    .replace(/\s*\[Fonte[^\]]*\]/gi, '')
    .replace(/(?<![\w-])(?:[0-9a-f]{1,12}-){1,4}[0-9a-f]{2,12}\]/gi, '')
    .replace(/\s*\[(?:Fonte\s+id=)?[0-9a-f-]{4,}$/i, '')
    .replace(/https?:\/\/notebook\.google\.com\/notebook\/[0-9a-f-]+[^\s)]*/gi, 'Caderno NotebookLM oficial da disciplina')
    .replace(/\(\s*[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\s*\)/gi, '')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\bTutor\s+local\b/gi, 'Professor')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([.,;:!?])/g, '$1')
    .trim();
  preserved.forEach((chip, index) => {
    cleaned = cleaned.replace(`__CORTEX_CHIP_${index}__`, chip);
  });
  return cleaned;
}

function dedupeCitations(citations?: Citation[]): Citation[] {
  if (!citations?.length) return [];
  const seen = new Set<string>();
  return citations.filter(citation => {
    const key = citation.id.slice(0, 8).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function renderRich(text: string, hasFooterCitations = false): ReactNode[] {
  return stripCitationArtifacts(text, hasFooterCitations).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : <span key={index}>{part}</span>);
}

export default function StudentStudyView() {
  const [subjects, setSubjects] = useState<StudySubject[]>([]);
  const [subjectId, setSubjectId] = useState('');
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<StudyMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showStudyStage, setShowStudyStage] = useState(true);
  const [showReviewTrack, setShowReviewTrack] = useState(false);
  const [reviewTrack, setReviewTrack] = useState<StudentReviewTrackPayload | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);

  const fail = useCallback((err: unknown) => {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) { setError(SESSION_MESSAGE); return; }
    setError(err instanceof Error ? err.message : 'Conexão indisponível. Tente novamente.');
  }, []);

  useEffect(() => {
    let active = true;
    api<StudySubject[]>('/ai/student/subjects').then(items => {
      if (!active) return;
      setSubjects(items);
      setSubjectId(items[0]?.id || '');
    }).catch(err => { if (active) fail(err); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [fail]);

  const subject = subjects.find(item => item.id === subjectId);
  const sourceCount = subject?.ragChunkCount ?? 0;
  const lastAssistantMessage = [...messages].reverse().find(item => item.role === 'assistant');
  const studentStatus = sending
    ? sourceCount > 0
      ? `Consultando o acervo de ${subject?.name || 'sua disciplina'}...`
      : 'Preparando uma pista socrática...'
    : error
      ? 'Não foi possível concluir agora. Tente novamente.'
      : lastAssistantMessage
        ? 'Pronto para o próximo passo!'
        : 'Aguardando sua dúvida';

  const loadReviewTrack = useCallback(async (targetSubjectId: string) => {
    if (!targetSubjectId) {
      setReviewTrack(null);
      return;
    }
    setReviewLoading(true);
    try {
      const data = await getStudentReviewTrack(targetSubjectId);
      setReviewTrack(data);
    } catch {
      setReviewTrack(null);
    } finally {
      setReviewLoading(false);
    }
  }, []);

  useEffect(() => {
    requestRef.current++;
    setMessages([]); setError(''); setNotice(''); setSending(false);
    setReviewFeedback('');
    void loadReviewTrack(subjectId);
  }, [subjectId, loadReviewTrack]);

  async function generateReviewTrack(targetTopic?: string) {
    if (!subject || reviewBusy) return;
    setReviewBusy(true);
    setReviewFeedback('');
    setError('');
    try {
      const saved = await requestStudentReviewTrack(subject.id, targetTopic);
      await loadReviewTrack(subject.id);
      setShowReviewTrack(true);
      const moved = saved.transitionedGapsCount > 0
        ? ` ${saved.transitionedGapsCount} ponto(s) de estudo entraram em revisão.`
        : '';
      setReviewFeedback(`Trilha de revisão preparada para "${saved.track.targetTopic}".${moved}`);
    } catch (err) {
      fail(err);
    } finally {
      setReviewBusy(false);
    }
  }

  async function checkReviewResolution(targetTopic: string) {
    if (!subject || reviewBusy) return;
    setReviewBusy(true);
    setReviewFeedback('');
    setError('');
    try {
      const result = await resolveStudentReviewTrack(subject.id, targetTopic);
      await loadReviewTrack(subject.id);
      if (result.resolved) {
        setReviewFeedback(`Parabéns! Revisão concluída (${result.progressCount}/${result.requiredProgress} sinais de progresso validados).`);
      } else {
        setReviewFeedback(`Progresso atual neste tema: ${result.progressCount}/${result.requiredProgress} sinais validados. Continue praticando no chat para concluir.`);
      }
    } catch (err) {
      fail(err);
    } finally {
      setReviewBusy(false);
    }
  }

  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'end' }); }, [messages, sending]);

  const bubbles = useMemo(() => resolveKnowledgeBubbles<StudyMessage>({
    subjectName: subject?.name || '',
    chunksCount: sourceCount,
    chatTargetAgent: 'professor',
    targetSelectedAfterTurn: false,
    chatMessages: messages,
    isPedagogicalExplanation: message => Boolean(message && !message.blocked && message.text.trim().length >= 40),
  }).filter(item => item.action.kind === 'prompt'), [messages, sourceCount, subject?.name]);

  async function send(text: string) {
    const message = text.trim();
    if (!subject || message.length < 3 || sending) return;
    const current = ++requestRef.current;
    setError(''); setNotice(''); setSending(true); setDraft('');
    const history = messages.filter(item => !item.blocked).slice(-6).map(item => ({ role: item.role, text: stripCitationArtifacts(item.text).slice(0, 1500) }));
    setMessages(previous => [...previous, { role: 'user', text: message }]);
    try {
      const reply = await api<StudyReply>('/ai/student/study', { method: 'POST', body: JSON.stringify({ subjectId: subject.id, message, history }) });
      if (current !== requestRef.current) return;
      setMessages(previous => [...previous, {
        role: 'assistant',
        text: reply.answer,
        agentLabel: 'Professor',
        citations: reply.citations,
        blocked: reply.blocked,
        source: { sourceMode: reply.sourceMode, modelUsed: reply.blocked ? 'guardrail' : 'student-tutor', isAiGenerated: reply.sourceMode !== 'deterministic_no_ai' },
      }]);
    } catch (err) {
      if (current === requestRef.current) fail(err);
    } finally {
      if (current === requestRef.current) setSending(false);
    }
  }

  async function askTeacher() {
    const lastQuestion = [...messages].reverse().find(item => item.role === 'user')?.text || draft.trim();
    if (!subject || lastQuestion.length < 5) { setNotice('Escreva sua dúvida antes de enviá-la ao professor.'); return; }
    setError(''); setNotice('');
    try {
      await api(`/classes/${subject.classId}/questions`, { method: 'POST', body: JSON.stringify({ question: lastQuestion, subjectId: subject.id }) });
      setNotice(`Dúvida enviada ao professor de ${subject.name}.`);
    } catch (err) { fail(err); }
  }

  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); void send(draft); }

  if (loading) return <p role="status">Carregando suas disciplinas…</p>;
  if (!subjects.length) return <section className="student-study"><p role="status">{error || 'Nenhuma disciplina disponível para sua turma ainda.'}</p></section>;

  return <section className="student-study" aria-labelledby="student-study-title">
    <header className="student-study__top">
      <h2 id="student-study-title">Estudar com IA</h2>
      <div className="student-study__controls">
        <label htmlFor="student-subject">Disciplina</label>
        <select id="student-subject" value={subjectId} onChange={event => setSubjectId(event.target.value)}>
          {subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <span className="student-study__pill" title="Fontes indexadas da matéria">{sourceCount} {sourceCount === 1 ? 'fonte' : 'fontes'}</span>
        {subject?.notebookLmUrl && <a className="student-study__link" href={subject.notebookLmUrl} target="_blank" rel="noopener noreferrer">Caderno NotebookLM ↗</a>}
        <button
          type="button"
          className="student-study__stage-toggle"
          aria-expanded={showReviewTrack}
          aria-controls="student-review-track-panel"
          onClick={() => setShowReviewTrack(value => !value)}
        >
          {showReviewTrack
            ? 'Ocultar trilha'
            : `Trilha de revisão${reviewTrack?.consolidatedTopics.length ? ` (${reviewTrack.consolidatedTopics.length})` : ''}`}
        </button>
        <button type="button" className="student-study__stage-toggle" aria-expanded={showStudyStage} aria-controls="student-office-stage" onClick={() => setShowStudyStage(value => !value)}>
          {showStudyStage ? 'Ocultar ambiente' : 'Mostrar ambiente'}
        </button>
      </div>
    </header>

    {showReviewTrack && (
      <section id="student-review-track-panel" className="student-review-track" aria-labelledby="student-review-track-title">
        <div className="student-review-track__head">
          <div>
            <p className="eyebrow">Roteiro personalizado · ancorado no acervo</p>
            <h3 id="student-review-track-title">Trilha de revisão · {subject?.name}</h3>
          </div>
          <div className="student-review-track__actions">
            <button
              type="button"
              className="student-study__stage-toggle"
              disabled={reviewBusy || reviewLoading}
              onClick={() => void generateReviewTrack(reviewTrack?.primaryTopic)}
            >
              {reviewBusy ? 'Atualizando…' : reviewTrack?.activeTrack ? 'Atualizar trilha' : 'Gerar trilha guiada'}
            </button>
            <button
              type="button"
              className="student-study__ghost"
              disabled={sending}
              onClick={() => {
                setShowReviewTrack(false);
                void send('Quero minha trilha de revisão personalizada para fortalecer meus pontos principais nesta disciplina.');
              }}
            >
              Praticar com Tutor IA
            </button>
          </div>
        </div>

        {reviewFeedback && <p className="student-study__note" role="status">{reviewFeedback}</p>}

        {reviewLoading ? (
          <p className="student-study__empty" role="status">Carregando seus pontos de revisão…</p>
        ) : (
          <>
            {reviewTrack && reviewTrack.consolidatedTopics.length > 0 ? (
              <div className="student-review-track__topics" aria-label="Temas em revisão">
                {reviewTrack.consolidatedTopics.map(topic => (
                  <div key={topic.topic} className="student-review-track__topic">
                    <div className="student-review-track__topic-head">
                      <strong>{topic.topic}</strong>
                      <span className="student-study__pill">Progresso {topic.progressCount}/2</span>
                    </div>
                    {topic.studentFriendlyNotes?.[0] && <p>{topic.studentFriendlyNotes[0]}</p>}
                  </div>
                ))}
              </div>
            ) : (
              <p className="student-study__empty">Nenhum ponto pendente de revisão nesta disciplina no momento. Continue praticando no chat!</p>
            )}

            {reviewTrack?.activeTrack && (
              <div className="student-review-track__active">
                <div className="student-review-track__active-head">
                  <div>
                    <strong>Foco atual: {reviewTrack.activeTrack.targetTopic}</strong>
                    <span className="student-study__pill">
                      {reviewTrack.activeTrack.status === 'concluida'
                        ? 'Concluída'
                        : reviewTrack.activeTrack.stateJson?.trackStatus === 'READY'
                          ? 'Auditada pelo Tutor'
                          : 'Roteiro determinístico'}
                    </span>
                  </div>
                  {reviewTrack.activeTrack.status === 'ativa' && (
                    <button
                      type="button"
                      className="student-study__ghost"
                      disabled={reviewBusy}
                      onClick={() => void checkReviewResolution(reviewTrack.activeTrack!.targetTopic)}
                    >
                      Verificar conclusão
                    </button>
                  )}
                </div>

                {reviewTrack.activeTrack.stateJson?.summary && (
                  <p className="student-review-track__summary">{reviewTrack.activeTrack.stateJson.summary}</p>
                )}

                {Array.isArray(reviewTrack.activeTrack.stateJson?.steps) && reviewTrack.activeTrack.stateJson.steps.length > 0 && (
                  <ol className="student-review-track__steps">
                    {reviewTrack.activeTrack.stateJson.steps.map(step => {
                      const uniqueChunks = Array.from(new Set((step.chunkIds || []).map(id => id.slice(0, 8).toLowerCase())));
                      return (
                        <li key={step.step} className="student-review-track__step">
                          <strong>Passo {step.step}: {step.title}</strong>
                          <p>{step.instruction}</p>
                          {uniqueChunks.length > 0 && (
                            <div className="student-study__sources">
                              {uniqueChunks.map(shortId => (
                                <span key={shortId} className="student-study__pill">Fonte verificada #{shortId}</span>
                              ))}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            )}
          </>
        )}
      </section>
    )}

    {showStudyStage && <div id="student-office-stage" className="student-study__stage">
      <OfficePixelCanvas mode="student" studentStatus={studentStatus} subjectName={subject?.name || ''} />
    </div>}

    <div className="student-study__chat" role="log" aria-live="polite" aria-label="Conversa de estudo">
      {messages.length === 0 && <p className="student-study__empty">Pergunte sobre {subject?.name}. O tutor guia você passo a passo com base no material da turma.</p>}
      {messages.map((message, index) => {
        const uniqueCitations = message.role === 'assistant' ? dedupeCitations(message.citations) : [];
        return <article key={index} className={`student-study__msg student-study__msg--${message.role}`}>
          <p>{renderRich(message.text, uniqueCitations.length > 0)}</p>
          {uniqueCitations.length > 0 && <div className="student-study__sources">
            {uniqueCitations.map(citation => <span key={citation.id} className="student-study__pill" title={`${citation.title} · ${citation.sourceName}`}>Fonte verificada #{citation.id.slice(0, 8)}</span>)}
          </div>}
        </article>;
      })}
      {sending && <p className="student-study__status" role="status">O professor está preparando a orientação…</p>}
      <div ref={endRef} />
    </div>

    {bubbles.length > 0 && !sending && <div className="student-study__bubbles" aria-label="Próximos passos">
      {bubbles.map(item => item.action.kind === 'prompt' && <button key={item.id} type="button" className="student-study__bubble" onClick={() => void send((item.action as { prompt: string }).prompt)}>{item.label}</button>)}
    </div>}

    {error && <p className="student-study__note" role="alert">{error}</p>}
    {notice && <p className="student-study__note" role="status">{notice}</p>}

    <form className="student-study__form" onSubmit={submit}>
      <label htmlFor="student-question" className="sr-only">Sua pergunta</label>
      <textarea id="student-question" value={draft} maxLength={2000} rows={2} placeholder="Escreva sua pergunta…" onChange={event => setDraft(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(draft); } }} />
      <div className="student-study__actions">
        <button type="button" className="student-study__ghost" onClick={() => void askTeacher()}>Enviar dúvida ao professor</button>
        <button type="submit" className="button button--primary" disabled={sending || draft.trim().length < 3}>Perguntar</button>
      </div>
    </form>
  </section>;
}
