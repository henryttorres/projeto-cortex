# Mapa de interface Cortéx

Este mapa descreve a UI observada no codigo e separa funcionalidades futuras de
rotas que ja existem. A aplicacao atual e uma SPA com telas escolhidas por estado
React; `ConnectedPortal` nao cria URLs diferentes para cada secao.

## Entrada e navegacao atual

### Fluxo de entrada

[`App.tsx`](../frontend/src/App.tsx) restaura a sessao e seleciona uma tela entre
`landing`, `signup`, `login`, `recovery`, `profiles` e `portal`. Uma sessao
autenticada abre [`ConnectedPortal.tsx`](../frontend/src/ConnectedPortal.tsx).
Sem sessao, a navegacao e controlada por callbacks e estado local, nao por
React Router.

### Portal conectado

`ConnectedPortal` mantem a secao atual, o contexto academico selecionado, dados
carregados, erros, avisos e o estado de rascunho. A selecao de contexto usa
`#real-context`: docentes e administradores escolhem uma turma; outros perfis
academicos escolhem um estudante.

| Secao em estado | Rotulo visivel | Acesso observado |
|---|---|---|
| `agenda` | Agenda | Perfis academicos; secao inicial dos demais perfis |
| `communications` | Comunicados | Perfis academicos |
| `teacher-dashboard` | Painel docente | Professor nas turmas vinculadas ou administrador |
| `management-dashboard` | Gestão pedagógica | Coordenador, diretor ou administrador |
| `ai-panel` | Acervo e IA | Professor nas turmas vinculadas ou administrador |
| `cortex-office` | Escritório IA | Somente administrador |
| `guardian-progress` | Acompanhamento Pedagógico | Responsável com vínculo ativo; somente registros liberados |
| `support` | Atendimento | Disponivel no menu do portal |
| `metrics` | Indicadores | Suporte, supervisor, coordenador, diretor ou administrador |
| `service` | Secretaria e equipes | Administrador, suporte ou supervisor |

Professor abre inicialmente `teacher-dashboard`; coordenador e diretor abrem
`management-dashboard`; administrador abre `cortex-office`; suporte e
supervisao abrem `support`; estudante abre `student-study`; responsavel abre
`agenda`. A navegacao e desabilitada enquanto um componente filho mantem um
rascunho ativo. O menu tambem oferece sair da conta.

## Painel docente

[`TeacherDashboard.tsx`](../frontend/src/TeacherDashboard.tsx) recebe `classId`
e `className` do portal. Ao abrir ou atualizar, busca disciplinas, perguntas e
rascunhos da turma. O resumo pedagogico consolidado nao inclui transcricao
bruta. A secao **Planos de Ação** permite criar, acompanhar e atualizar planos
somente nas turmas vinculadas ao docente.

| Area | Seletores e acoes | Estados e resultado |
|---|---|---|
| Cabecalho | Atualizar painel | Carregamento, erro e aviso |
| Disciplinas | Campo `#subject-name`; botao Adicionar disciplina; seletor `#teacher-subject` | Lista da turma; mensagem quando vazia |
| Caderno externo | [`NotebookLmSpace.tsx`](../frontend/src/NotebookLmSpace.tsx), campo `#notebook-link` e Salvar referencia | Card conectado com links distintos para **Caderno da Disciplina Ativa** e **Caderno Institucional / Workshop Cortéx** (padrao oficial `https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774`), consulta a `GET /classes/:classId/subjects/:subjectId/notebooklm` (`institutionalNotebookLmUrl`, `customNotebookLmUrl`) e aviso de que nao indexa o acervo |
| Perguntas | Lista por estudante, disciplina e horario; campo de resposta por pergunta | Contadores recebidas/aguardando/respondidas; resposta ou formulario |
| Planejamento | Seletor de disciplina e campos de titulo, objetivos, materiais, atividades e avaliacao | Salva como rascunho; publicacao exige checkbox de revisao e confirmacao explicita |

Erros de sessao expirada encerram a sessao; demais erros sao apresentados no
painel. As operacoes de gravacao mostram estado ocupado e aviso de sucesso.

