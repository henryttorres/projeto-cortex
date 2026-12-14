import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, api } from './api';
import FormattedChatText from './FormattedChatText';
import NotebookLmSpace, { NotebookLmSpaceData, OFFICIAL_NOTEBOOKLM_URL } from './NotebookLmSpace';

type Subject = { id: string; name: string; notebookLmUrl?: string | null; customNotebookLmUrl?: string | null };
type GapKind = 'duvida_recorrente' | 'tentativa_cola' | 'erro_conceitual';
type LearningGap = { id: string; subjectId: string | null; kind: GapKind; description: string; createdAt: string };
type Diagnosis = {
  summary: string;
  recommendations: string;
  indicators?: Partial<Record<GapKind, number>> | null;
  createdAt: string;
  generatedBy?: { name: string } | null;
} | null;

function isDiagnosis(value: unknown): value is NonNullable<Diagnosis> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const diagnosis = value as Record<string, unknown>;
  return typeof diagnosis.summary === 'string'
    && typeof diagnosis.recommendations === 'string'
    && typeof diagnosis.createdAt === 'string'
    && Number.isFinite(Date.parse(diagnosis.createdAt));
}
type Citation = { id: string; title: string; sourceName: string; chunkIndex: number };
type AiSourceMode = 'gemini' | 'gemini_lite' | 'ollama_local' | 'deterministic_no_ai';
type AiSourceMetadata = { sourceMode: AiSourceMode; modelUsed: string; isAiGenerated: boolean };
type AssistantResponse = { answer: string; citations: Citation[] } & AiSourceMetadata;
type RagDocumentStatus = 'RECEIVED' | 'EXTRACTING' | 'OCR_PENDING' | 'CHUNKING' | 'COMPLETED' | 'FAILED';
type UploadIngestResult = {
  documentId?: string;
  contentHash?: string;
  status?: RagDocumentStatus;
  deduplicated?: boolean;
  title?: string;
  sourceName?: string;
  summary?: string;
  suggestedQuestion?: string;
  totalChunks: number;
  ingestMode: 'deterministic' | 'multimodal_ai' | 'local_condensed';
  sourceMode: AiSourceMode;
  modelUsed: string;
  isAiGenerated: boolean;
  pageCount: number;
  densityCharsPerPage: number;
  truncatedToCap: boolean;
};
type AiToolTab = 'rag' | 'gaps';

function aiSourceLabel(source?: AiSourceMetadata): string {
  if (!source || !source.isAiGenerated || source.sourceMode === 'deterministic_no_ai') {
    return 'Sem IA · Consulta determinística do acervo (modelos indisponíveis)';
  }
  if (source.sourceMode === 'gemini' || source.sourceMode === 'gemini_lite') {
    return `IA Cloud · ${source.modelUsed}`;
  }
  return `IA Local · ${source.modelUsed.replace(/^ollama_chat\//, '')} (contingência)`;
}

function aiSourceTone(source?: AiSourceMetadata): 'cloud' | 'local' | 'no-ai' {
  if (!source || !source.isAiGenerated || source.sourceMode === 'deterministic_no_ai') return 'no-ai';
  if (source.sourceMode === 'ollama_local') return 'local';
  return 'cloud';
}

const gapLabels: Record<GapKind, string> = {
  duvida_recorrente: 'Dúvida recorrente',
  tentativa_cola: 'Tentativa de cola',
  erro_conceitual: 'Erro conceitual',
};

