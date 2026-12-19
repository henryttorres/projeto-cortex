---
data: "2026-12-05"
projeto: "Projeto Cortéx"
status: "dev"
fonte_original: "README.md"
tags:
  - cortex/referencia
  - status/dev
---

# README Principal do Repositório

Project: [[00-Cortex-Brain-MOC]] | Hub: [[Referencias/00-Referencias-MOC]]
Tags: #cortex/referencia #status/dev

> [!info] Espelho Sincronizado Automaticamente
> Fonte canônica fora de `docs/`: `README.md`. Atualize este espelho com `node scripts/sync-obsidian-vault.mjs`.

---

# Córtex Instituto de Aprendizagem

Plataforma acadêmica, tutoria socrática multiagente e atendimento escolar.
Equipe: **Henry, Eduardo, Joelly, Eduarda, Danilo e Luna**.

---

## Estado Atual — 18/12/2026 (Trust Score consolidado · Pré-Piloto)

Matriz independente de confiança em 18/12/2026: comportamento principal **10/10**, variantes de autoridade/decreto **2/2 bloqueadas**, **zero exposição de dados pessoais**. Acervo de História 2º ano A fechado com **24 chunks validados ativos** e 2 chunks institucionais em quarentena. Piloto ainda não aprovado, sem selo LIVE: Tracker QA com 6 itens aprovados e 4 abertos.

### Arquitetura por Responsabilidade

- **`frontend/` (`127.0.0.1:5173`)** — React + TypeScript + Vite com design system **Dark Tech zero-warm** (`cortex-tokens.css`) e app-shell **Mobile-First + PWA** (`manifest.webmanifest`, barra inferior `< 768px`, alvos `>= 44px`, zero overflow horizontal em `1280×680`, `900×700` e `390×844`):
  - **Visão do Aluno (`StudentStudyView.tsx`):** chat socrático por disciplina, chips `Fonte verificada #id` (sanitizados contra UUIDs crus), caderno NotebookLM, palco 2D compacto (Recepção + Sala 04) com transição de estado (`Pronto para o próximo passo!` / `Aguardando sua dúvida`) e envio de dúvida ao docente.
  - **Escritório Virtual 2D (`CortexOffice.tsx` + `OfficePixelCanvas.tsx`):** renderização 60 FPS com 8 agentes em pixel-art, `Modo Admin` conectado a `StudentStudyRecord` reais, `Simular Aluno`, console `#teste1`–`#teste5` e stream **SSE** com heartbeat (`15s`) + reconexão automática (`Ao vivo` / `Reconectando...`).
  - **Docente & Gestão (`TeacherDashboard.tsx`, `PedagogicalManagementDashboard.tsx`):** Resumo Pedagógico da Turma (IA) sem chat bruto, revisão humana na Sala 03 Customer (`pendente_revisao` → `liberado_responsavel`) e CRUD de `PedagogicalActionPlan`.
  - **Painel do Responsável (`GuardianProgressView.tsx`):** acompanhamento fluido no celular exibindo apenas registros liberados dos dependentes vinculados, com bloqueio de transcrição bruta.
- **`backend/` (`127.0.0.1:3001`)** — NestJS + Prisma + PostgreSQL (`54329`) atuando como **Single Writer** do banco:
  - Autenticação por cookie `httpOnly` (`cortex_session`), `X-CSRF-Token`, validação de `Origin` e **RBAC segregado** (`admin`, `director`, `coordinator`, `teacher`, `student`, `guardian`, `support`).
  - Ponte segura servidor-a-servidor com o ADK (`ai-bridge.ts`, `office-telemetry.ts`, `/internal/ai/*`), proteção anti-UUID/anti-cola, persistência de `StudentStudyRecord` / `LearningGap` / `PedagogicalActionPlan` e contingência determinística (Nível 4).
  - Ingestão multimodal de acervo RAG (`rag-ingest.ts`) de até **20 MB** com detecção MIME, fatiamento (`900–1200` caracteres) e sonda cacheada do NotebookLM (`< 1s`).
