export const OFFICIAL_NOTEBOOKLM_URL =
  'https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774';

export type NotebookLmAvailabilityInfo = {
  state: 'online' | 'auth_required' | 'unreachable' | 'unverified';
  reachable: boolean;
  statusCode: number | null;
  checkedAt: string;
  latencyMs: number;
  cached: boolean;
};

export type NotebookLmSpaceData = {
  subjectId: string;
  subjectName: string;
  notebookLmUrl: string;
  customNotebookLmUrl: string | null;
  institutionalNotebookLmUrl: string;
  isOfficialDefault: boolean;
  status: string;
  ragChunkCount: number;
  documentCount?: number;
  latestIndexedAt?: string | null;
  recentSources?: Array<{
    title: string;
    sourceName: string;
    chunkCount: number;
    latestChunkId: string;
    indexedAt: string;
  }>;
  availability?: NotebookLmAvailabilityInfo;
};

type Props = {
  subjectName?: string;
  notebookUrl?: string | null;
  customNotebookUrl?: string | null;
  spaceInfo?: NotebookLmSpaceData | null;
  variant?: 'card' | 'compact';
};

function availabilityLabel(spaceInfo?: NotebookLmSpaceData | null): string {
  const state = spaceInfo?.availability?.state;
  const count = spaceInfo?.ragChunkCount;
  const countSuffix = typeof count === 'number' ? ` · ${count} trecho(s)` : '';
  if (state === 'unreachable') return `Link indisponível${countSuffix}`;
  if (state === 'online' || state === 'auth_required') return `NotebookLM disponível${countSuffix}`;
  if (typeof count === 'number') return `${count} trecho(s) no acervo`;
  return 'Base oficial ativa';
}

export default function NotebookLmSpace({
  subjectName,
  notebookUrl,
  customNotebookUrl,
  spaceInfo,
  variant = 'card',
}: Props) {
  const cleanCustom = (spaceInfo?.customNotebookLmUrl ?? customNotebookUrl)?.trim() || '';
  const subjectUrl = cleanCustom || spaceInfo?.notebookLmUrl?.trim() || notebookUrl?.trim() || OFFICIAL_NOTEBOOKLM_URL;
  const hasOwnSubjectNotebook = Boolean(cleanCustom) && cleanCustom !== OFFICIAL_NOTEBOOKLM_URL;
  const disciplineLabel = spaceInfo?.subjectName || subjectName || 'Disciplina';
  const isUnreachable = spaceInfo?.availability?.state === 'unreachable';

  if (variant === 'compact') {
    return (
      <div className="notebooklm-space notebooklm-space--compact">
        <div className={`notebooklm-space__status${isUnreachable ? ' notebooklm-space__status--attention' : ''}`}>
          <span className="notebooklm-space__dot" aria-hidden="true" />
          <strong>
            {hasOwnSubjectNotebook
              ? `Caderno próprio · ${disciplineLabel}`
              : `Acervo RAG da disciplina · ${disciplineLabel}`}
          </strong>
          <span className="notebooklm-space__meta">{availabilityLabel(spaceInfo)}</span>
        </div>
        <div className="notebooklm-space__actions">
          {hasOwnSubjectNotebook && (
            <a href={subjectUrl} target="_blank" rel="noopener noreferrer" className="notebooklm-space__link">
              NotebookLM ({disciplineLabel}) ↗
            </a>
          )}
          <a
            href={OFFICIAL_NOTEBOOKLM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="notebooklm-space__secondary"
            title="Caderno institucional Workshop Cortéx (documentação do projeto; não substitui nem sincroniza o Acervo RAG da disciplina)"
          >
            Workshop Cortéx (Institucional) ↗
          </a>
        </div>
      </div>
    );
  }

  return (
    <section className="notebooklm-space" aria-label="Espaço NotebookLM Oficial">
      <div className="notebooklm-space__head">
        <div>
          <p className="eyebrow">Fronteira de Contexto · Acervo RAG vs. NotebookLM</p>
          <h3>Fontes de {disciplineLabel}</h3>
        </div>
        <span className={`notebooklm-space__badge${isUnreachable ? ' notebooklm-space__badge--attention' : ''}`}>
          <span className="notebooklm-space__dot" aria-hidden="true" />
          {hasOwnSubjectNotebook ? 'Caderno próprio vinculado' : 'Acervo RAG local ativo'} · {availabilityLabel(spaceInfo)}
        </span>
      </div>
      <p className="notebooklm-space__desc">
        {hasOwnSubjectNotebook
          ? `As respostas da IA citam exclusivamente os trechos indexados no Acervo RAG de ${disciplineLabel}. O link principal abre o caderno próprio da disciplina no NotebookLM, separado do caderno institucional Workshop Cortéx.`
          : `As respostas e citações no Escritório usam exclusivamente o Acervo RAG indexado de ${disciplineLabel} nesta turma. Sem link próprio cadastrado para a matéria, o atalho externo abre o caderno institucional Workshop Cortéx (documentação do projeto, não sincronizada com o RAG; sessões diretas na ADK Dev UI :8000 rodam sem escopo desta turma).`}
      </p>
      {spaceInfo?.recentSources && spaceInfo.recentSources.length > 0 && (
        <div className="notebooklm-space__sources" aria-label="Fontes indexadas recentemente">
          {spaceInfo.recentSources.slice(0, 3).map(source => (
            <span key={`${source.title}-${source.sourceName}`}>
              {source.title} ({source.chunkCount} trecho{source.chunkCount === 1 ? '' : 's'})
            </span>
          ))}
        </div>
      )}
      <div className="notebooklm-space__guide">
        <span>1. Curar fontes no NotebookLM</span>
        <span>2. Enviar arquivo (.pdf, .docx, .md, .txt ou imagem)</span>
        <span>3. Consultar com citações verificadas</span>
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
          Caderno Institucional / Workshop ↗
        </a>
      </div>
    </section>
  );
}
