---
data: "2026-12-05"
projeto: "Projeto Cortéx"
status: "dev"
fonte_original: "GEMINI.md"
tags:
  - cortex/memoria
  - status/dev
---

# Memória Persistente do Workspace (Antigravity)

Project: [[00-Cortex-Brain-MOC]] | Hub: [[Referencias/00-Referencias-MOC]]
Tags: #cortex/memoria #status/dev

> [!info] Espelho Sincronizado Automaticamente
> Fonte canônica fora de `docs/`: `GEMINI.md`. Atualize este espelho com `node scripts/sync-obsidian-vault.mjs`.

---

# Memória Persistente do Workspace — Projeto Cortéx

> No Projeto Cortéx, o Obsidian Vault em `docs/` (ancorado em `00-Cortex-Brain-MOC.md`) é a fonte primária de contexto e memória viva; consultar antes de agir e sincronizar via `node scripts/sync-obsidian-vault.mjs` ao encerrar ondas ou reparos.

## 1. Protocolo Obrigatório de Sessão (`@cortex-obsidian-brain`)

- **Abertura (`Read-First`):** antes de planejar ondas, construir features, refatorar ou corrigir bugs em um chat novo, consulte obrigatoriamente:
  - `docs/00-Cortex-Brain-MOC.md`
  - `docs/ARCHITECTURE_BRAIN.md`
  - `docs/OFFICE_PROGRESS.md`
  - `docs/ui-feature-map.md`
  - `docs/Referencias/Skills-Cortex.md`
- **Encerramento (`Write-Back`):** ao concluir qualquer onda, reparo ou decisão estrutural, registre o delta objetivo em `docs/OFFICE_PROGRESS.md`, atualize `docs/ui-feature-map.md` (UI/rotas) ou `docs/ARCHITECTURE_BRAIN.md` (arquitetura/contratos) quando aplicável, proteja códigos hexadecimais entre crases (`` `#0A192F` ``) e execute `node scripts/sync-obsidian-vault.mjs`.

## 2. Invariantes de Arquitetura e Refatoração (`@cortex-refactoring`)

- **Governança Git:** trabalhar exclusivamente na branch `dev` (nunca alterar `prod` ou `main` nem executar `git push` sem confirmação explícita). Nunca fazer stage de `docs/.obsidian/plugins/`, `docs/.obsidian/workspace*.json`, `docs/.obsidian/graph.json` ou `Sem título*`.
- **Single Writer & Fronteiras:** NestJS + Prisma (`3001`) é o escritor exclusivo do PostgreSQL (`54329`). Fluxo estrito: Frontend (`5173`) -> NestJS (`3001`) -> Python ADK (`8000`).
- **Transparência & RBAC:** preservar `sourceMode`, `modelUsed`, `isAiGenerated`, isolamento por `subjectId`/`classId`, trava `reviewedBy` e validação de permissões no servidor.
- **Economia de Cota e RAM:** evitar varrer `node_modules/`, `.venv/`, `dist/`, `.worktrees/` e reservar chamadas pagas à API Gemini para validações estritamente necessárias.
