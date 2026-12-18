---
data: "2026-12-05"
autor: "Henry Torres"
projeto: "Projeto Cortéx"
origem: "NotebookLM — CORTEX BRAIN"
status: "ativo"
tags:
  - cortex/arquitetura
  - rbac/governanca
  - tipo/arquitetura
---

# Cortéx — Arquitetura de Hierarquias, Permissões (RBAC) e Governança Pedagógica

Project: [[00-Cortex-Brain-MOC]]
Related: [[ARCHITECTURE_BRAIN]] | [[equipes-entidades-permissoes]] | [[OFFICE_PROGRESS]] | [[Referencias/00-Indice-Exportacao-NotebookLM]]
Tags: #cortex/arquitetura #rbac/governanca #tipo/arquitetura

## 1. Visão Geral do Modelo de Governança
O Cortéx opera como um **ecossistema escolar fechado e acompanhado**, estruturado em um **Funil de Inteligência Pedagógica**. Cada camada da hierarquia recebe apenas o nível de informação e controle necessário para sua função.

```text
[Aluno (Estudar com IA)]
        │  Interação socrática guiada (sem dados brutos de sistema)
        ▼
[Backend NestJS (Single Writer) + ADK Multiagente]
        ├──► Telemetria ao vivo (SSE) ──► [Escritório IA · Admin]
        ├──► Registro estruturado (Sala 03 · Customer) ──► [Coordenação / Direção]
        ├──► Resumo consolidado por turma/aluno ──► [Professora (Painel Docente)]
        └──► Relatório aprovado pela coordenação ──► [Responsável / Pais]
```

## 2. Matriz Oficial de Hierarquia e Permissões (RBAC)
O controle de acesso é validado obrigatoriamente no servidor (`AccessService` no NestJS e `cortex_profile` no Python ADK), nunca apenas ocultando botões na interface.

| Perfil (`role`) | Escopo de Acesso e Funcionalidades Permitidas | Restrições e Bloqueios Estritos |
| --- | --- | --- |
| **admin** | Acesso total ao Escritório IA (8 agentes, seletor Cloud/Ollama, tokens, logs SSE, Inspetor & Seeds, toggle Modo Admin/Simular Aluno), auditoria completa (`rawQuestion`/`rawAnswer`) na Sala 03, gestão global e Planos de Ação. | Ações críticas registram trilha de auditoria. |
| **director / coordinator** | Dashboard escolar por turma/disciplina; Sala 03 (`Customer`) para leitura de sinais estruturados e aprovação de relatórios para responsáveis (`liberado_responsavel`); Planos de Ação Pedagógicos; Coordinator em modo gestão. | Sem acesso a controles de infraestrutura de IA (troca de modelo/Ollama, seeds de QA, logs brutos técnicos). |
| **teacher** | Painel Docente (resumo pedagógico, feed Q&A, geração de rascunho de Plano de Aula com trava `reviewedBy`); Acervo e IA (ingestão até 20 MB, chunks RAG, vínculo NotebookLM); Planos de Ação restritos às turmas com `Teaching` ativo. | Sem acesso a turmas sem vínculo docente; sem logs brutos fora do resumo pedagógico; sem controles admin. |
| **student** | `StudentStudyView` com tutoria socrática (Método Cortéx) ancorada no RAG da disciplina matriculada e trava anti-cola; `OfficePixelCanvas` em `mode="student"`; balões socráticos contextuais; link NotebookLM; enviar dúvida ao professor. | Zero dados brutos (sem logs SSE, sem tokens, sem nome de modelo, sem salas de bastidores Security/Bugger/Personas/Supervisor); 403 em outras turmas. |
| **guardian** | `GuardianProgressView` por dependente vinculado (`VinculoResponsavel`), contendo exclusivamente feedbacks aprovados pela coordenação/direção (`status = liberado_responsavel`). | Sem acesso a conversas brutas (`rawQuestion`/`rawAnswer`), feedbacks pendentes ou dados de outros estudantes (403). |

## 3. Papel dos 8 Agentes no Escritório Cortéx (Ala 1 e Ala 2)
| Ala / Sala | Agente | Perfil de Acionamento | Responsabilidade na Hierarquia |
| --- | --- | --- | --- |
| Ala 1 · Sala 01 | `coordinator` (`root_agent`) | Todos (adaptado por `cortex_profile`) | Recepciona e roteia. Para `student`, encaminha à tutoria. Para gestão, atua como gestor operacional. |
| Ala 1 · Sala 01 | `ingest_agent` (Receptor Data) | `teacher` / `admin` | Processa arquivos até 20 MB, aplica OCR/normalização e indexa `RagDocumentChunk` isolados por `subjectId`. |
| Ala 1 · Sala 02 | `security_agent` | Automático (pré/pós modelo e tool) | Bloqueia prompt injection, vazamento de PII e pedidos diretos de cola. |
| Ala 1 · Sala 02 | `supervisor_agent` | Automático (portão de saída) | Audita citações (`Fonte verificada #<8chars>`), aderência ao acervo e regras pedagógicas. |
| Ala 1 · Sala 03 | `customer_agent` | Automático + Painel gestão | Consolida histórico, `LearningGap` e `StudentStudyRecord`; curadoria para responsáveis. |
| Ala 1 · Sala 04 | `professor_agent` | `student` (e simulação) | Conduz o estudo em 5 etapas (Definir → Selecionar → Criar → Conferir → Aplicar) sem dar cola. |
| Ala 2 · Sala 05 | `personas_agent` | `admin` / QA Automatizado | Simula perfis comportamentais e hierárquicos para validar o sistema. |
| Ala 2 · Sala 06 | `bugger_agent` | `admin` / Engenharia | Diagnostica falhas de UI e rotas com base no `docs/ui-feature-map.md`. |
