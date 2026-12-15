---
data: "2026-12-05"
autor: "Henry / Eduardo"
projeto: "Projeto Cortéx"
status: "dev"
tags:
  - cortex/mapa
  - cortex/cerebro-tech
  - cortex/arquitetura
  - status/dev
---

# 00 · Cortéx Brain MOC (Centro Neural do Vault)

Mapa principal do ecossistema **Projeto Cortéx** em `docs/` para navegação instantânea no Obsidian (**Graph View**, **Advanced Canvas**, **Tag Wrangler**, **Colored Tags Wrangler** e **Callout Style Manager**).

Tags estruturais: #cortex/mapa #area/cortex/cerebro #rbac/admin #tipo/mapa #status/dev

---

> [!tip] Como abrir o Mapa Mental (Grafo) e o Canvas Cérebro Tech
> - **Mapa Mental (Graph View atualizado):** pressione **`Ctrl + G`** ou clique no ícone **Abrir visualização em gráfico** na barra vertical esquerda (reativada em `.obsidian/appearance.json`). Caso o Obsidian já estivesse aberto, rode `Ctrl + P` → **`Recarregar aplicativo sem salvar`** uma única vez para aplicar o snippet visual e os grupos coloridos de `.obsidian/graph.json`.
> - **Fluxograma Neural (Advanced Canvas):** abra **[[Mapa-Arquitetura-Cortex.canvas]]**.

> [!example] Foco Atual · Piloto com Usuários Reais (05/12/2026)
> Consolidado em [[evidencias/Progresso CORTEX 05-12-2026]]: base pronta em `dev` (`Personas A–G` PASS, estresse SSE `p50 = 7.45s` / `p95 = 18.52s`), próximo passo em **4 Etapas** (consolidar `origin/dev` → piloto real com alunos 2º EM, professores e coordenação/responsáveis → registrar em `docs/evidencias/` → iterar **P1 Lógica → P2 Latência `p95` → P3 UX**) mantendo disciplina de cota.

> [!info] Arquitetura Cérebro Tech (Visão Executiva)
> O Cortéx opera com fronteiras rígidas: **Frontend React + PWA** (`5173`), **Backend NestJS/Prisma** como único escritor durável do **PostgreSQL** (`3001`/`54329`) e **Orquestração Python ADK** (`8000`) com cascata resiliente em 4 níveis e transparência total (`sourceMode`, `modelUsed`, `isAiGenerated`).

> [!tip] Paleta Dark Tech Zero-Warm no Obsidian
> Para manter coerência com [[marca/direcao-visual]] no **Colored Tags Wrangler** e **Callout Style Manager**, utilize exclusivamente tons frios:
> - `#0A192F` (Deep Navy) · `#102B3F` (Brand Navy) · `#142E4C` (Elevated)
> - `#16666B` (Petróleo validado) · `#58CDD2` (Ciano suave) · `#8FE3E8` (Ciano gelo) · `#00F0FF` (Ciano neon ativo)

---

## 1. Núcleo Sináptico & Canvas Visual

> [!example] Mapa Visual Interativo (Advanced Canvas)
> Abra **[[Mapa-Arquitetura-Cortex.canvas]]** para visualizar os 4 lóbulos do Cérebro Tech conectados por fluxo de dados, RBAC e cascata de modelos.

- [[Mapa-Arquitetura-Cortex.canvas]] — Fluxograma arquitetural completo (Frontend, NestJS, ADK 8+ subagentes e PostgreSQL/Prisma)
- [[ARCHITECTURE_BRAIN]] — Contrato do hub `security_guardrail` → `context_memory_hub` → `ala1_tutoria_flow` / `local_ollama_agent`
- [[OFFICE_PROGRESS]] — Linha do tempo de entregas, métricas de latência, QA e portões das Etapas 0–26
- [[ui-feature-map]] — Mapa de rotas, telas, Escritório 2D, Portal do Aluno, Painel Docente, Responsável e shell PWA mobile-first
- [[VALIDATION_WAVE_REPORT]] — Relatório detalhado da bateria de validação por ondas
- [[arquitetura-v0.1]] — Notas iniciais da arquitetura Cortéx v0.1

### Arquitetura Detalhada & Especificações (NotebookLM)
- [[Arquitetura/Arquitetura-Hierarquias-RBAC-Governanca]] — Matriz RBAC, Funil Pedagógico e os 8 Agentes (Alas 1 e 2)
- [[Arquitetura/Arquitetura-Agente-Voz-Pitch-Tutoria]] — Máquina de estados de voz, Portão Triplo e roadmap V2+
- [[Arquitetura/Relatorio-Progressao-Alinhamento-Henry-Eduardo]] — Alinhamento técnico das 3 camadas e evolução
- [[Arquitetura/Manual-AKCIT-Arquitetura-RAG]] — Requisitos Hackathon AKCIT UFG e arquitetura base `ragServices.js`

---

## 2. Governança, Produto, Negócio SaaS, Marca & Fluxo Git

- [[README]] — Porta de entrada e índice executivo da documentação
- [[contexto-atual]] — Fotografia atual do produto e decisões ativas
- [[plano-90-dias]] — Planejamento estratégico de 90 dias
- [[Negocio/Plano-Estrategico-Cortex-SaaS]] — Visão B2B SaaS, arquitetura MVP e monetização
- [[Negocio/Mentoria-AKCIT-Suporte-SLA-Precificacao]] — Fluxo de escalonamento com SLA e planos Basic/Plus/Pro
- [[Negocio/Workshop-Identidade-Visual-V4]] — Método Cortéx de 5 etapas, jornada do workshop e diretrizes V4
- [[equipes-entidades-permissoes]] — Matriz de perfis (`admin`, `director`, `coordinator`, `teacher`, `student`, `guardian`) e entidades
- [[fluxo-git]] — Regras de promoção `dev` → `prod` → `main` e higiene de commits
- [[estrutura-do-projeto]] — Organização macro de pastas e módulos (Raiz, Frontend, Backend, ADK e `scripts/`)
- [[guia-repositorio]] — Convenções de desenvolvimento e comandos locais
- [[marca/direcao-visual]] — Direção visual institucional zero-warm

