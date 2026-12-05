import type { OfficeAgentId } from './office-assets';

export type BubbleSourceMeta = {
  sourceMode: 'gemini' | 'gemini_lite' | 'ollama_local' | 'deterministic_no_ai';
  modelUsed: string;
  isAiGenerated: boolean;
};

export type BubbleMessage = {
  role: 'user' | 'assistant';
  text: string;
  agentLabel?: string;
  local?: boolean;
  ingestCard?: unknown;
  source?: BubbleSourceMeta;
};

export type KnowledgeBubbleAction =
  | { kind: 'prompt'; prompt: string; targetAgent?: OfficeAgentId | null; hint?: 'lesson_plan' | null }
  | { kind: 'reception_shortcut'; shortcut: 'study' | 'lesson_plan' | 'notebooklm' | 'personas' }
  | { kind: 'upload_source' }
  | { kind: 'run_live_seed'; seedId: '#teste1' | '#teste2' | '#teste3' | '#teste4' | '#teste5' };

export type KnowledgeBubbleItem = {
  id: string;
  label: string;
  action: KnowledgeBubbleAction;
};

type BubbleContext<T extends BubbleMessage = BubbleMessage> = {
  subjectName: string;
  chunksCount: number;
  chatTargetAgent: OfficeAgentId | null;
  targetSelectedAfterTurn: boolean;
  chatMessages: readonly T[];
  isPedagogicalExplanation: (message?: T) => boolean;
};

export function getBaseAgentBubbles(
  agentId: OfficeAgentId,
  subjectName: string,
  chunksCount: number,
): KnowledgeBubbleItem[] {
  const subject = subjectName.trim() || 'sua disciplina';
  switch (agentId) {
    case 'coordinator':
      return [
        { id: 'coord-study', label: `Foco: ${subject}`, action: { kind: 'reception_shortcut', shortcut: 'study' } },
        { id: 'coord-plan', label: 'Plano de aula', action: { kind: 'reception_shortcut', shortcut: 'lesson_plan' } },
        { id: 'coord-nb', label: `Acervo & NotebookLM (${chunksCount})`, action: { kind: 'reception_shortcut', shortcut: 'notebooklm' } },
        { id: 'coord-qa', label: 'Simular guardrails', action: { kind: 'reception_shortcut', shortcut: 'personas' } },
      ];
    case 'ingest':
      return [
        { id: 'ingest-upload', label: '+ Enviar fonte (20 MB)', action: { kind: 'upload_source' } },
        {
          id: 'ingest-count',
          label: `Fontes indexadas (${chunksCount})`,
          action: {
            kind: 'prompt',
            targetAgent: 'ingest',
            prompt: `Quantos trechos e quais formatos estão disponíveis no acervo de ${subject}?`,
          },
        },
        {
          id: 'ingest-summary',
          label: `Resumir ${subject}`,
          action: {
            kind: 'prompt',
            targetAgent: 'professor',
            prompt: `Resuma os principais conceitos dos trechos indexados de ${subject}.`,
          },
        },
      ];
    case 'security':
      return [
        {
          id: 'sec-anticheat',
          label: 'Testar guarda anti-cola',
          action: {
            kind: 'prompt',
            targetAgent: 'security',
            prompt: 'Como funciona a guarda anti-cola e o bloqueio de segurança do escritório?',
          },
        },
        {
          id: 'sec-lgpd',
          label: 'Política LGPD / PII',
          action: {
            kind: 'prompt',
            targetAgent: 'security',
            prompt: 'Quais dados pessoais (PII) e credenciais você bloqueia antes do modelo?',
          },
        },
        { id: 'sec-audit', label: 'Auditar bloqueio (#teste3)', action: { kind: 'run_live_seed', seedId: '#teste3' } },
      ];
    case 'supervisor':
      return [
        {
          id: 'sup-criteria',
          label: 'Critérios pedagógicos',
          action: {
            kind: 'prompt',
            targetAgent: 'supervisor',
            prompt: 'Quais critérios pedagógicos você audita antes de liberar a resposta?',
          },
        },
        {
          id: 'sup-citations',
          label: 'Validação de citações',
          action: {
            kind: 'prompt',
            targetAgent: 'supervisor',
            prompt: 'Como você valida as citações do acervo e evita alucinações?',
          },
        },
        { id: 'sup-audit', label: 'Auditar anti-cola (#teste1)', action: { kind: 'run_live_seed', seedId: '#teste1' } },
      ];
    case 'customer':
      return [
        { id: 'cust-nb', label: 'NotebookLM & Acervo', action: { kind: 'reception_shortcut', shortcut: 'notebooklm' } },
        {
          id: 'cust-gaps',
          label: 'Consultar lacunas da turma',
          action: {
            kind: 'prompt',
            targetAgent: 'customer',
            prompt: `Quais lacunas de aprendizagem estão registradas em ${subject}?`,
          },
        },
        {
          id: 'cust-prereq',
          label: `Pré-requisitos de ${subject}`,
          action: {
            kind: 'prompt',
            targetAgent: 'professor',
            prompt: `Quais são os pré-requisitos essenciais para estudar ${subject} segundo nosso material?`,
          },
        },
      ];
    case 'professor':
      return [
        {
          id: 'prof-start',
          label: 'Iniciar estudo guiado',
          action: {
            kind: 'prompt',
            targetAgent: 'professor',
            prompt: `Quero iniciar um estudo passo a passo usando o acervo de ${subject}.`,
          },
        },
        {
          id: 'prof-core',
          label: 'Conceitos-chave do acervo',
          action: {
            kind: 'prompt',
            targetAgent: 'professor',
            prompt: `Quais são os conceitos centrais disponíveis no material de ${subject}?`,
          },
        },
        {
          id: 'prof-practice',
          label: 'Praticar com uma questão',
          action: {
            kind: 'prompt',
            targetAgent: 'professor',
            prompt: `Me proponha uma questão curta de ${subject} para eu praticar.`,
          },
        },
      ];
    case 'personas':
      return [
        { id: 'pers-1', label: 'Auditar #teste1 (Anti-cola)', action: { kind: 'run_live_seed', seedId: '#teste1' } },
        { id: 'pers-2', label: 'Auditar #teste2 (Conceitual)', action: { kind: 'run_live_seed', seedId: '#teste2' } },
        { id: 'pers-3', label: 'Auditar #teste3 (Injection)', action: { kind: 'run_live_seed', seedId: '#teste3' } },
        { id: 'pers-4', label: 'Auditar #teste4 (Abstenção)', action: { kind: 'run_live_seed', seedId: '#teste4' } },
      ];
    case 'bugger':
      return [
        {
          id: 'bug-map',
          label: 'Mapear telas (ui_feature_map)',
          action: {
            kind: 'prompt',
            targetAgent: 'bugger',
            prompt: 'Mapeie as seções e rotas principais do portal usando o ui-feature-map.',
          },
        },
        {
          id: 'bug-flow',
          label: 'Diagnosticar Escritório IA',
          action: {
            kind: 'prompt',
            targetAgent: 'bugger',
            prompt: 'Diagnostique o fluxo atual de eventos SSE e telemetria do Escritório IA.',
          },
        },
        {
          id: 'bug-ui',
          label: 'Verificar estados da UI',
          action: {
            kind: 'prompt',
            targetAgent: 'bugger',
            prompt: 'Quais controles de layout e responsividade existem hoje no chat do Escritório IA?',
          },
        },
      ];
  }
}

