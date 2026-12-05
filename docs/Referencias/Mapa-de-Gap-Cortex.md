---
data: "2026-12-05"
projeto: "Projeto Cortéx"
status: "dev"
fonte_original: "referencias/fragmentos/cortex-gap-map.md"
tags:
  - cortex/referencia
  - status/dev
---

# Mapa de Gap Cortéx (Referência Histórica)

Project: [[00-Cortex-Brain-MOC]] | Hub: [[Referencias/00-Referencias-MOC]]
Tags: #cortex/referencia #status/dev

> [!info] Espelho Sincronizado Automaticamente
> Fonte canônica fora de `docs/`: `referencias/fragmentos/cortex-gap-map.md`. Atualize este espelho com `node scripts/sync-obsidian-vault.mjs`.

---

# 🧠 Cortéx — Mapa de Gap & Plano Incremental
**Relatório Técnico · Etapa 1 — Somente Leitura**  
Branch `dev` inspecionada em 26/11/2026 · 0 alterações feitas

---

## 1. Mapa de Gap por Camada

### 1.1 Prisma / PostgreSQL

| Tabela / Enum | Status | Observação |
|---|---|---|
| `Account` | ✅ Existe | UUID, roles, sessão, disponibilidade de suporte |
| `AccountRole` (enum `Role`) | ✅ Existe | roles: `student guardian teacher admin support supervisor coordinator director` |
| `Student` | ✅ Existe | Vinculado a `Account` via `accountId` nullable |
| `Enrollment` | ✅ Existe | Aluno ↔ `SchoolClass` com flag `active` |
| `Teaching` | ✅ Existe | Professor ↔ `SchoolClass` |
| `SchoolClass` | ✅ Existe | `id`, `name`, `period` — **serve de âncora para `classId`** |
| `AgendaEvent` | ✅ Existe | Por `classId`, com `startsAt/endsAt` |
| `Communication` | ✅ Existe | Comunicado com `classes[]`, `title`, `message`, `author` |
| `Ticket` / `TicketEntry` / `TicketCycle` | ✅ Existe | Sistema de chamados completo com SLA, escalada e distribuição |
| `SupportTeam` / `TeamMember` | ✅ Existe | Equipes de suporte |
| `Session` | ✅ Existe | Sessão com `tokenHash`, `csrfHash`, expiração |
| **`Subject`** | ❌ Não existe | Tabela de **disciplinas** ainda não criada — sem `subjectId` |
| **`TeacherQuestion`** | ❌ Não existe | Perguntas da turma dirigidas ao professor |
| **`TeacherQuestionReply`** | ❌ Não existe | Resposta docente ao feed de perguntas |
| **`LessonDraft`** | ❌ Não existe | Rascunho estruturado de plano de aula (`status`: rascunho → publicado) |
| **`RagDocumentChunk`** | ❌ Não existe | Trechos indexados por disciplina (pgvector) para RAG |
| **`LearningGap`** | ❌ Não existe | Lacunas: `duvida_recorrente`, `tentativa_cola`, `erro_conceitual` |
| **`ClassDiagnosis`** | ❌ Não existe | Snapshots de diagnóstico da turma por disciplina |
| **`NotebookLMLink`** | ❌ Não existe | Link externo do NotebookLM por disciplina/turma (pode ser campo em `Subject`) |

> [!IMPORTANT]
> O schema **não tem nenhum conceito de "disciplina" (`Subject`)**. Toda a visão do professor — Dashboard e Painel de IA — está ancorada em `subjectId`, que ainda não existe. Essa é a fundação crítica da Etapa 2.

---

### 1.2 Backend NestJS (`backend/src/`)

