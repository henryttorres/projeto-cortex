---
data: "2026-11-13"
autor: "Henry Torres / Eduardo"
projeto: "Projeto Cortéx"
origem: "NotebookLM — CORTEX BRAIN"
status: "referencia"
tags:
  - cortex/rag
  - cortex/hackathon
  - tipo/referencia
---

# Manual Oficial AKCIT UFG + Arquitetura RAG Base (`ragServices.js`)

Project: [[00-Cortex-Brain-MOC]]
Related: [[Negocio/Plano-Estrategico-Cortex-SaaS]] | [[Negocio/Mentoria-AKCIT-Suporte-SLA-Precificacao]] | [[Referencias/00-Indice-Exportacao-NotebookLM]]
Tags: #cortex/rag #cortex/hackathon #tipo/referencia

## 1. Requisitos e Critérios do Hackathon AKCIT UFG
- **Obrigatoriedade:** Agente de IA autônomo ou sistema multiagente com Tool Calling / Function Calling e saídas acionáveis.
- **Entregáveis:** Protótipo funcional (sem simulação estática), Business Model Canvas + anexo de validação com usuários reais, GitHub documentado e Pitch de 3 minutos + 3 minutos de sabatina.
- **Pesos:** Solução e Uso de IA (30%), Problema e Validação (25%), Diferencial e Viabilidade (20%), Equipe (15%), Qualidade do Pitch (15%).

## 2. Arquitetura RAG Base (`ragServices.js` — referência original do Eduardo)
- **Banco:** PostgreSQL + `pgvector` (`rag_document_chunks` com índice HNSW cosine).
- **Splitting:** `RecursiveCharacterTextSplitter` (`chunkSize: 1200`, `overlap: 180`), `pdf-parse`.
- **Embeddings e Grounding:** `text-embedding-3-small` (1536 dims), filtro por `target_student_id`, threshold `>= 0.2`, citações rastreáveis `[1]`, `[2]` e proteção básica contra prompt injection.
- **Evolução para o Cortéx:** Migração de chatbot RAG simples para orquestração multiagente com ferramentas (`gerar_plano_estudo_cortex`, `registrar_dificuldade_aluno`, `bloquear_cola_direta`).