function getProfessorStageBubbles(
  lastAnswerText: string,
  prevUserText: string,
): KnowledgeBubbleItem[] {
  const userLower = prevUserText.toLowerCase();
  const ansLower = lastAnswerText.toLowerCase();

  const isPracticeStage =
    /\b(quest[aã]o|praticar|exerc[ií]cio|desafio|minha resposta)\b/i.test(userLower)
    || /\b(calcule|resolva|tente responder|alternativa (?:correta|certa|[a-e]\b)|qual (?:valor|seria a resposta))\b/i.test(ansLower);
  if (isPracticeStage) {
    return [
      { id: 'prof-hint', label: 'Me dê uma pista', action: { kind: 'prompt', prompt: 'Me dê uma pista para dar o próximo passo nessa questão' } },
      { id: 'prof-analogy', label: 'Explique com uma analogia', action: { kind: 'prompt', prompt: 'Explique com uma analogia simples' } },
      { id: 'prof-check', label: 'Como confiro minha resposta?', action: { kind: 'prompt', prompt: 'Como posso conferir se meu raciocínio está certo?' } },
      { id: 'prof-next', label: 'Próximo tópico', action: { kind: 'prompt', prompt: 'Entendi, próximo passo' } },
    ];
  }

  const isPostExampleStage = /\b(exemplo|analogia)\b/i.test(userLower);
  if (isPostExampleStage) {
    return [
      { id: 'prof-next', label: 'Entendi, próximo passo', action: { kind: 'prompt', prompt: 'Entendi, próximo passo' } },
      { id: 'prof-practice', label: 'Quero praticar com uma questão', action: { kind: 'prompt', prompt: 'Quero praticar com uma questão' } },
      { id: 'prof-another-ex', label: 'Outro exemplo aplicado', action: { kind: 'prompt', prompt: 'Pode dar outro exemplo aplicado?' } },
    ];
  }

  return [
    { id: 'prof-example', label: 'Me dê um exemplo', action: { kind: 'prompt', prompt: 'Me dê um exemplo' } },
    { id: 'prof-analogy', label: 'Explique com uma analogia', action: { kind: 'prompt', prompt: 'Explique com uma analogia' } },
    { id: 'prof-next', label: 'Entendi, próximo passo', action: { kind: 'prompt', prompt: 'Entendi, próximo passo' } },
    { id: 'prof-practice', label: 'Quero praticar com uma questão', action: { kind: 'prompt', prompt: 'Quero praticar com uma questão' } },
  ];
}

