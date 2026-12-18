---
data: "2026-11-26"
autor: "Henry Torres & Eduardo"
projeto: "Projeto Cortéx"
origem: "NotebookLM — CORTEX BRAIN"
status: "historico"
tags:
  - cortex/arquitetura
  - cortex/alinhamento
  - tipo/relatorio
---

# Relatório de Progressão e Arquitetura Cortéx — Alinhamento Henry & Eduardo

Project: [[00-Cortex-Brain-MOC]]
Related: [[ARCHITECTURE_BRAIN]] | [[OFFICE_PROGRESS]] | [[Referencias/00-Indice-Exportacao-NotebookLM]]
Tags: #cortex/arquitetura #cortex/alinhamento #tipo/relatorio

## 1. Conceito Central
- **Produto:** Plataforma B2B SaaS educacional ("AI First") para escolas, professores, alunos e responsáveis.
- **Governança de IA:** Ancorada no acervo validado pelo professor, sem acesso administrativo irrestrito e com revisão humana obrigatória antes de publicar conteúdos para alunos.
- **Método Cortéx:** Definir → Selecionar → Criar → Conferir → Aplicar, com trava ativa anti-cola.

## 2. Arquitetura de 3 Camadas
- **Frontend (`frontend/`, porta `5173`):** React + Vite + TypeScript em Dark Mode (`#0A192F` e `#00F0FF`). Inclui `TeacherDashboard.tsx`, `AiPanel.tsx`, `ConnectedPortal.tsx` e Escritório IA.
- **Backend (`backend/`, porta `3001`):** NestJS + Prisma + PostgreSQL. Controllers de domínio (`Subjects`, `Questions`, `LessonDrafts`, `RagIngest`, `LearningGaps`) e `AiBridgeController`.
- **AI Agent (`ai-agent/`, porta `8000`):** Python ADK multiagente conectado ao NestJS via ferramentas tipadas com Pydantic (`httpx`).

## 3. Evolução Planejada
1. Consolidação das ondas e validação ponta a ponta na `dev`.
2. Segurança e evals automatizados (testes de autorização por escola, vínculo e perfil — Purple Team).
3. Busca híbrida (léxica + vetorial `pgvector` + HNSW sobre `RagDocumentChunk`).
4. Tutoria por voz (máquina de estados no backend) e avaliação de fine-tuning (LoRA/QLoRA) apenas após maturidade de dados e evals.