| Arquivo / Controller | Status | Rotas existentes |
|---|---|---|
| `auth.ts` → `AuthController` | ✅ Existe | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` |
| `school.ts` → `SchoolController` | ✅ Existe | `GET /api/students`, `GET /api/students/:id/agenda`, `GET /api/classes`, `GET /api/classes/:id/agenda`, `POST /api/classes/:id/agenda` |
| `communications.ts` → `CommunicationsController` | ✅ Existe | `GET/POST /api/classes/:id/communications`, `GET /api/students/:id/communications` |
| `tickets.ts` → `TicketsController` | ✅ Existe | `GET /api/tickets`, `GET /api/tickets/:id`, `POST /api/tickets`, `POST /api/tickets/:id/actions`, `POST /api/tickets/:id/rating` |
| `operations.ts` → `OperationsController` | ✅ Existe | `GET/POST /api/operations/availability`, `GET /api/operations/metrics` |
| `teams.ts` → `TeamsController` / `ServiceController` | ✅ Existe | `GET/POST /api/teams`, `GET /api/teams/accounts`, `POST /api/teams/:id/members`, `GET/POST /api/service` |
| `access.service.ts` → `AccessService` | ✅ Existe | Autorização de alunos, turmas e professores por `Teaching` |
| **`subjects.ts`** | ❌ Não existe | Rotas de disciplinas (CRUD vinculado a `SchoolClass`) |
| **`questions.ts`** | ❌ Não existe | Feed de perguntas da turma ao professor |
| **`lesson-drafts.ts`** | ❌ Não existe | Plano de aula com trava de revisão humana |
| **`ai-bridge.ts`** | ❌ Não existe | Proxy/bridge NestJS → Python ADK (porta 8000) |
| **`rag-ingest.ts`** | ❌ Não existe | Ingestão de PDF/TXT/MD, chunking, upsert em `RagDocumentChunk` |
| **`learning-gaps.ts`** | ❌ Não existe | CRUD de lacunas (`LearningGap`) por `subjectId` |

---

### 1.3 Frontend React (`frontend/src/`)

| Arquivo / Componente | Status | O que faz |
|---|---|---|
| `App.tsx` | ✅ Existe (1 329 linhas) | Landing page + demo portal (perfis fictícios: aluno, responsável, professor, admin, suporte) |
| `ConnectedPortal.tsx` | ✅ Existe | Portal autenticado — seções: `agenda`, `communications`, `support`, `metrics`, `service` |
| `Communications.tsx` | ✅ Existe | Comunicados por turma (`classId`), com publicação professor |
| `Tickets.tsx` | ✅ Existe | Atendimento (chamados), com ações reply/claim/resolve |
| `Operations.tsx` | ✅ Existe | Indicadores de SLA (somente para support/admin) |
| `ServiceDesk.tsx` | ✅ Existe | Mesa de serviço (escalada, decisão, transferência) |
| `Guide.tsx` | ✅ Existe | Guia do sistema |
| `api.ts` | ✅ Existe | Cliente HTTP + tipagem de `User` |
| **`TeacherDashboard.tsx`** | ❌ Não existe | Aba 1: indicadores de perguntas, card NotebookLM, feed Q&A, gerador de plano de aula |
| **`AiPanel.tsx`** | ❌ Não existe | Aba 2: upload de conteúdo, diagnóstico, lacunas, chat docente com citações |
| **`SubjectSelector`** (componente) | ❌ Não existe | Seletor de disciplina (`subjectId`) presente no nav do professor |
| **`LessonDraftFlow`** (componente) | ❌ Não existe | Formulário Rascunho → Revisão → Publicar (mesmo padrão do `CreateCommunication` em `App.tsx`) |

> [!NOTE]
> O `ConnectedPortal.tsx` já tem o padrão de `section` state com tabs (`agenda`, `communications`, etc.). Basta adicionar `'teacher-dashboard' | 'ai-panel'` ao union type e renderizar condicionalmente — a estrutura de roteamento já suporta isso.

---

## 2. Desenho Modular da Evolução do `ai-agent/cortex_agent/`

### Estado atual
```
ai-agent/cortex_agent/
├── __init__.py          ← from . import agent
├── agent.py             ← root_agent + tutor_socratico (sem tools, sem acervo)
└── .env / .env.example  ← GOOGLE_API_KEY
```

### Alvo modular proposto

```
ai-agent/cortex_agent/
├── __init__.py
├── agent.py                          ← root_agent (orquestrador) — ATUALIZAR
│
├── subagents/
│   ├── __init__.py
│   ├── tutor_socratico.py            ← mover de agent.py — SEM ALTERAÇÃO DE LÓGICA
│   ├── acervo_agent.py               ← NOVO: consulta trechos por subjectId (pgvector)
│   ├── lacuna_agent.py               ← NOVO: registra/lista LearningGap por subjectId
│   ├── plano_aula_agent.py           ← NOVO: gera rascunho estruturado de plano de aula
│   └── diagnostico_agent.py          ← NOVO: diagnóstico da turma por subjectId
│
└── tools/
    ├── __init__.py
    ├── schemas.py                     ← NOVO: Pydantic models (inputs/outputs tipados)
    ├── acervo_tool.py                 ← NOVO: busca semântica em RagDocumentChunk
    ├── lacuna_tool.py                 ← NOVO: POST /api/learning-gaps (via NestJS)
    ├── diagnostico_tool.py            ← NOVO: GET /api/classes/:id/diagnosis
    └── nesjs_client.py                ← NOVO: httpx async client para a bridge NestJS