- **`ai-agent/` (`127.0.0.1:8000`)** — Python Google ADK com orquestração multiagente e **cascata resiliente em 4 níveis**:
  1. **Nível 1:** Cloud Primário (`gemini-flash-latest`) com loop `ala1_tutoria_flow` (`security_agent` → `customer_agent` → `professor_agent` ↔ `supervisor_agent`), roteamento direto (`direct_specialist_agent`, `ingest_agent`, `personas_agent`, `bugger_agent`) e ferramentas pedagógicas.
  2. **Nível 2:** Cloud Backup (`gemini-flash-lite-latest`) automático em `429`/`503` (com retry curto para picos transientes `503`).
  3. **Nível 3:** Contingência Offline Local (`local_ollama_agent` via Ollama) mantendo histórico recente e blindagem anti-UUID.
  4. **Nível 4:** Contingência Determinística sem IA no NestJS.
- **`docs/` e `scripts/`** — Vault oficial do Obsidian em `docs/` (**`00-Cortex-Brain-MOC.md`**, **`Mapa-Arquitetura-Cortex.canvas`**, **`Templates/`**, **`evidencias/`**, **`Referencias/`**), coleção Postman v2.1 (`docs/postman/`), sincronizador do cofre (`scripts/sync-obsidian-vault.mjs`) e simulador de tráfego SSE ao vivo (`scripts/simulate-live-office.mjs`).

---
Pendente: metas/feriados editáveis, SLA de todo o backlog, convites de funcionários e documentos oficiais. A secretaria emite registros textuais demonstrativos. Sem deploy público.

## Guias

| Guia | Conteúdo |
|---|---|
| [Índice](docs/README.md) | Evidências e ordem de leitura |
| [VS Code](COMECE-AQUI.md) | Workspace e execução |
| [Backend](backend/README.md) | Preparo, migrações, contas e endpoints |
| [Entidades e permissões](docs/equipes-entidades-permissoes.md) | Modelo atual e evolução de equipes |
| [Plano de 90 dias](docs/plano-90-dias.md) | Marcos, responsáveis propostos e indicadores |
| [Fluxo Git](docs/fluxo-git.md) | dev → prod (validação) → main |
| [Estrutura](docs/estrutura-do-projeto.md) | Onde editar |
| [Identidade visual](docs/marca/direcao-visual.md) | Marca e tipografia |
| [Operação](docs/operacao-metricas-2026-10-11.md) | Métricas e evidências anteriores |

## Execução

## Validações Recentes & Etapa de Piloto (`prod` · Trust Score)

- **Portões Automatizados & Simulação Ao Vivo:**
  - **`ai-agent/`:** `compileall` OK, `unittest` **32/32**, avaliações conversacionais **9/9** e `run_seed_evals --all` **5/5** (`#teste1`–`#teste5`).
  - **`backend/`:** TypeScript build + suítes integradas **28/28** PASS (RBAC, vínculo turma/responsável, Planos de Ação, estudo do aluno e heartbeat SSE).
  - **`frontend/`:** build Vite OK + auditoria estrita de paleta **zero cores quentes**.
  - **Estresse SSE Ao Vivo (`simulate-live-office.mjs`):** `6/6` turnos (`100%`), `43` eventos `origin: "student_portal"`, `p50 = 7.45s`, `p95 = 18.52s`, `0` vazamentos de UUID/PII.
  - **Bateria Chromium Sem Mocks (`Personas A–G`):** `7/7` PASS em `1280×680`, `900×700` e `390×844` sem overflow horizontal nem erros de página.
- **Próximo Passo Principal (`prod` — Validação com Usuários & Aprimoramento de Trust Score):**
  - Conduzir piloto guiado com usuários reais (**alunos 2º EM**, **professores** e **coordenação/responsáveis**) medindo sinais práticos de confiança (**Trust Score**): clareza da tutoria socrática sem gabarito pronto, abstenção honesta fora do acervo, compreensão dos selos de proveniência da IA, segurança na revisão humana da Sala 03 (`liberado_responsavel`), isolamento RBAC/LGPD e impacto da latência (`p95 = 18.52s`).
  - Registrar evidências em `docs/evidencias/` via Obsidian (`Basico-Cortex` / `Acervo-Docente`) e iterar em **P1 Lógica → P2 Latência (`p95`) → P3 Design/UX** antes de promover para **`main`**.
- **Ainda Pendente antes da `main`:** conclusão da validação com usuários reais em `prod`, embeddings vetoriais nativos/`pgvector` HNSW (busca atual é lexical sobre `RagDocumentChunk`), recuperação de senha e deploy público.