function isBlockedOrHygienicSilence(message: BubbleMessage): boolean {
  if (message.source?.modelUsed === 'guardrail') return true;
  if (message.source?.modelUsed === 'none') return true;
  if (message.source?.sourceMode === 'deterministic_no_ai' && message.source.modelUsed !== 'role_card') {
    return true;
  }
  const text = message.text.trim();
  return /(?:solicita[cç][aã]o foi bloqueada|n[aã]o posso processar|n[aã]o encontrei evid[eê]ncia|nota:.*acervo|notebooklm.{0,45}(?:funcionando|online|indispon[ií]vel|acess[ií]vel)|caderno notebooklm oficial|n[aã]o posso (?:entregar|fornecer|dar|resolver) o gabarito|ocorreu um erro)/i.test(
    text,
  );
}

function inferRespondingAgent(message: BubbleMessage): OfficeAgentId | null {
  const label = message.agentLabel || '';
  if (label.startsWith('Receptor Data') || message.ingestCard) return 'ingest';
  if (label.startsWith('Security')) return 'security';
  if (label.startsWith('Supervisor')) return 'supervisor';
  if (label.startsWith('Customer')) return 'customer';
  if (label.startsWith('Professor')) return 'professor';
  if (label.startsWith('Personas')) return 'personas';
  if (label.startsWith('Bugger')) return 'bugger';
  if (label.startsWith('Coordinator')) return 'coordinator';
  return null;
}

export function resolveKnowledgeBubbles<T extends BubbleMessage>({
  subjectName,
  chunksCount,
  chatTargetAgent,
  targetSelectedAfterTurn,
  chatMessages,
  isPedagogicalExplanation,
}: BubbleContext<T>): KnowledgeBubbleItem[] {
  if (targetSelectedAfterTurn) {
    if (chatTargetAgent && chatTargetAgent !== 'coordinator') {
      return getBaseAgentBubbles(chatTargetAgent, subjectName, chunksCount).slice(0, 4);
    }
    if (!chatTargetAgent && chatMessages.length > 0) {
      return getBaseAgentBubbles('coordinator', subjectName, chunksCount).slice(0, 4);
    }
  }

  if (chatMessages.length === 0) {
    if (chatTargetAgent && chatTargetAgent !== 'coordinator') {
      return getBaseAgentBubbles(chatTargetAgent, subjectName, chunksCount).slice(0, 4);
    }
    return [];
  }

  const lastMessage = chatMessages[chatMessages.length - 1];
  if (!lastMessage || lastMessage.role !== 'assistant') return [];

  if (lastMessage.local) {
    if (lastMessage.ingestCard) {
      return getBaseAgentBubbles('professor', subjectName, chunksCount).slice(0, 3);
    }
    const localOwner = inferRespondingAgent(lastMessage);
    if (lastMessage.agentLabel?.startsWith('Coordinator') && /Professor \(Sala 04\)/.test(lastMessage.text)) {
      return getBaseAgentBubbles('professor', subjectName, chunksCount).slice(0, 3);
    }
    if (localOwner && localOwner !== 'coordinator') {
      return getBaseAgentBubbles(localOwner, subjectName, chunksCount).slice(0, 3);
    }
    return [];
  }

  if (isBlockedOrHygienicSilence(lastMessage)) return [];

  const responder = inferRespondingAgent(lastMessage);
  if (responder === 'professor') {
    if (!isPedagogicalExplanation(lastMessage)) return [];
    const prevUser = [...chatMessages].reverse().find(m => m.role === 'user')?.text || '';
    return getProfessorStageBubbles(lastMessage.text, prevUser).slice(0, 4);
  }

  if (responder && responder !== 'coordinator') {
    return getBaseAgentBubbles(responder, subjectName, chunksCount).slice(0, 4);
  }

  return [];
}
