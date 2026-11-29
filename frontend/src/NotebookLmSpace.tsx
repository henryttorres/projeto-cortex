export const OFFICIAL_NOTEBOOKLM_URL =
  'https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774';

type Props = {
  subjectName?: string;
  notebookUrl?: string | null;
  customNotebookUrl?: string | null;
  variant?: 'card' | 'compact';
};

export default function NotebookLmSpace({
  subjectName,
  notebookUrl,
  customNotebookUrl,
  variant = 'card',
}: Props) {
  const cleanCustom = customNotebookUrl?.trim() || '';
  const subjectUrl = cleanCustom || notebookUrl?.trim() || OFFICIAL_NOTEBOOKLM_URL;
  const hasOwnSubjectNotebook = Boolean(cleanCustom) && cleanCustom !== OFFICIAL_NOTEBOOKLM_URL;
  const disciplineLabel = subjectName || 'Disciplina';

  if (variant === 'compact') {
    return (
      <div className="notebooklm-space notebooklm-space--compact">
        <div className="notebooklm-space__status">
          <span className="notebooklm-space__dot" aria-hidden="true" />
          <strong>
            {hasOwnSubjectNotebook
              ? `Caderno próprio · ${disciplineLabel}`
              : `Caderno da disciplina (${disciplineLabel}) · usando base oficial Cortéx`}
          </strong>
        </div>
        <div className="notebooklm-space__actions">
          <a href={subjectUrl} target="_blank" rel="noopener noreferrer" className="notebooklm-space__link">
            Abrir NotebookLM ({disciplineLabel}) ↗
          </a>
          <a
            href={OFFICIAL_NOTEBOOKLM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="notebooklm-space__secondary"
            title="Visão geral, arquitetura e materiais base do workshop Cortéx"
          >
            Caderno Institucional / Workshop ↗
          </a>
        </div>
      </div>
    );
  }

  return (
    <section className="notebooklm-space" aria-label="Espaço NotebookLM Oficial">
      <div className="notebooklm-space__head">
        <div>
          <p className="eyebrow">NotebookLM · Curadoria & Estúdio</p>
          <h3>Caderno da Disciplina{subjectName ? ` · ${subjectName}` : ''}</h3>
        </div>
        <span className="notebooklm-space__badge">
          <span className="notebooklm-space__dot" aria-hidden="true" />
          {hasOwnSubjectNotebook ? 'Caderno próprio conectado' : 'Base oficial Cortéx (fallback ativo)'}
        </span>
      </div>
      <p className="notebooklm-space__desc">
        {hasOwnSubjectNotebook
          ? `Esta disciplina utiliza um caderno próprio no NotebookLM (${disciplineLabel}), mantendo acesso ao Caderno Institucional / Workshop Cortéx para referência arquitetural.`
          : `Sem link exclusivo cadastrado para ${disciplineLabel}; o sistema utiliza o Caderno Institucional / Workshop Cortéx como base oficial de curadoria.`}
      </p>
      <div className="notebooklm-space__guide">
        <span>1. Curar fontes no NotebookLM</span>
        <span>2. Exportar resumo (.pdf, .docx, .md, .txt ou imagem)</span>
        <span>3. Indexar no Acervo RAG para citações verificadas</span>
      </div>
      <div className="notebooklm-space__footer">
        <a href={subjectUrl} target="_blank" rel="noopener noreferrer" className="button button--primary notebooklm-space__cta">
          Abrir NotebookLM ({disciplineLabel}) ↗
        </a>
        <a
          href={OFFICIAL_NOTEBOOKLM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="notebooklm-space__secondary"
          title="Visão geral, arquitetura e materiais base do Workshop Cortéx"
        >
          Caderno Institucional / Workshop Cortéx ↗
        </a>
      </div>
    </section>
  );
}
