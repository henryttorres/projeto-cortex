---
data: "2026-11-27"
autor: "Henry Torres"
projeto: "Projeto Cortéx"
origem: "NotebookLM — CORTEX BRAIN"
status: "ativo"
tags:
  - cortex/engenharia-agentes
  - cortex/arquitetura
  - tipo/referencia
---

# Aplicação no Cortéx: Conceitos Dune & `pstack` (Lauren Tan)

Project: [[00-Cortex-Brain-MOC]] | Hub: [[Referencias/00-Referencias-MOC]]
Related: [[Referencias/Estudo-Lauren-Tan-Dune-pstack]] | [[ARCHITECTURE_BRAIN]] | [[ui-feature-map]] | [[Referencias/00-Indice-Exportacao-NotebookLM]]
Tags: #cortex/engenharia-agentes #cortex/arquitetura #tipo/referencia

## 1. Single Writer (NestJS + Prisma)
O backend NestJS é o único escritor oficial do PostgreSQL (`Subject`, `TeacherQuestion`, `LessonDraft`, `RagDocumentChunk`, `LearningGap`, `ClassDiagnosis`). O Python ADK nunca acessa o banco diretamente; usa `nestjs_client.py` → `ai-bridge.ts` com `CORTEX_INTERNAL_TOKEN`.

## 2. Isolamento por Diretório
- `ai-agent/cortex_agent/`: cada especialista isolado em `subagents/` e integrações em `tools/`.
- `backend/src/`: domínios desacoplados (`subjects.ts`, `questions.ts`, `lesson-drafts.ts`, `rag-ingest.ts`, `learning-gaps.ts`, `ai-bridge.ts`).
- `frontend/src/`: nunca chama a porta `8000` (ADK) diretamente; sempre via NestJS (`3001`).

## 3. Promoção de Regras Suaves para Rígidas
- Trava de revisão humana (`reviewedBy`) enforced no `LessonDraftsController`.
- Isolamento `classId`/`subjectId` validado no servidor antes de chamar o ADK.
- Portões obrigatórios: `prisma validate`, `npm run build`, `npm test`, `compileall`, `unittest`, `git diff --check`.

## 4. Feature Map (*User POV*) & Evals
- Manter `docs/ui-feature-map.md` atualizado para agentes testarem telas sem clicar às cegas.
- Tratar `conversational_evals.py` como testes unitários de comportamento pedagógico e anti-cola.