export default function AiPanel({
  classId,
  className,
  subjects: sharedSubjects,
  selectedSubjectId: sharedSubjectId,
  onSelectSubject,
  notebookSpace,
  onRefreshNotebookSpace,
  onOpenOfficeWithPrompt,
  onSessionExpired,
}: {
  classId: string;
  className: string;
  subjects?: Subject[];
  selectedSubjectId?: string;
  onSelectSubject?: (id: string) => void;
  notebookSpace?: NotebookLmSpaceData | null;
  onRefreshNotebookSpace?: () => Promise<void> | void;
  onOpenOfficeWithPrompt?: (subjectId: string, prompt: string) => void;
  onSessionExpired: () => void;
}) {
  const [internalSubjects, setInternalSubjects] = useState<Subject[]>([]);
  const [internalSubjectId, setInternalSubjectId] = useState('');
  const subjects = sharedSubjects ?? internalSubjects;
  const subjectId = sharedSubjectId ?? internalSubjectId;
  const setSubjectId = useCallback((nextId: string) => {
    if (onSelectSubject) onSelectSubject(nextId);
    else setInternalSubjectId(nextId);
  }, [onSelectSubject]);
  const [activeTab, setActiveTab] = useState<AiToolTab>('rag');
  const [gaps, setGaps] = useState<LearningGap[]>([]);
  const [diagnosis, setDiagnosis] = useState<Diagnosis>(null);
  const [question, setQuestion] = useState('');
  const [response, setResponse] = useState<AssistantResponse | null>(null);
  const [title, setTitle] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [content, setContent] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [transcribeWithAi, setTranscribeWithAi] = useState(false);
  const [uploadSummary, setUploadSummary] = useState<UploadIngestResult | null>(null);
  const [gapKind, setGapKind] = useState<GapKind>('duvida_recorrente');
  const [gapDescription, setGapDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      onSessionExpired();
      return;
    }
    setError(err instanceof Error ? err.message : 'Não foi possível concluir a operação de IA.');
  }, [onSessionExpired]);

  useEffect(() => {
    if (sharedSubjects) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    api<Subject[]>(`/classes/${classId}/subjects`).then(items => {
      if (!active) return;
      setInternalSubjects(items);
      setInternalSubjectId(previous => items.some(item => item.id === previous) ? previous : items[0]?.id || '');
    }).catch(err => {
      if (active) handleError(err);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [classId, refresh, handleError, sharedSubjects]);

  useEffect(() => {
    if (!subjectId) {
      setGaps([]);
      setDiagnosis(null);
      return;
    }
    let active = true;
    setLoading(true);
    const query = `?subjectId=${encodeURIComponent(subjectId)}`;
    Promise.all([
      api<LearningGap[]>(`/classes/${classId}/learning-gaps${query}`),
      api<unknown>(`/classes/${classId}/diagnosis${query}`),
    ]).then(([nextGaps, nextDiagnosis]) => {
      if (!active) return;
      setGaps(nextGaps);
      setDiagnosis(isDiagnosis(nextDiagnosis) ? nextDiagnosis : null);
    }).catch(err => {
      if (active) handleError(err);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [classId, subjectId, refresh, handleError]);

  async function submitIngestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subjectId) return;
    if (!selectedFile && content.trim().length < 20) {
      setError('Selecione um arquivo válido ou cole pelo menos 20 caracteres de texto.');
      return;
    }
    if (!selectedFile && content.length > 250000) {
      setError('O texto deve ter no máximo 250.000 caracteres.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    setUploadSummary(null);
    try {
      if (selectedFile) {
        const formData = new FormData();
        formData.append('subjectId', subjectId);
        if (title.trim()) formData.append('title', title.trim());
        if (sourceName.trim()) formData.append('sourceName', sourceName.trim());
        formData.append('transcribeWithAi', transcribeWithAi ? 'true' : 'false');
        formData.append('file', selectedFile);
        const result = await api<UploadIngestResult>(`/classes/${classId}/rag-chunks/upload`, {
          method: 'POST',
          body: formData,
        });
        setUploadSummary(result);
        setNotice(
          result.deduplicated
            ? `Arquivo já indexado (idempotente SHA-256): ${result.totalChunks} trecho(s) reutilizados sem duplicação.`
            : `${result.totalChunks} trecho(s) indexados a partir de ${selectedFile.name}.`,
        );
        await onRefreshNotebookSpace?.();
      } else {
        const chunks = await api<Array<{ id: string }>>(`/classes/${classId}/rag-chunks`, {
          method: 'POST',
          body: JSON.stringify({ subjectId, title, sourceName, content }),
        });
        setUploadSummary({
          title,
          sourceName,
          summary: content.slice(0, 220).trim(),
          suggestedQuestion: `Explique os pontos principais de "${title}" com base no acervo.`,
          totalChunks: chunks.length,
          ingestMode: 'deterministic',
          sourceMode: 'deterministic_no_ai',
          modelUsed: 'deterministic',
          isAiGenerated: false,
          pageCount: 1,
          densityCharsPerPage: content.length,
          truncatedToCap: false,
        });
        setNotice(`${chunks.length} trecho(s) adicionados ao acervo da disciplina.`);
        await onRefreshNotebookSpace?.();
      }
      setTitle('');
      setSourceName('');
      setContent('');
      setSelectedFile(null);
      const file = document.getElementById('rag-file') as HTMLInputElement | null;
      if (file) file.value = '';
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  }

  async function loadTextFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('O arquivo selecionado excede o limite máximo de 20 MB.');
      event.target.value = '';
      setSelectedFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    if (!/\.(pdf|docx|txt|md|png|jpe?g|webp)$/.test(lower)) {
      setError('Formato não suportado. Envie .pdf, .docx, .txt, .md, .png, .jpg ou .webp.');
      event.target.value = '';
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
    setSourceName(file.name);
    setTitle(previous => previous || file.name.replace(/\.[^.]+$/, '').slice(0, 160));
    setError('');
    if (/\.(txt|md)$/.test(lower) && file.size <= 250000) {
      try {
        setContent((await file.text()).slice(0, 250000));
      } catch {
        setContent('');
      }
    } else {
      setContent('');
    }
  }

  async function submitGap(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subjectId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api(`/classes/${classId}/learning-gaps`, {
        method: 'POST',
        body: JSON.stringify({ subjectId, kind: gapKind, description: gapDescription }),
      });
      setGapDescription('');
      setNotice('Lacuna registrada para apoiar o acompanhamento pedagógico.');
      setRefresh(value => value + 1);
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  }

  async function generateDiagnosis() {
    if (!subjectId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api(`/classes/${classId}/diagnosis`, {
        method: 'POST',
        body: JSON.stringify({ subjectId }),
      });
      setNotice('Diagnóstico atualizado a partir das lacunas registradas.');
      setRefresh(value => value + 1);
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  }

  async function askAssistant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subjectId) return;
    setSaving(true);
    setError('');
    setNotice('');
    setResponse(null);
    try {
      const result = await api<AssistantResponse>('/ai/assist', {
        method: 'POST',
        body: JSON.stringify({ classId, subjectId, message: question }),
      });
      setResponse(result);
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  }

  const activeSubject = subjects.find(item => item.id === subjectId);

  return <section className="ai-panel" aria-labelledby="ai-panel-title">
    <header className="ai-panel__header">
      <div><p className="eyebrow">Apoio pedagógico auditável</p><h2 id="ai-panel-title">{className}{activeSubject ? ` · ${activeSubject.name}` : ''} · Acervo e IA</h2></div>
      {!sharedSubjects && (
        <div className="field"><label htmlFor="ai-subject">Disciplina</label>
          <select id="ai-subject" value={subjectId} onChange={event => { setSubjectId(event.target.value); setResponse(null); }}>
            <option value="">Selecione uma disciplina</option>
            {subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </div>
      )}
    </header>
    {error && <p className="field__error" role="alert">{error}</p>}
    {notice && <p className="confirmation" role="status">{notice}</p>}
    {!loading && !subjects.length && <p role="status">Cadastre uma disciplina no Painel docente antes de usar o acervo e a IA.</p>}
    {subjectId && <NotebookLmSpace
      subjectName={activeSubject?.name}
      notebookUrl={activeSubject?.notebookLmUrl || OFFICIAL_NOTEBOOKLM_URL}
      customNotebookUrl={activeSubject?.customNotebookLmUrl}
      spaceInfo={notebookSpace}
    />}
    {subjectId && <div className="ai-panel__grid">
      <section className="ai-card" aria-labelledby="assistant-title">
        <h3 id="assistant-title">Assistente docente</h3>
        <p className="ai-panel__note">As respostas usam o contexto da turma, lacunas registradas e trechos do acervo com citações auditáveis.</p>
        <form className="ai-form" onSubmit={event => void askAssistant(event)}>
          <div className="field"><label htmlFor="ai-question">Como posso ajudar?</label><textarea id="ai-question" required minLength={3} maxLength={4000} rows={4} value={question} onChange={event => setQuestion(event.target.value)} /></div>
          <button className="button button--primary" disabled={saving || loading}>{saving ? 'Consultando…' : 'Consultar assistente'}</button>
        </form>
        {response && <article className="ai-answer">
          <div className="ai-answer__head">
            <h4>Resposta sugerida para revisão docente</h4>
            <span className={`office-source-badge office-source-badge--${aiSourceTone(response)}`}>
              {aiSourceLabel(response)}
            </span>
          </div>
          <FormattedChatText text={response.answer} />
          {response.citations.length > 0
            ? <div><h4>Trechos consultados</h4><ul>{Array.from(new Map(response.citations.map(citation => [citation.id, citation])).values()).map(citation => <li key={citation.id}>
              <span>{citation.title} · {citation.sourceName} · trecho {citation.chunkIndex + 1}</span> <code>{citation.id}</code>
            </li>)}</ul></div>
            : <p className="ai-panel__note">Nenhuma citação do acervo foi encontrada; confirme as afirmações em fontes confiáveis antes de usar.</p>}
        </article>}
      </section>

      <section className="ai-card ai-card--workspace">
        <div className="ai-panel__tabs" role="tablist" aria-label="Acervo e lacunas da disciplina">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'rag'}
            className={activeTab === 'rag' ? 'ai-panel__tab ai-panel__tab--active' : 'ai-panel__tab'}
            onClick={() => setActiveTab('rag')}
          >
            Acervo da disciplina
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gaps'}
            className={activeTab === 'gaps' ? 'ai-panel__tab ai-panel__tab--active' : 'ai-panel__tab'}
            onClick={() => setActiveTab('gaps')}
          >
            Lacunas & Diagnóstico ({gaps.length})
          </button>
        </div>

        <div hidden={activeTab !== 'rag'} aria-labelledby="rag-title">
          <h3 id="rag-title">Acervo da disciplina</h3>
          <p className="ai-panel__note">Envie arquivos (.pdf, .docx, .txt, .md ou imagem — máx. 20 MB) ou cole texto. PDFs densos usam extração rápida; slides/imagens acionam o Receptor Data.</p>
          <form className="ai-form" onSubmit={event => void submitIngestion(event)}>
            <div className="field">
              <label htmlFor="rag-file">Arquivo do acervo (.pdf, .docx, .txt, .md ou imagem — máx. 20 MB)</label>
              <input id="rag-file" type="file" accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp" onChange={event => void loadTextFile(event)} />
            </div>
            {selectedFile && (
              <p className="ai-panel__note">
                Arquivo pronto: <strong>{selectedFile.name}</strong> ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
              </p>
            )}
            <label className="ai-checkbox">
              <input
                type="checkbox"
                checked={transcribeWithAi}
                onChange={event => setTranscribeWithAi(event.target.checked)}
              />
              <span>Transcrever imagens, tabelas e diagramas com IA (Receptor Data)</span>
            </label>
            <div className="field"><label htmlFor="rag-title">Título do material</label><input id="rag-title" required={!selectedFile} minLength={2} maxLength={160} value={title} onChange={event => setTitle(event.target.value)} /></div>
            <div className="field"><label htmlFor="rag-source">Nome do arquivo ou origem</label><input id="rag-source" required={!selectedFile} maxLength={255} value={sourceName} onChange={event => setSourceName(event.target.value)} /></div>
            <div className="field"><label htmlFor="rag-content">Conteúdo (ou deixe vazio ao enviar arquivo)</label><textarea id="rag-content" required={!selectedFile} minLength={selectedFile ? undefined : 20} maxLength={250000} rows={5} value={content} onChange={event => setContent(event.target.value)} /></div>
            <button className="button button--primary" disabled={saving || loading}>{saving ? 'Processando acervo…' : 'Adicionar ao acervo'}</button>
          </form>
          {uploadSummary && (
            <div className="ai-ingest-status" role="status">
              <div className="ai-ingest-status__head">
                <span className={`office-source-badge office-source-badge--${aiSourceTone(uploadSummary)}`}>
                  {uploadSummary.deduplicated
                    ? 'Idempotente · SHA-256 (sem duplicação)'
                    : uploadSummary.ingestMode === 'multimodal_ai'
                      ? `Transcrição multimodal · Receptor Data (${uploadSummary.modelUsed})`
                      : uploadSummary.ingestMode === 'local_condensed'
                        ? `Condensação local · Receptor Data (${uploadSummary.modelUsed})`
                        : 'Extração rápida · 0 tokens'}
                </span>
                <span>{uploadSummary.totalChunks} trecho(s) indexados · {uploadSummary.pageCount} pág(s)</span>
              </div>
              {(uploadSummary.status || uploadSummary.contentHash || uploadSummary.densityCharsPerPage > 0) && (
                <div className="ai-ingest-status__meta">
                  {uploadSummary.status && <span className="student-study__pill">Estado: {uploadSummary.status}</span>}
                  {uploadSummary.contentHash && <span className="student-study__pill">SHA-256 #{uploadSummary.contentHash.slice(0, 8)}</span>}
                  {uploadSummary.densityCharsPerPage > 0 && <span className="student-study__pill">{uploadSummary.densityCharsPerPage} chars/pág</span>}
                </div>
              )}
              {uploadSummary.summary && <p className="ai-ingest-status__summary">{uploadSummary.summary}</p>}
              {uploadSummary.suggestedQuestion && (
                <div className="ai-ingest-status__actions">
                  <button
                    type="button"
                    className="button button--secondary"
                    onClick={() => {
                      const prompt = uploadSummary.suggestedQuestion || '';
                      if (onOpenOfficeWithPrompt && subjectId) {
                        onOpenOfficeWithPrompt(subjectId, prompt);
                      } else {
                        setQuestion(prompt);
                      }
                    }}
                  >
                    {onOpenOfficeWithPrompt ? 'Testar no Escritório IA →' : 'Usar pergunta sugerida →'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div hidden={activeTab !== 'gaps'} aria-labelledby="gaps-title">
          <div className="ai-card__heading"><h3 id="gaps-title">Lacunas de aprendizagem</h3><button className="button button--secondary" type="button" onClick={() => void generateDiagnosis()} disabled={saving || loading}>Gerar diagnóstico da turma</button></div>
          <p className="ai-panel__note">Não inclua nomes ou dados pessoais no relato. Os registros são sinais para revisão do professor, não uma avaliação definitiva.</p>
          <form className="ai-form ai-form--inline" onSubmit={event => void submitGap(event)}>
            <div className="field"><label htmlFor="gap-kind">Tipo de lacuna</label><select id="gap-kind" value={gapKind} onChange={event => setGapKind(event.target.value as GapKind)}>{Object.entries(gapLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
            <div className="field"><label htmlFor="gap-description">Descrição pedagógica</label><textarea id="gap-description" required minLength={5} maxLength={3000} value={gapDescription} onChange={event => setGapDescription(event.target.value)} /></div>
            <button className="button button--primary" disabled={saving || loading}>Registrar lacuna</button>
          </form>
          {diagnosis && <article className="ai-diagnosis">
            <p className="eyebrow">Sem IA · Diagnóstico determinístico das lacunas</p>
            <p className="eyebrow">Diagnóstico · {new Date(diagnosis.createdAt).toLocaleString('pt-BR')}{diagnosis.generatedBy?.name ? ` · ${diagnosis.generatedBy.name}` : ''}</p>
            <p>{diagnosis.summary}</p><p><strong>Recomendações:</strong> {diagnosis.recommendations}</p>
            {diagnosis.indicators && <ul>{Object.entries(diagnosis.indicators).map(([kind, count]) => <li key={kind}>{gapLabels[kind as GapKind]}: {count}</li>)}</ul>}
          </article>}
          {loading ? <p role="status">Carregando lacunas…</p> : gaps.length
            ? <div className="ai-gap-list">{gaps.map(gap => <article key={gap.id}>
              <p className="eyebrow">{gapLabels[gap.kind]} · {new Date(gap.createdAt).toLocaleString('pt-BR')}</p><p>{gap.description}</p>
            </article>)}</div>
            : <p>Nenhuma lacuna registrada para esta disciplina.</p>}
        </div>
      </section>
    </div>}
  </section>;
}