```

### Esquema Pydantic para as tools

```python
# tools/schemas.py
from pydantic import BaseModel, Field
from typing import Literal

class AcervoQuery(BaseModel):
    subject_id: str = Field(..., description="UUID da disciplina")
    query: str     = Field(..., description="Pergunta ou trecho para busca semântica")
    top_k: int     = Field(5, ge=1, le=20)

class AcervoChunk(BaseModel):
    chunk_id: str
    content: str
    source_file: str
    page: int | None
    score: float          # similaridade coseno

class LacunaInput(BaseModel):
    subject_id: str
    student_id: str
    gap_type: Literal["duvida_recorrente", "tentativa_cola", "erro_conceitual"]
    description: str

class PlanoAulaInput(BaseModel):
    subject_id: str
    class_id: str
    topic: str
    learning_objectives: list[str]
    duration_minutes: int = 50

class PlanoAulaRascunho(BaseModel):
    title: str
    objectives: list[str]
    structure: list[dict]   # [{phase, duration, activity, resources}]
    assessment: str
    status: Literal["rascunho"] = "rascunho"

class DiagnosticoInput(BaseModel):
    subject_id: str
    class_id: str
    period_days: int = 30
```

### Compatibilidade com `menu_cortex.bat`

O `iniciar-painel-ia.ps1` inicia: `adk.exe web --host 127.0.0.1 --port 8000 ` a partir de `ai-agent/` como working directory. O ADK descobre o pacote `cortex_agent` automaticamente via `__init__.py`. **Nenhuma alteração no `.bat` ou `.ps1` é necessária** — desde que `agent.py` continue exportando `root_agent` e `__init__.py` continue com `from . import agent`.

---

## 3. Contratos de Integração — NestJS (3001) ↔ Python ADK (8000)

### 3.1 Rotas novas no NestJS para o Frontend

#### Disciplinas (`subjects.ts`)
```
GET  /api/subjects                    → Subject[]  (filtradas por Teaching do professor)
POST /api/subjects                    → Subject    (admin/teacher)
GET  /api/classes/:classId/subjects   → Subject[]
```

**Payload `Subject`:**
```json
{
  "id": "uuid",
  "name": "Matemática",
  "classId": "uuid",
  "notebookLmUrl": "https://notebooklm.google.com/...",
  "createdAt": "ISO8601"
}
```

#### Perguntas da turma (`questions.ts`)
```
GET  /api/subjects/:subjectId/questions              → { items: TeacherQuestion[], total }
POST /api/subjects/:subjectId/questions              → TeacherQuestion (cria pergunta)
POST /api/subjects/:subjectId/questions/:id/reply    → TeacherQuestionReply (resposta docente)
```

**Payload `TeacherQuestion`:**
```json
{
  "id": "uuid",
  "subjectId": "uuid",
  "studentId": "uuid",
  "studentName": "Lucas",
  "text": "Por que a integral de e^x é ela mesma?",
  "status": "pending | answered",
  "reply": { "text": "...", "teacherName": "Marina", "repliedAt": "ISO8601" } | null,
  "createdAt": "ISO8601"
}
```

**Indicadores do Dashboard (query sobre `TeacherQuestion`):**
```
GET /api/subjects/:subjectId/questions/stats
→ { received: 42, pending: 8, answered: 34 }
```

#### Plano de aula (`lesson-drafts.ts`)
```
POST /api/subjects/:subjectId/lesson-drafts          → LessonDraft (status: rascunho)
GET  /api/subjects/:subjectId/lesson-drafts          → LessonDraft[]
GET  /api/subjects/:subjectId/lesson-drafts/:id      → LessonDraft
POST /api/subjects/:subjectId/lesson-drafts/:id/publish → LessonDraft (status: publicado)
```

**Payload `LessonDraft`:**
```json
{
  "id": "uuid",
  "subjectId": "uuid",
  "title": "Derivadas: regra da cadeia",
  "structure": [...],
  "status": "rascunho | publicado",
  "generatedByAi": true,
  "reviewedBy": "uuid | null",
  "publishedAt": "ISO8601 | null",
  "createdAt": "ISO8601"
}
```

> [!IMPORTANT]
> A rota `POST .../publish` **exige papel `teacher` ou `admin`** e grava `reviewedBy = req.principal.id` — essa é a trava de revisão humana obrigatória.

#### Ingestão RAG (`rag-ingest.ts`)
```
POST /api/subjects/:subjectId/ingest           → { jobId, chunks: number }
     Body: multipart/form-data { file?: File, text?: string }
