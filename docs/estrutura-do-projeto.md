---
data: "2026-12-05"
autor: "Henry / Eduardo"
projeto: "Projeto Cortéx"
status: "dev"
tags:
  - cortex/arquitetura
  - cortex/mapa
  - status/dev
---

# Estrutura do Projeto Cortéx (Raiz, Frontend, Backend, ADK & Automação)

Project: [[00-Cortex-Brain-MOC]] | Hub: [[Referencias/00-Referencias-MOC]]
Related: [[ARCHITECTURE_BRAIN]] | [[ui-feature-map]] | [[OFFICE_PROGRESS]]
Tags: #cortex/arquitetura #cortex/mapa #status/dev

## 1. Mapa Técnico Atual do Repositório (Dez/2026)

| Camada / Pasta | Porta / Escopo | Arquivos-Chave e Responsabilidade |
| --- | --- | --- |
| **Raiz & Governança** | Repositório | `README.md`, `COMECE-AQUI.md`, `Cortex.code-workspace`, `GEMINI.md`, `.github/copilot-instructions.md`, `.agent/skills/*/SKILL.md`, atalhos `.bat` (`rodar_cortex.bat`, `parar_cortex.bat`, `menu_cortex.bat`, `abrir_cortex_navegador.bat`) |
| **Frontend (`frontend/`)** | `5173` (React + Vite + PWA) | `src/App.tsx`, `ConnectedPortal.tsx`, `StudentStudyView.tsx`, `TeacherDashboard.tsx`, `AiPanel.tsx`, `GuardianProgressView.tsx`, `PedagogicalManagementDashboard.tsx`, `PedagogicalActionPlans.tsx`, `CortexOffice.tsx`, `OfficePixelCanvas.tsx`, `NotebookLmSpace.tsx`, `Communications.tsx`, `Tickets.tsx`, `ServiceDesk.tsx`, `Operations.tsx`, `cortex-tokens.css`, `public/manifest.webmanifest` |
| **Backend (`backend/`)** | `3001` (NestJS + Prisma, Single Writer PostgreSQL `54329`) | `prisma/schema.prisma`, `prisma/seed.ts`, `src/main.ts`, `app.ts`, `access.service.ts`, `auth.ts`, `ai-bridge.ts`, `office-telemetry.ts`, `office-stream.service.ts`, `rag-ingest.ts`, `subjects.ts`, `questions.ts`, `lesson-drafts.ts`, `learning-gaps.ts`, `student-insights.ts`, `pedagogical-action-plans.ts`, `school.ts`, `teams.ts`, `tickets.ts`, `communications.ts`, `operations.ts`, `backend/test/` |
| **Agente Python ADK (`ai-agent/`)** | `8000` (Multiagente + Contingência Ollama) | `cortex_agent/agent.py`, `settings.py`, `context_hub.py`, `subagents/` (`security_agent.py`, `customer_agent.py`, `professor_agent.py`, `supervisor_agent.py`, `direct_agent.py`, `ingest_agent.py`, `personas_agent.py`, `bugger_agent.py`, `local_ollama_agent.py`), `callbacks/`, `tools/nestjs_client.py`, `evals/` (`run_seed_evals.py`, `conversational_evals.py`), `tests/` |
| **Automação (`scripts/`)** | Operação Local & Vault | `sync-obsidian-vault.mjs`, `simulate-live-office.mjs`, `iniciar-integracao.ps1`, `iniciar-painel-ia.ps1`, `controle-servicos.ps1`, `servicos-cortex.ps1`, `preparar-postgres-local.ps1`, `pixelize-office-avatars.mjs`, `run-bugger-worktree.ps1` |
| **Cérebro Obsidian (`docs/`)** | Cofre de Memória Viva | `00-Cortex-Brain-MOC.md`, `Mapa-Arquitetura-Cortex.canvas`, `Arquitetura/`, `Negocio/`, `Referencias/`, `evidencias/`, `Templates/`, `Escolas/`, `marca/`, `postman/` |

---

## 2. Registro Histórico — Estrutura Inicial (11/10/2026)

| Local | Função |
|---|---|
| README.md / docs/README.md | Entrada e índice |
| Cortex.code-workspace / COMECE-AQUI.md | Ambiente VS Code |
| frontend/src/App.tsx / index.css | Landing e demonstração |
| frontend/src/ConnectedPortal.tsx / connected-portal.css | Portal integrado |
| frontend/src/Communications.tsx / Tickets.tsx / Operations.tsx | Comunicados, atendimento e métricas |
| frontend/src/api.ts | Comunicação e sessão |
| backend/src | API e autorização |
| backend/prisma/schema.prisma / migrations | Modelo físico vigente e evolução |
| backend/test | Testes HTTP, operação e navegador |
| backend/bancodedados | SQL histórico; não aplicar sobre banco integrado |
| docs/evidencias / docs/marca | Capturas e identidade |
| scripts/iniciar-integracao.ps1 | Inicialização após preparo |
| referencias | Materiais antigos |

`node_modules/`, `dist/`, `.venv/`, `.adk/`, `.worktrees/`, `.env` e `.local-data/` são gerados ou privados e permanecem ignorados no Git. Materiais não rastreados, incluindo perfil Purple Team, não devem ser adicionados automaticamente.
