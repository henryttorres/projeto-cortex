import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from './api';
import { BubbleMessage, resolveKnowledgeBubbles } from './office-knowledge-bubbles';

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

const SOURCE_MARKER = /\[Fonte id=[^\]]*\]/g;

function renderRich(text: string): ReactNode[] {
  return text.replace(SOURCE_MARKER, '').split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : <span key={index}>{part}</span>);
}

export default function StudentStudyView({ onSessionExpired }: { onSessionExpired: () => void }) {
  const [subjects, setSubjects] = useState<StudySubject[]>([]);
  const [subjectId, setSubjectId] = useState('');
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<StudyMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [chunksCount, setChunksCount] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);

  const fail = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) { onSessionExpired(); return; }
    setError(err instanceof Error ? err.message : 'Conexão indisponível. Tente novamente.');
  }, [onSessionExpired]);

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
  const sourceCount = chunksCount ?? subject?.ragChunkCount ?? 0;

  useEffect(() => {
    requestRef.current++;
    setMessages([]); setError(''); setNotice(''); setChunksCount(null); setSending(false);
  }, [subjectId]);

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
    setMessages(previous => [...previous, { role: 'user', text: message }]);
    try {
      const reply = await api<StudyReply>('/ai/student/study', { method: 'POST', body: JSON.stringify({ subjectId: subject.id, message }) });
      if (current !== requestRef.current) return;
      setChunksCount(reply.chunksCount);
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
      </div>
    </header>

    <div className="student-study__chat" role="log" aria-live="polite" aria-label="Conversa de estudo">
      {messages.length === 0 && <p className="student-study__empty">Pergunte sobre {subject?.name}. O tutor guia você passo a passo com base no material da turma.</p>}
      {messages.map((message, index) => <article key={index} className={`student-study__msg student-study__msg--${message.role}`}>
        <p>{renderRich(message.text)}</p>
        {message.role === 'assistant' && !!message.citations?.length && <div className="student-study__sources">
          {message.citations.map(citation => <span key={citation.id} className="student-study__pill" title={`${citation.title} · ${citation.sourceName}`}>Fonte verificada #{citation.id.slice(0, 6)}</span>)}
        </div>}
      </article>)}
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
