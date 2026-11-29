export const OFFICIAL_NOTEBOOKLM_URL =
  'https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774';

type Props = {
  subjectName?: string;
  notebookUrl?: string | null;
  variant?: 'card' | 'compact';
};

export default function NotebookLmSpace({
  subjectName,
  notebookUrl,
  variant = 'card',
}: Props) {
  const resolvedUrl = notebookUrl?.trim() || OFFICIAL_NOTEBOOKLM_URL;

  if (variant === 'compact') {
    return <div className="notebooklm-space notebooklm-space--compact">
      <div className="notebooklm-space__status">
        <span className="notebooklm-space__dot" aria-hidden="true" />
        <strong>Caderno Oficial Conectado · Curadoria & Estúdio</strong>
      </div>
      <div className="notebooklm-space__actions">
        <a href={resolvedUrl} target="_blank" rel="noopener noreferrer" className="notebooklm-space__link">
          Abrir NotebookLM {subjectName ? `(${subjectName})` : 'Oficial'} ↗
        </a>
      </div>
    </div>;
  }

  return <section className="notebooklm-space" aria-label="Espaço NotebookLM Oficial">
    <div className="notebooklm-space__head">
      <div>
        <p className="eyebrow">NotebookLM · Curadoria & Estúdio</p>
        <h3>Espaço NotebookLM Oficial{subjectName ? ` · ${subjectName}` : ''}</h3>
      </div>
      <span className="notebooklm-space__badge">
        <span className="notebooklm-space__dot" aria-hidden="true" />
        Caderno Oficial Conectado · Curadoria & Estúdio
      </span>
    </div>
    <p className="notebooklm-space__desc">
      Fonte oficial de estudo para curadoria docente, roteiros e síntese guiada. Quando um tema estiver fora do acervo RAG local, os agentes orientam o estudante a consultar este caderno.
    </p>
    <div className="notebooklm-space__guide">
      <span>1. Curar fontes no NotebookLM</span>
      <span>2. Exportar resumo em .md/.txt</span>
      <span>3. Indexar no Acervo RAG para citações [chunkId]</span>
    </div>
    <div className="notebooklm-space__footer">
      <a href={resolvedUrl} target="_blank" rel="noopener noreferrer" className="button button--primary notebooklm-space__cta">
        Abrir Caderno Oficial no NotebookLM ↗
      </a>
      <code className="notebooklm-space__url">{resolvedUrl}</code>
    </div>
  </section>;
}