## Gestão pedagógica e Planos de Ação

[`PedagogicalManagementDashboard.tsx`](../frontend/src/PedagogicalManagementDashboard.tsx)
e aberto para coordenacao, direcao e administracao. Reune indicadores da turma,
inteligencia estruturada da Sala 03 (`Customer`), revisao e liberacao de
feedback para responsaveis, e Planos de Ação vinculados a turma e disciplina.
Coordenacao e direcao nao recebem controles de infraestrutura, seeds de QA ou
transcricoes brutas; a consulta de interacao completa permanece restrita a
administradores. Docentes veem e alteram apenas planos nas proprias turmas.
Estudantes e responsaveis nao tem acesso aos planos.

### Acompanhamento Pedagógico do Responsável

[`GuardianProgressView.tsx`](../frontend/src/GuardianProgressView.tsx) é exibida
para o perfil responsável e usa o seletor `#real-context` para alternar entre
dependentes. A tela consulta `GET /guardian/students/:studentId/feedback` e
renderiza cartões agrupados por disciplina com tema, data, evolução/ponto de
atenção, resumo estruturado e orientação aprovada. O backend valida o vínculo
verificado e a matrícula ativa e retorna somente registros
`liberado_responsavel`; perguntas e respostas brutas de auditoria nunca chegam
ao portal da família. Sem registros liberados, a tela apresenta um estado vazio
informativo.

## Acervo e IA

[`AiPanel.tsx`](../frontend/src/AiPanel.tsx) recebe a turma do portal em barra superior compacta com seletor `#ai-subject` e organiza a tela em duas colunas lado a lado:

1. **Assistente docente (coluna principal):** envia a pergunta para `/ai/assist`, renderiza a resposta via [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx) com `**negrito**`, links clicáveis e pílulas `Fonte verificada #<shortId>`, exibe obrigatoriamente o selo de origem (`IA Cloud · ...`, `IA Local · ...` ou `Sem IA · Consulta determinística do acervo`) e lista citações quando disponíveis.
2. **Acervo e Lacunas (coluna operacional com abas):**
   - **Acervo da disciplina:** aceita upload multipart de arquivos `.pdf`, `.docx`, `.txt`, `.md`, `.png`, `.jpg`, `.jpeg` e `.webp` até **20 MB** (teto de `250.000` caracteres extraídos) para `POST /classes/:classId/rag-chunks/upload` — com caixa de seleção *Transcrever imagens, tabelas e diagramas com IA (Receptor Data)* — além de texto colado para `/classes/:classId/rag-chunks`.
   - **Lacunas & Diagnóstico:** escolhe `#gap-kind` (`duvida_recorrente`, `tentativa_cola`, `erro_conceitual`), registra `#gap-description` em `/classes/:classId/learning-gaps` e gera o diagnóstico determinístico da turma em `/classes/:classId/diagnosis`.

Os estados visíveis incluem carregamento, salvamento, erro, aviso, resposta com selo de proveniência, diagnóstico e lista de lacunas. Trocar de disciplina limpa a resposta anterior. A UI alerta para não registrar nomes ou dados pessoais nas lacunas.

## Escritório IA