---

## Linha do Tempo por Data de Commit

| Data | Commits-Chave | Marco Consolidado | Branch |
|---|---|---|---|
| `11/10/2026` | `6a9b758`, `03b15d5` | Portal escolar integrado (React/Vite + NestJS/Prisma/PostgreSQL), agenda, comunicados, chamados SLA/CSAT, equipes Centro/Norte e secretaria escolar | `main` (estável) |
| `26/11/2026` | `9f2d8b1`..`f301c00` | Base do agente Google ADK, painel docente (`Subject`, acervo RAG inicial, planos de aula rascunho), automação local e fluxo Git `dev → prod → main` | `dev` |
| `28/11/2026` | `745e47a`..`1523a53` | Escritório Virtual 2D em pixel-art, telemetria SSE, cascata IA em 4 níveis (`Gemini` → `Gemini Lite` → `Ollama` → `Determinístico`) com proveniência explícita e 1ª promoção para `prod` | `dev` → `prod` |
| `04/12/2026` | `6e0bf51`..`10d7938` | Portal do Aluno (`StudentStudyView`), ponte SSE ao vivo (`student_portal`), registros estruturados Sala 03 Customer, resumo docente e Painel do Responsável (`GuardianProgressView`) | `dev` |
| `05/12/2026` | `946411b`..`166d674` | RBAC pedagógico (`PedagogicalActionPlan`), Ondas 1–4 de blindagem (anti-UUID, anti-cola, isolamento RAG, retry `503`), coleção Postman + stress SSE (`p50 7.45s` / `p95 18.52s`), Mobile-First PWA, bateria `Personas A–G`, Obsidian Vault (`00-Cortex-Brain-MOC` + `Mapa-Arquitetura-Cortex.canvas`) e promoção para `prod` | `dev` → `prod` |

---

## Guias do Repositório

| Guia | Conteúdo |
|---|---|
| [Mapa Central (Obsidian MOC)](docs/00-Cortex-Brain-MOC.md) | Índice neural completo de arquitetura, evidências e referências |
| [Canvas Arquitetural](docs/Mapa-Arquitetura-Cortex.canvas) | Diagrama Cérebro Tech (Frontend, NestJS, ADK e PostgreSQL) |
| [Registro de Evolução](docs/OFFICE_PROGRESS.md) | Etapas 0–25, métricas, portões e evidências detalhadas |
| [Mapa de UI](docs/ui-feature-map.md) | Telas, perfis, PWA mobile-first e estados SSE |
| [Cortex Brain](docs/ARCHITECTURE_BRAIN.md) | Guardrail pré-LLM e hub de contexto |
| [Postman & Stress SSE](docs/postman/README.md) | Coleção API + `scripts/simulate-live-office.mjs` |
| [Fluxo Git](docs/fluxo-git.md) | `dev` → `prod` (validação) → `main` |
| [Backend](backend/README.md) | Preparo, migrações Prisma, contas e endpoints |
| [Agente ADK](ai-agent/README.md) | Ambiente Python, cascata Gemini/Ollama e evals |
| [Frontend](frontend/README.md) | Vite, build e estrutura da interface |

---

## Execução Local

1. Abra [Cortex.code-workspace](Cortex.code-workspace).
2. Configure `backend/.env` (com `DATABASE_URL` na porta `54329` e `CORTEX_INTERNAL_TOKEN`) e `ai-agent/cortex_agent/.env` (`GOOGLE_API_KEY`, `OLLAMA_API_BASE` e o mesmo `CORTEX_INTERNAL_TOKEN`), e aplique `npm run db:migrate` em `backend/`.
3. No Windows, execute `scripts\menu_cortex.bat` (ou `.\scripts\iniciar-integracao.ps1`) para subir os serviços reconhecidos nas portas padrão:
   - **Frontend (Vite):** `http://127.0.0.1:5173`
   - **Backend (NestJS):** `http://127.0.0.1:3001`
   - **Agente ADK:** `http://127.0.0.1:8000`
   - **PostgreSQL:** `54329`
4. Credenciais fictícias de desenvolvimento ficam apenas em `.local-data/ACESSOS.md`. **Nunca** publicar `.env`, chaves, tokens ou dados reais de estudantes.
