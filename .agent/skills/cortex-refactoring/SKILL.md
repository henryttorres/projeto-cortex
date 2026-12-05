---
name: cortex-refactoring
description: "Playbook de refatoração segura do Projeto Cortéx baseado na Arquitetura Dune e pstack (análise de blast-radius, Single Writer NestJS/Prisma, fronteiras de portas, isolamento modular por diretório e passos atômicos verificáveis)."
---

# Playbook de Refatoração Segura — Projeto Cortéx (Dune & `pstack`)

Use esta skill ao reorganizar módulos, extrair serviços/subagentes, alterar contratos entre camadas ou eliminar código duplicado no Cortéx.

## 1. Análise de Raio de Impacto (`Blast-Radius`) Antes de Editar

Antes de mover, renomear ou alterar assinaturas de símbolos:

1. **Mapeie todos os chamadores e fronteiras:**
   - **Frontend (`5173`) <-> Backend (`3001`):** `frontend/src/api.ts`, componentes de perfil (`StudentStudyView.tsx`, `TeacherDashboard.tsx`, `GuardianProgressView.tsx`, `CortexOffice.tsx`), DTOs e rotas NestJS.
   - **Backend (`3001`) <-> ADK (`8000`):** `backend/src/ai-bridge.ts` e `office-telemetry.ts` <-> `ai-agent/cortex_agent/agent.py`, `settings.py`, `context_hub.py`, `tools/nestjs_client.py` (`stateDelta`, `office_trace`, `customMetadata`).
   - **Stream SSE:** eventos `chat.started`, `room.transition`, `chat.completed`, `chat.deterministic`, `chat.failed` entre `office-stream.service.ts` e `CortexOffice.tsx` / `OfficePixelCanvas.tsx`.
2. **Localize todas as referências e testes:** rode busca (`rg`/`Select-String`) no repositório inteiro (excluindo `node_modules/`, `.venv/`, `dist/`, `.worktrees/`) para identificar todos os importadores, fixtures e evals impactados.

## 2. Invariantes Inegociáveis (Arquitetura Dune — Níveis 1 e 2)

Regras críticas residem na estrutura física e no código do servidor, nunca apenas em prompts:

- **Single Writer Exclusivo:** NestJS + Prisma (`backend/src/`) é o único escritor durável do PostgreSQL (`54329`). O agente Python (`ai-agent/`) **nunca** importa Prisma, SQLAlchemy ou conecta diretamente ao PostgreSQL; toda leitura/escrita passa pelos endpoints `/internal/ai/*` autenticados via `CORTEX_INTERNAL_TOKEN`.
- **Fronteira Estrita de Portas:** `Frontend (5173)` -> `NestJS (3001)` -> `ADK (8000)`. O frontend jamais chama a porta `8000` diretamente.
- **Isolamento Escolar e RBAC no Servidor:** `AccessService` (NestJS) e `cortex_profile` (ADK) validam `subjectId`, `classId`, vínculo docente (`Teaching`) e vínculo de responsável (`GuardianLink` + `liberado_responsavel`) no servidor; nunca confie em flags de UI.
- **Transparência de Proveniência:** nunca remova, mascare ou simule `sourceMode`, `modelUsed` e `isAiGenerated` em nenhum dos 4 níveis da cascata (`gemini`, `gemini_lite`, `ollama_local`, `deterministic_no_ai`).
- **Trava de Revisão Humana & Segurança:** preserve `reviewedBy` em rascunhos pedagógicos (`LessonDraft`), guardrail pré-LLM (`security_before_model_callback`), minimização de PII e auditoria de citações `[chunkId]` no `supervisor_agent`.

## 3. Isolamento por Diretório (Zero Monólitos com `if/else`)

- **Prefira módulos isolados:**
  - `ai-agent/cortex_agent/`: adicione ou extraia especialistas em `subagents/`, regras transversais em `callbacks/` e integrações HTTP em `tools/` em vez de inflar `agent.py` com cadeias de `if/else`.
  - `backend/src/`: mantenha domínios desacoplados (`subjects.ts`, `questions.ts`, `lesson-drafts.ts`, `rag-ingest.ts`, `learning-gaps.ts`, `pedagogical-action-plans.ts`, `ai-bridge.ts`) em vez de concentrar lógica em `app.ts`.
  - `frontend/src/`: isole fluxos por tela/componente (`StudentStudyView.tsx`, `TeacherDashboard.tsx`, `GuardianProgressView.tsx`, `OfficePixelCanvas.tsx`) preservando os tokens zero-warm de `cortex-tokens.css`.
- **Promova garantias suaves para mecânicas:** sempre que possível, substitua convenções textuais por tipos TypeScript/Pydantic explícitos, validações de schema na fronteira e testes determinísticos.

## 4. Mudanças Pequenas, Reversíveis e Verificadas

- Refatore em passos atômicos e reversíveis, mantendo a branch `dev` sempre compilável e evitando chamadas desnecessárias à API Gemini durante refatorações estruturais.
- Valide cada passo com os portões reais das camadas tocadas antes de avançar:
  - `ai-agent/`: `python -m compileall -q cortex_agent tests`, `python -m unittest discover -s tests -v`, `python -m cortex_agent.evals.run_seed_evals --all`
  - `backend/`: `npx prisma validate`, `npm run build`, `npm test`
  - `frontend/`: `npm run build`
  - Raiz & Vault: `git diff --check`, atualização de `docs/OFFICE_PROGRESS.md` (e `docs/ARCHITECTURE_BRAIN.md` / `docs/ui-feature-map.md` se aplicável) e `node scripts/sync-obsidian-vault.mjs`.