> [!warning] Invariantes de Segurança, RBAC & LGPD
> - `student` acessa somente disciplinas de matrículas ativas e recebe respostas socráticas sem UUIDs crus nem metadados de infraestrutura.
> - `guardian` visualiza exclusivamente registros aprovados (`liberado_responsavel`) de dependentes verificados, nunca o chat bruto.
> - `teacher` cria Planos de Ação e consulta indicadores restritos às próprias turmas; rotas de auditoria/admin retornam `403`.
> - O agente Python ADK **nunca** conecta diretamente ao PostgreSQL; toda persistência passa pelo NestJS (`/internal/ai/*`).

---

## 3. QA Ao Vivo, Coleção Postman, NotebookLM & Automação

- [[postman/README]] — Guia da coleção Postman v2.1 (`cortex-live-api.postman_collection.json`, ambiente `cortex-local.postman_environment.json`) e do simulador SSE ao vivo (`scripts/simulate-live-office.mjs`)
- [[Referencias/00-Indice-Exportacao-NotebookLM]] — Índice mestre dos cadernos NotebookLM (`CORTEX BRAIN` e `Workshop Cortéx`) importados para o Vault
- **Scripts Operacionais (`scripts/`):** `scripts/sync-obsidian-vault.mjs` (sincronização do Vault e prevenção de tags fantasmas) e `scripts/simulate-live-office.mjs` (simulação SSE ao vivo)

---

## 4. Templates Oficiais do Vault

- [[Templates/Basico-Cortex]] — Modelo padrão de arquitetura, decisão técnica ou regra de negócio com YAML + Callouts
- [[Templates/Acervo-Docente]] — Modelo de curadoria de trechos RAG (`RagDocumentChunk`, `900–1200 chars`) e revisão humana

---

## 5. Memória Histórica & Evidências (Fase 1)

- [[fase-1-arquitetura-e-fluxos]] — Fluxos fundacionais da Fase 1
- [[integracao-backend-2026-10-10]] — Integração inicial de backend
- [[seguranca-atendimento-2026-10-10]] — Segurança no módulo de atendimento
- [[chamados-2026-10-10]] — Fluxo de chamados
- [[comunicados-2026-10-10]] — Fluxo de comunicados escolares
- [[equipes-secretaria-2026-10-11]] — Papéis de secretaria e equipes
- [[gestao-metricas-atendimento]] — Métricas e indicadores de atendimento
- [[operacao-metricas-2026-10-11]] — Operação de métricas
- [[readme-demonstracao]] — Roteiro histórico de demonstração
- [[readme-historico-2026-10-11]] — Histórico consolidado (2026-10-11)
- [[revisao-organizacao-2026-09-28]] — Revisão organizacional inicial
- [[validacao-2026-09-28]] — Evidências de validação (2026-09-28)
- [[validacao-2026-09-29]] — Evidências de validação (2026-09-29)
- [[validacao-2026-10-02]] — Evidências de validação (2026-10-02)

---

## 6. Evidências & Referências Sincronizadas (Auto-Index)

> [!info] Sincronização Automática (`scripts/sync-obsidian-vault.mjs`)
> Rode `node scripts/sync-obsidian-vault.mjs` após criar novas notas em `docs/evidencias/` ou `docs/Escolas/` ou alterar READMEs/Skills do repositório.

<!-- AUTO-SYNC:START -->
- **Hub de Evidências:** [[evidencias/00-Evidencias-MOC]]
  - [[evidencias/Log-Teste-Ao-Vivo-Escritorio-Cortex]]
  - [[evidencias/Personas-Congeladas-Onda1-v1.0]]
  - [[evidencias/Progresso CORTEX 05-12-2026]]
  - [[evidencias/Relatorio-Onda2-Trust-Score]]
  - [[evidencias/Relatorio-Onda3-Seguranca-Isolamento]]
  - [[evidencias/Relatorio-Onda4-Agentes-F-G-Supervisor]]
  - [[evidencias/Relatorio-Onda5-Orquestracao-Latencia]]
  - [[evidencias/Relatorio-Onda6-Visual-Escritorio-Vivo]]
  - [[evidencias/Relatorio-Onda7-Scorecard-Final]]
  - [[evidencias/Relatorio-Revalidacao-09-12-2026]]
- **Hub de Referências Técnicas:** [[Referencias/00-Referencias-MOC]]
  - [[Referencias/README-Raiz]]
  - [[Referencias/COMECE-AQUI]]
  - [[Referencias/README-AI-Agent]]
  - [[Referencias/README-Backend]]
  - [[Referencias/README-Frontend]]
  - [[Referencias/Copilot-Instructions]]
  - [[Referencias/GEMINI-Memory]]
  - [[Referencias/Skills-Cortex]]
  - [[Referencias/00-Indice-Exportacao-NotebookLM]]
  - [[Referencias/Aplicacao-Cortex-Lauren-Tan]]
  - [[Referencias/Catalogo-Links-Videos-Referencias]]
  - [[Referencias/Estudo-Lauren-Tan-Dune-pstack]]
  - [[Referencias/Qualidade-Software-Auditoria]]
- **Outras Notas Indexadas Automaticamente:**
  - [[live-validate-7.mjs]]
  - [[RAIO-X-12-DIAS]]
<!-- AUTO-SYNC:END -->