[`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx) implementa a seção `cortex-office` para professores e administradores em tema Dark Navy AI-First com layout em 3 painéis e acesso rápido a `<NotebookLmSpace variant="compact" />`:

- **Barra superior compacta:** exibe turma, seletor `#office-chat-subject` (quando fora do header unificado), botão `Recepção Guiada`, links `NotebookLM` / `Institucional`, seletor `#office-model-override` (`Auto (Cascata)`, `Gemini Flash`, `Gemini Flash Lite`, `Ollama Local (qwen2.5:3b)`), seletor `#office-profile-mode` (`Modo Admin`, `Simular Aluno`, `Simular Responsável`), status do SSE (`Ao vivo/Conectando/Reconectando/Offline`), selo do modelo ativo na cascata, pílula `.office-fallback-pill` em `rate limit` ou contingência (`#20323D` / `#8FE3E8`) e veredito do Supervisor (`APPROVED`, `BLOCKED`, `REVISION_REQUIRED` como `Auditado ✓`).
- **Roster lateral esquerdo recolhível (`8 Agentes`):** lista cada agente com sprite pixelado (`/office/agents/<id>-idle.webp`), incluindo o 8º agente `Receptor Data` (`ingest` na sala `01 Recepção`), sala atribuída, estado ao vivo em português neutro e latência registrada; clicar seleciona o agente/sala no HUD e define o roteamento direto opcional (`targetAgent`, com pílula `Direto: <Agente>` no compositor do chat). Se **Chat ao Vivo** já estiver aberto, selecionar um agente mantém essa aba ativa.
- **Palco 2D pixelado estilo Habblaud ([`OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx)):** `<canvas>` (`1480×900`, `imageSmoothingEnabled = false` reaplicado após qualquer resize) na paleta `#0A192F` + `#00F0FF` + `#FFFFFF`, com `fitToViewport()` responsivo mantendo piso `48%` (`FIT_ZOOM_MIN = 0.48`) quando a planta cabe na janela (ex.: `48%` em `1280×680` e `52%` em `1366×768` com chat expandido, preservando `.office-floor` com `min-width: 532px` para manter a `Sala 06` íntegra e `Painel` com `z-index` acima do `.office-hud`). Ao ampliar (`+`), aproxima suavemente da sala selecionada e exibe banner `.office-camera-banner` (*"Parte das salas está fora do enquadramento"*) com botão direto **`⛶ Enquadrar`** que recalibra e limpa o banner; ao reduzir até o fit, recentra automaticamente. Cada uma das 7 zonas possui piso próprio leve e pré-renderizado (recepção, trilhas de circuito na `02` com 3 racks e luz fria, parquet + mesa de livros na `03`, réguas + quadro branco gráfico e mesa central na `04`, malha QA + post-its + mesa de matriz de personas na `05`, barramento de circuito + bancada com osciloscópio na `06` e piso amadeirado contido + luz suave + sofás/ping-pong de alto contraste na `Copa`), com `Coordinator` e sua etiqueta sempre visíveis atrás de bancada baixa de recepção na Sala `01` e zero microtextos decorativos ilegíveis. Exibe **no máximo 1 balão ativo** (`data-active-bubbles <= 1`) em português neutro sem prefixos internos de agente ou truncamento precoce (`maxWidth = 248`), enquanto agentes em espera/segundo plano exibem micro-badges compactos (`...`, `⚡`, `✓`, `!`). Inclui barra de câmera (`Enquadrar`, zoom `−`/`+`, pan por arraste/scroll, `Seguir`, `▶ Hora do Trabalho` ↔ `☕ Intervalo`, toggles `Equipe`/`Logs`/`Painel`), card flutuante ao passar ou selecionar agente e gaveta inferior recolhível **Atividades ao vivo**.
  - **Palco 2D pixelado estilo Habblaud ([`OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx)):** `<canvas>` (`1480×900`, `imageSmoothingEnabled = false` reaplicado após qualquer resize) na paleta `#0A192F` + `#00F0FF` + `#FFFFFF`, com `fitToViewport()` responsivo mantendo piso `48%` (`FIT_ZOOM_MIN = 0.48`) quando a planta cabe na janela (ex.: `48%` em `1280×680` e `48%` em `1366×768` com chat expandido, preservando `.office-floor` com `min-width: 532px` para manter a `Sala 06` íntegra e `Painel` com `z-index` acima do `.office-hud`). Ao ampliar (`+`), aproxima suavemente da sala selecionada e exibe banner `.office-camera-banner` (*"Parte das salas está fora do enquadramento"*) com botão direto **`⛶ Enquadrar`** que recalibra e limpa o banner; ao reduzir até o fit, recentra automaticamente. Cada uma das 7 zonas possui piso próprio leve e pré-renderizado (recepção, trilhas de circuito na `02` com 3 racks e luz fria, parquet + mesa de livros na `03`, réguas + quadro branco gráfico e mesa central na `04`, malha QA + post-its + mesa de matriz de personas na `05`, barramento de circuito + bancada com osciloscópio na `06` e piso amadeirado contido + luz suave + sofás/ping-pong de alto contraste na `Copa`), com `Coordinator` e sua etiqueta sempre visíveis atrás de bancada baixa de recepção na Sala `01` e zero microtextos decorativos ilegíveis. Exibe **no máximo 1 balão ativo** (`data-active-bubbles <= 1`) em português neutro sem prefixos internos de agente ou truncamento precoce (`maxWidth = 248`), enquanto agentes em espera/segundo plano exibem micro-badges compactos (`...`, `⚡`, `✓`, `!`). Inclui barra de câmera (`Enquadrar`, zoom `−`/`+`, pan por arraste/scroll, `Seguir`, `▶ Hora do Trabalho` ↔ `☕ Intervalo`, toggles `Equipe`/`Logs`/`Painel`), card flutuante ao passar ou selecionar agente e gaveta inferior recolhível **Atividades ao vivo**.
- **HUD lateral direito recolhível:** card do agente/sala selecionada, painel `.office-telemetry-panel` (alimentado por `GET /api/ai/office/models-health` separando claramente na faixa compacta saúde local `Ollama`, badge `.office-telemetry-strip__badge` de `rate limit`/contingência e `Acumulado sessão: N tok`, e exibindo no painel expandido `Modelo (Solicitado → Efetivo)`, `Janela Ollama (ctx 2048)` limitada a `100%`, tokens do último turno, `tok/s`, `Contingência` e `Acumulado sessão` com nota explícita quando ultrapassar a referência de `32.000`) e duas abas:
  - **Chat ao Vivo:** **Recepção Guiada** inicializada pelo `Coordinator · 01 Recepção` com grade compacta 2×2 de atalhos (`.office-reception__intents`), botão `Recepção Guiada`, reset automático ao trocar de disciplina, histórico multiturno de até `12` mensagens (`history`, `modelOverride`, `simulateStudent` e `simulateGuardian` enviados para `POST /api/ai/office/chat`) com `#office-chat-prompt`, identificação explícita do especialista que respondeu no balão, renderização React única e estrutural em [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx) (sem `MutationObserver` ou reconstrução imperativa), preservando uma `.chat-citation-pill` por fonte, pílulas `Fonte verificada #<shortId>` e selo obrigatório de transparência em 100% das respostas (`IA Cloud · ...`, `IA Local · qwen2.5:3b` auditado pelo `local_supervisor_agent` ou `Sem IA · Ficha do agente (determinística)` de `0` tokens), além de `.office-fallback-pill--inline` nas mensagens em contingência/rate limit. Gerencia balões guiados dinâmicos em [`office-knowledge-bubbles.ts`](../frontend/src/office-knowledge-bubbles.ts) com opções pré-configuradas para os 8 agentes (`coordinator`, `ingest`, `security`, `supervisor`, `customer`, `professor`, `personas`, `bugger`), progressão por estágio socrático do Professor e silêncio higiênico (`0` balões) em bloqueios de segurança, consultas de status do NotebookLM e abstenções sem fonte.
  - Respostas bloqueadas pelo Supervisor (`supervisor_refusal`) aparecem como recusa limpa em português, sem selo de IA ou `Auditado ✓`, e não tornam a Reception/Coordinator falhos.
  - **Inspetor & Seeds:** metadados da sala, linha do tempo `office_trace` em tempo real, toggle de execução **`Simulação Offline (Rápida)`** vs. **`Auditoria ao Vivo (LLM Real)`** (enviando `executionMode: 'offline' | 'live'` e `modelOverride` para `POST /api/ai/office/run-seed`), seletor `#teste1` a `#teste5`, entrada + resposta ao vivo (ou fixture), justificativas técnicas `PASS`/`FAIL` e histórico persistido no PostgreSQL.

O escritorio divide a planta em duas alas:

| Ala | Sala prevista | Agente(s) previstos |
|---|---|---|
| Operacao ao vivo | Recepcao | Coordinator / root |
| Operacao ao vivo | Seguranca e supervisao | Security e Supervisor |
| Operacao ao vivo | Inteligencia do aluno | Customer |
| Operacao ao vivo | Sala de aula | Professor |
| Bastidores e QA | Laboratorio de simulacao | Personas |
| Bastidores e engenharia | Oficina | Bugger |

### Controles e estados

- Planta de seis salas com sala selecionada, sala ativa no turno e conectores
  SVG; a responsividade adapta o grid para telas menores.
- Inspetor com papel, modelo/mecanismo e eventos recentes; estados distinguem
  conexao (`Ao vivo`), reconexao automatica (`Reconectando...` / `Conectando...`) e indisponibilidade do stream, sustentado por heartbeat periodico (`streamWithHeartbeat`).
- SSE de transicoes e veredito do supervisor: `APPROVED`, `BLOCKED` ou
  `REVISION_REQUIRED`.
- Console para `#teste1` a `#teste5`, com fixture sintetica, justificativas,
  `office_trace` e historico persistido no PostgreSQL.
- Slots estaticos em `frontend/public/office/agents/` e
  `frontend/public/office/rooms/`. Avatar SVG/CSS e fallback; assets opcionais
  podem substitui-lo. Videos sao carregados somente na sala ativa ou
  selecionada para limitar uso de memoria.
- Paleta do escritorio: fundo `#0A192F`, destaque `#00F0FF` e texto claro,
  sem dependencia 3D pesada.

### Fluxo

1. Professor entra no portal autenticado e escolhe a turma.
2. Abre **Escritório IA** e observa o estado do stream.
3. Seleciona uma sala para consultar seu papel, modelo e telemetria.
4. Dispara uma seed registrada; a UI apresenta a entrada/fixture, transicoes,
   justificativas e veredito.
5. Se o stream ou API falhar, apresenta o erro sem inventar atividade ou
   resultado persistido.

O frontend usa somente a API autenticada do NestJS: `POST /api/ai/office/run-seed`,
`POST /api/ai/office/chat`, `GET /api/ai/office/models-health`, `GET /api/ai/office/state`
e `GET /api/ai/office/stream`. O frontend nao acessa PostgreSQL. No modo offline as seeds
usam fixtures deterministicas locais sem gravar lacunas; no modo `Auditoria ao Vivo (LLM Real)`
o backend executa o pipeline real do ADK sobre o cenário selecionado (`#teste1`–`#teste5`).

## Visão do aluno — `StudentStudyView` (aba "Estudar com IA")
- **Acesso e shell mobile-first (PWA):** perfil `student` (sem `teacher`/`admin`) abre `ConnectedPortal` em `Estudar com IA`, ao lado de Agenda/Comunicados/Atendimento; Escritório IA, Painel docente e Acervo e IA ficam ocultos. Em viewports `< 768px`, a navegação migra para barra inferior fixa (`.connected-mobile-nav`) + gaveta de extras (`.connected-mobile-drawer`) com `env(safe-area-inset-*)`, `manifest.webmanifest` (`display: standalone`, `#0A192F`) e ícones dedicados.
- **Fluxo:** `GET /api/ai/student/subjects` (disciplinas das turmas com matrícula ativa) → `POST /api/ai/student/study {subjectId, message}` (valida `Enrollment` ativa; retorna só `answer`, `citations`, `notebookLmUrl`, `chunksCount`, `blocked`, `sourceMode`).
- **UI:** seletor de disciplina, pílula de fontes, link Caderno NotebookLM, chat socrático com `Fonte verificada #id` (sanitizado contra UUIDs crus), composer fixo no rodapé com alvos `>= 44px`, balões do Professor (`office-knowledge-bubbles.ts` com rolagem horizontal suave no mobile; 0 em bloqueios) e "Enviar dúvida ao professor" (`POST /api/classes/:classId/questions`).
- **Palco do aluno:** `OfficePixelCanvas` em modo compacto/retratil mostra apenas Recepcao e Sala de Aula Socratica; o estado do Professor acompanha consulta ao acervo, preparacao de pista, transição imediata para `"Pronto para o próximo passo!"` ao concluir e retorno a `"Aguardando sua dúvida"` ao trocar de disciplina. Salas tecnicas, atividades ao vivo, tokens, modelo, seeds e controles avancados de camera nao fazem parte desta visao.