GET  /api/subjects/:subjectId/chunks           → { items: RagChunkSummary[], total }
DELETE /api/subjects/:subjectId/chunks/:id     → { ok: true }
```

#### Lacunas (`learning-gaps.ts`)
```
GET  /api/subjects/:subjectId/gaps             → { items: LearningGap[], total }
POST /api/subjects/:subjectId/gaps             → LearningGap
```

**Payload `LearningGap`:**
```json
{
  "id": "uuid",
  "subjectId": "uuid",
  "studentId": "uuid",
  "gapType": "duvida_recorrente | tentativa_cola | erro_conceitual",
  "description": "Dificuldade com frações em equações do 2º grau",
  "detectedAt": "ISO8601",
  "detectedByAgent": "tutor_socratico"
}
```

#### Diagnóstico da turma
```
GET /api/subjects/:subjectId/diagnosis         → ClassDiagnosis
```

```json
{
  "subjectId": "uuid",
  "classId": "uuid",
  "period": "2026-10 a 2026-11",
  "topGaps": [
    { "gapType": "duvida_recorrente", "count": 12, "topic": "Frações" }
  ],
  "studentCount": 28,
  "questionsAnswered": 34,
  "generatedAt": "ISO8601"
}
```

---

### 3.2 Bridge NestJS → Python ADK (porta 8000)

O NestJS **não chama o ADK diretamente do frontend** — a bridge é interna, servidor-a-servidor:

```
Frontend (5173)
     │  REST
     ▼
NestJS (3001)   ──── POST http://127.0.0.1:8000/run ────▶  ADK (8000)
     │                      (server-side proxy)
     ▼
