---
data: "2026-12-05"
autor: "Henry / Eduardo"
projeto: "Projeto Cortéx"
status: "dev"
tags:
  - evidencias/progresso
  - cortex/piloto
  - cortex/roadmap
  - status/dev
---

# Progresso CORTEX 05-12-2026 · Estado Atual & Roteiro de Piloto

Project: [[00-Cortex-Brain-MOC]] | Hub: [[evidencias/00-Evidencias-MOC]] | Mapa Visual: [[Mapa-Arquitetura-Cortex.canvas]]
Related: [[OFFICE_PROGRESS]] | [[ui-feature-map]] | [[ARCHITECTURE_BRAIN]] | [[Templates/Basico-Cortex]] | [[Templates/Acervo-Docente]]
Tags: #evidencias/progresso #cortex/piloto #cortex/roadmap #status/dev

---

> [!info] Onde Estamos Hoje (Base Técnica Consolidada na `dev`)
> - Base técnica consolidada em `origin/dev`, incluindo setup do Vault no Obsidian (`[[Templates/Basico-Cortex]]`, `[[Templates/Acervo-Docente]]`, `[[00-Cortex-Brain-MOC]]`, `[[Mapa-Arquitetura-Cortex.canvas]]` e `[[evidencias/00-Evidencias-MOC]]`).
> - Baterias automatizadas e fluxos multiagente validados: testes ao vivo sem mocks com **Personas `A–G`**, avaliações conversacionais (`9/9`), seed evals (`5/5`), builds de `frontend/` + `backend/` (`28/28`) + `ai-agent/` (`32/32`) e estresse SSE real (`6/6`, **`p50 = 7.45s`**, **`p95 = 18.52s`**).

## Arquitetura Dividida por Responsabilidade

- **`frontend/` (`5173`):** portal mobile-first PWA (`ConnectedPortal`), visão do aluno (`StudentStudyView`), painel docente (`TeacherDashboard`), painel de IA, acompanhamento de responsáveis (`GuardianProgressView`) e Escritório IA 2D (`CortexOffice` + `OfficePixelCanvas`) em React/TypeScript/Vite.
- **`backend/` (`3001`):** NestJS + Prisma + PostgreSQL (`54329`) atuando como **Single Writer**, RBAC/CSRF, planos de aula (`PedagogicalActionPlan`), acervo RAG e ponte com o serviço de IA (`ai-bridge.ts` + SSE).
- **`ai-agent/` (`8000`):** serviço em Python ADK com orquestração (`CoordinatorAgent`), subagentes (`security`, `customer`, `professor`, `supervisor`, `direct`, `ingest`, `personas`, `bugger`) e contingência local (`Ollama`).
- **`docs/` e `scripts/`:** documentação, registro de progresso (`[[OFFICE_PROGRESS]]`), mapa de UI (`[[ui-feature-map]]`), cofre Obsidian (`[[00-Cortex-Brain-MOC]]`) e automação local (`scripts/simulate-live-office.mjs`, `scripts/sync-obsidian-vault.mjs`).

---

> [!example] Próximo Passo Principal: Validar com Usuários Reais Antes de Polir Tudo
> Simulações e testes automatizados garantem integridade técnica e bloqueios básicos, mas usuários reais expõem fricções de linguagem, tempo de espera, clareza de tela e uso cotidiano:
> - **Alunos (ex.: 2º ano EM):** observar se entendem a proposta socrática sem receber resposta pronta, se sentem que a IA acompanha o diálogo, como reagem a dúvidas fora do acervo e se a latência (especialmente `p95` perto de **`18.5s`**) atrapalha o fluxo.
> - **Professores:** observar facilidade para organizar material/acervo, utilidade do diagnóstico de lacunas e confiança na revisão humana antes de publicar planos ou avisos.
> - **Coordenação / Direção / Responsáveis:** validar se resumos, registros liberados (`liberado_responsavel`) e transições de contexto fazem sentido sem expor conversas brutas nem misturar vínculos.

---

## Roteiro de Execução em 4 Etapas

### Etapa 1 — Consolidar base em `dev`
- [ ] Confirmar que os commits recentes do Obsidian (`docs/Templates/`, `docs/00-Cortex-Brain-MOC.md`, `docs/Mapa-Arquitetura-Cortex.canvas`, `docs/Referencias/`, `docs/evidencias/`, `.gitignore`, `OFFICE_PROGRESS.md`) e dos agentes estão enviados para `origin/dev`, mantendo `main` intacta até o ciclo com usuários mostrar estabilidade.

### Etapa 2 — Rodar piloto guiado com usuários reais
- [ ] Realizar sessões curtas e observadas (**3 a 5 alunos** em História/Matemática, **1–2 professores** e **1 coordenação/responsável**).
- [ ] Anotar onde o usuário trava, o que gera dúvida na interface, onde a IA responde de forma confusa/rígida demais e onde a latência pesa.
- [ ] Verificar na prática se os selos de origem da IA, o link do NotebookLM e o acervo por disciplina fazem sentido para quem usa.

### Etapa 3 — Registrar evidências no Obsidian (`docs/`)
- [ ] Abrir uma nota em `docs/evidencias/` usando `[[Templates/Basico-Cortex]]` e `[[Templates/Acervo-Docente]]` com subtags (`#cortex/...`, `#rbac/...`, `#acervo/...`, `#status/dev`) e wikilinks para `[[OFFICE_PROGRESS]]` e `[[ui-feature-map]]`.
- [ ] Rodar `node scripts/sync-obsidian-vault.mjs` para transformar cada falha ou atrito real em registro rastreável no grafo (`[[evidencias/00-Evidencias-MOC]]`).

### Etapa 4 — Iterar em lógica, latência e design por prioridade
1. **Prioridade 1 · Lógica e regras:** ajustar prompts, guardrails, abstenções e fluxos onde o comportamento real divergir do esperado (absteve demais, respondeu de menos ou misturou contexto).
2. **Prioridade 2 · Latência:** atacar os gargalos que puxam o `p95` (`18.52s`) para cima (tamanho do contexto enviado, chamadas sequenciais em cadeia e fluidez de streaming).
3. **Prioridade 3 · Design e UX:** ajustar clareza visual, hierarquia de informação e microinterações com base no que travou o usuário na tela.

---

> [!warning] Cuidado Operacional de Cota
> Evitar rodar baterias longas de navegador/automação pesada no Antigravity enquanto a cota semanal estiver apertada; usar o ambiente local e o navegador diretamente para validar com calma e reservar o agente para implementações objetivas.