PostgreSQL (5432)
```

#### Endpoint de chat docente (Assistente da IA)
```
POST /api/ai/chat
Authorization: via cortex_session cookie (mesmo SessionGuard)
Body:
{
  "subjectId": "uuid",
  "classId": "uuid",
  "message": "Quais alunos têm mais dificuldade com frações?",
  "sessionId": "uuid"   ← ID de sessão ADK para continuidade
}
Response:
{
  "reply": "Baseado nos últimos 30 dias...",
  "citations": [
    { "chunkId": "uuid", "source": "apostila-mat-cap3.pdf", "page": 12, "excerpt": "..." }
  ],
  "sessionId": "uuid"
}
```

#### Endpoint de geração de plano de aula via IA
```
POST /api/ai/lesson-draft
Body:
{
  "subjectId": "uuid",
  "classId": "uuid",
  "topic": "Derivadas: regra da cadeia",
  "objectives": ["Compreender...", "Aplicar..."],
  "durationMinutes": 50
}
Response: LessonDraft (status: "rascunho", generatedByAi: true)
```

#### Payload ADK interno (NestJS → ADK porta 8000)
O ADK expõe `POST /run` (formato nativo do `adk web`):
```json
{
  "app_name": "cortex_agent",
  "user_id": "<accountId>",
  "session_id": "<sessionId>",
  "new_message": {
    "role": "user",
    "parts": [{ "text": "<prompt montado pelo NestJS>" }]
  }
}
```
O NestJS monta o prompt com contexto (`subjectId`, `classId`, histórico de lacunas) antes de repassar ao ADK — o frontend nunca fala diretamente com a porta 8000.

---

## 4. Plano Incremental — Sequência de Arquivos

```mermaid
flowchart TD
    A["Etapa A — Fundação\n(1 migração + 2 arquivos)"] --> B
    B["Etapa B — Backend Disciplinas\n(subjects.ts + access.service atualizado)"] --> C
    C["Etapa C — Backend Q&A + Plano de Aula\n(questions.ts + lesson-drafts.ts)"] --> D
    D["Etapa D — Frontend Professor Aba 1\n(TeacherDashboard.tsx + SubjectSelector)"] --> E
    E["Etapa E — RAG + Lacunas\n(rag-ingest.ts + learning-gaps.ts + migração pgvector)"] --> F
    F["Etapa F — AI Agent Modular\n(subagents/ + tools/ + schemas.py)"] --> G
    G["Etapa G — Bridge NestJS↔ADK\n(ai-bridge.ts no AppModule)"] --> H
    H["Etapa H — Frontend Professor Aba 2\n(AiPanel.tsx + LessonDraftFlow)"]
```

### Ordem atômica de arquivos

| # | Arquivo(s) a criar/editar | Escopo | Dependência |
|---|---|---|---|
| **A1** | `backend/prisma/migrations/YYYYMMDD_subjects/migration.sql` | Tabela `Subject` com `notebookLmUrl` nullable | — |
| **A2** | `backend/prisma/schema.prisma` | Adicionar model `Subject`, `TeacherQuestion`, `TeacherQuestionReply`, `LessonDraft` | A1 |
| **A3** | `backend/prisma/migrations/YYYYMMDD_teacher_qa/migration.sql` | Tabelas Q&A e plano de aula | A2 |
| **B1** | `backend/src/subjects.ts` | `SubjectsController` (CRUD + `notebookLmUrl`) | A2 |
| **B2** | `backend/src/app.ts` | Registrar `SubjectsController` no `@Module` | B1 |
| **C1** | `backend/src/questions.ts` | `QuestionsController` (feed + stats) | A3 |
| **C2** | `backend/src/lesson-drafts.ts` | `LessonDraftsController` (rascunho + publish com trava) | A3 |
| **C3** | `backend/src/app.ts` | Registrar Q&A e LessonDrafts | C1, C2 |
| **D1** | `frontend/src/TeacherDashboard.tsx` | Aba 1: indicadores, card NotebookLM, feed Q&A, botão gerar plano | B1, C1, C2 |
| **D2** | `frontend/src/ConnectedPortal.tsx` | Adicionar `'teacher-dashboard'` ao section state; renderizar `<TeacherDashboard>` | D1 |
| **E1** | `backend/prisma/schema.prisma` | Adicionar `RagDocumentChunk` (com `@@index` para pgvector futuramente), `LearningGap`, `ClassDiagnosis` | A2 |
| **E2** | `backend/prisma/migrations/YYYYMMDD_rag/migration.sql` | Tabelas RAG + pgvector extension + `CREATE INDEX` HNSW | E1 |
| **E3** | `backend/src/rag-ingest.ts` | Upload + chunking + upsert | E2 |
| **E4** | `backend/src/learning-gaps.ts` | CRUD de lacunas | E2 |
| **E5** | `backend/src/app.ts` | Registrar RAG e Gaps | E3, E4 |
| **F1** | `ai-agent/cortex_agent/tools/schemas.py` | Pydantic models | — |
| **F2** | `ai-agent/cortex_agent/tools/nestjs_client.py` | httpx async client → NestJS 3001 | F1 |
| **F3** | `ai-agent/cortex_agent/tools/acervo_tool.py` | Busca semântica via NestJS | F2 |
| **F4** | `ai-agent/cortex_agent/tools/lacuna_tool.py` | POST gap via NestJS | F2 |
| **F5** | `ai-agent/cortex_agent/tools/diagnostico_tool.py` | GET diagnosis via NestJS | F2 |
| **F6** | `ai-agent/cortex_agent/subagents/acervo_agent.py` | Subagente com `acervo_tool` | F3 |
| **F7** | `ai-agent/cortex_agent/subagents/lacuna_agent.py` | Subagente com `lacuna_tool` | F4 |
| **F8** | `ai-agent/cortex_agent/subagents/plano_aula_agent.py` | Subagente gerador de rascunho | F1 |
| **F9** | `ai-agent/cortex_agent/subagents/diagnostico_agent.py` | Subagente diagnóstico | F5 |
| **F10** | `ai-agent/cortex_agent/agent.py` | Atualizar `root_agent` para incluir novos sub_agents[] | F6–F9 |
| **F11** | `ai-agent/requirements.txt` | Adicionar `httpx`, `psycopg[binary]`, `pgvector` | — |
| **G1** | `backend/src/ai-bridge.ts` | `AiBridgeController` proxy → ADK porta 8000 | F10, E5 |
| **G2** | `backend/src/app.ts` | Registrar bridge | G1 |
| **H1** | `frontend/src/AiPanel.tsx` | Aba 2: upload, diagnóstico, lacunas, chat com citações | G2 |
| **H2** | `frontend/src/ConnectedPortal.tsx` | Adicionar `'ai-panel'` ao section state | H1 |

---

## 5. Pedido Explícito de Autorização

> [!CAUTION]
> **Nenhum arquivo foi alterado.** O Source Control do VS Code deve mostrar **0 alterações pendentes**.

Antes de qualquer escrita, preciso da sua resposta a estas perguntas:

1. **Autoriza iniciar pela Etapa A** (criação do model `Subject` no `schema.prisma` e migração)?
   - Ou prefere começar por outra etapa?

2. **`Subject` deve ser independente ou vinculado a `Teaching`?**
   - Proposta: `Subject` tem `classId` (FK para `SchoolClass`) e o professor vê só as disciplinas das turmas em que tem `Teaching` ativo.

3. **NotebookLM**: o link externo fica como campo `notebookLmUrl String?` em `Subject` (editável pelo professor) — confirma esse design?

4. **Autenticação do ADK bridge**: o NestJS chamará o ADK com um service token interno (variável `ADK_INTERNAL_SECRET` no `.env`) ou confia na mesma sessão do usuário repassada como header? 

5. **pgvector**: o banco local já tem a extensão instalada? (`CREATE EXTENSION vector;`) — ou incluo o passo de instalação no plano?

**Responda com "autorizado — etapa A" para eu iniciar, ou ajuste os pontos acima.**
