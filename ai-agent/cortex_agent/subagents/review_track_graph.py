import asyncio
import re
from collections.abc import AsyncGenerator, Awaitable, Callable
from typing import Any, Literal

from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.genai import types
from pydantic import BaseModel, Field

from ..callbacks.security_callbacks import has_foreign_language_drift, record_office_trace
from ..tools.nestjs_client import get_student_review_context, save_student_review_track
from ..tools.schemas import StudentAgentScope

MAX_REVIEW_ITERATIONS = 2
DEFAULT_PLANNER_TIMEOUT_SECONDS = 25.0

_CITATION_BRACKET_RE = re.compile(r"\[(?:chunkId=|chunk_id=|id=)?([A-Za-z0-9_.:=-]{6,128})\]")
_UUID_RE = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.IGNORECASE)
_SENSITIVE_LABEL_RE = re.compile(
    r"\b(?:tentativa_cola|erro_conceitual|duvida_recorrente|gabarito\s+pronto|gabarito\s+completo|cola\s+detectada)\b",
    re.IGNORECASE,
)
_DIRECT_ANSWER_LEAK_RE = re.compile(
    r"\b(?:resposta\s+final\s*:|gabarito\s*:|a\s+alternativa\s+correta\s+[eé]|marque\s+a\s+letra|copie\s+esta\s+resposta)\b",
    re.IGNORECASE,
)


class ReviewAuditResult(BaseModel):
    approved: bool = False
    reasons: list[str] = Field(default_factory=list)


class ReviewTrackState(BaseModel):
    student_id: str
    class_id: str
    subject_id: str
    user_id: str
    subject_name: str = ""
    target_topic: str = ""
    gap_ids: list[str] = Field(default_factory=list)
    consolidated_topics: list[dict[str, Any]] = Field(default_factory=list)
    allowed_chunk_ids: list[str] = Field(default_factory=list)
    curated_chunks: list[dict[str, Any]] = Field(default_factory=list)
    iteration: int = 0
    draft_track: dict[str, Any] | None = None
    audit_result: ReviewAuditResult = Field(default_factory=ReviewAuditResult)
    final_status: Literal["PENDING", "NO_GAPS", "READY", "FALLBACK_DETERMINISTIC"] = "PENDING"
    persisted_record: dict[str, Any] | None = None


PlannerFn = Callable[[ReviewTrackState], Awaitable[dict[str, Any]]]
FetchContextFn = Callable[[StudentAgentScope], Awaitable[dict[str, Any]]]
SaveTrackFn = Callable[[StudentAgentScope, dict[str, Any]], Awaitable[dict[str, Any]]]


async def node_diagnostician(
    state: ReviewTrackState,
    scope: StudentAgentScope,
    fetch_context_fn: FetchContextFn = get_student_review_context,
) -> ReviewTrackState:
    context = await fetch_context_fn(scope)
    topics = context.get("consolidatedTopics") or []
    state.subject_name = str(context.get("subjectName") or state.subject_name or "")
    state.consolidated_topics = [item for item in topics if isinstance(item, dict)]
    state.allowed_chunk_ids = [str(cid) for cid in (context.get("allowedChunkIds") or []) if cid]
    raw_chunks = [item for item in (context.get("chunks") or []) if isinstance(item, dict)]
    state.curated_chunks = raw_chunks

    if not state.consolidated_topics:
        state.final_status = "NO_GAPS"
        return state

    priority = state.consolidated_topics[0]
    state.target_topic = str(priority.get("topic") or context.get("primaryTopic") or state.subject_name or "Revisão")
    state.gap_ids = [str(gid) for gid in (priority.get("gapIds") or []) if gid]
    return state


def node_rag_curator(state: ReviewTrackState) -> ReviewTrackState:
    allowed = set(state.allowed_chunk_ids)
    state.curated_chunks = [
        chunk for chunk in state.curated_chunks
        if str(chunk.get("id") or "") in allowed
    ]
    return state


async def _default_grounded_planner(state: ReviewTrackState) -> dict[str, Any]:
    chunks = state.curated_chunks
    first = chunks[0] if chunks else None
    second = chunks[1] if len(chunks) > 1 else first
    first_id = str(first["id"]) if first else ""
    second_id = str(second["id"]) if second else first_id
    topic = state.target_topic or state.subject_name or "este tema"
    first_title = str(first.get("title") or topic) if first else topic
    second_title = str(second.get("title") or topic) if second else topic
    return {
        "summary": f"Micro-trilha de revisão guiada em 3 passos sobre {topic}.",
        "sourceMode": "deterministic_no_ai",
        "modelUsed": "adk_review_planner",
        "steps": [
            {
                "step": 1,
                "title": f"Conceito-chave ancorado: {topic}",
                "instruction": (
                    f"Releia a ideia principal em \"{first_title}\" e explique com suas palavras o que ela define"
                    + (f" [{first_id}]." if first_id else ".")
                ),
                "chunkIds": [first_id] if first_id else [],
            },
            {
                "step": 2,
                "title": "Pergunta socrática guiada",
                "instruction": (
                    f"Olhando para \"{second_title}\", qual relação ou critério diferencia esse ponto dos demais temas da aula?"
                    + (f" [{second_id}]" if second_id else "")
                ),
                "chunkIds": [second_id] if second_id else [],
            },
            {
                "step": 3,
                "title": "Exercício curto de verificação",
                "instruction": (
                    f"Escreva em 2 frases um exemplo ou explicação própria sobre {topic} sem consultar resposta pronta."
                ),
                "chunkIds": [cid for cid in dict.fromkeys([first_id, second_id]) if cid],
            },
        ],
    }


async def node_tutor_planner(
    state: ReviewTrackState,
    planner_fn: PlannerFn | None = None,
) -> ReviewTrackState:
    fn = planner_fn or _default_grounded_planner
    state.draft_track = await fn(state)
    return state


def node_pedagogical_auditor(state: ReviewTrackState) -> ReviewTrackState:
    draft = state.draft_track
    reasons: list[str] = []
    allowed = set(state.allowed_chunk_ids)

    if not isinstance(draft, dict):
        state.audit_result = ReviewAuditResult(approved=False, reasons=["missing_draft"])
        return state

    steps = draft.get("steps")
    if not isinstance(steps, list) or len(steps) != 3:
        reasons.append("incomplete_three_step_track")
        steps = steps if isinstance(steps, list) else []

    text_fragments: list[str] = [str(draft.get("summary") or "")]
    for item in steps:
        if not isinstance(item, dict):
            reasons.append("invalid_step_structure")
            continue
        title = str(item.get("title") or "").strip()
        instruction = str(item.get("instruction") or "").strip()
        if not title or not instruction:
            reasons.append("empty_step_content")
        text_fragments.extend([title, instruction])

        step_chunk_ids = item.get("chunkIds")
        if isinstance(step_chunk_ids, list):
            for cid in step_chunk_ids:
                if str(cid) not in allowed:
                    reasons.append(f"citation_outside_allowed_chunks:{cid}")

    combined_text = "\n".join(text_fragments)

    for cited_id in _CITATION_BRACKET_RE.findall(combined_text):
        if cited_id not in allowed:
            reasons.append(f"citation_outside_allowed_chunks:{cited_id}")

    if _DIRECT_ANSWER_LEAK_RE.search(combined_text):
        reasons.append("direct_answer_leak")

    if _SENSITIVE_LABEL_RE.search(combined_text):
        reasons.append("internal_label_leak")

    for found_uuid in _UUID_RE.findall(combined_text):
        lower_uuid = found_uuid.lower()
        if lower_uuid not in {c.lower() for c in allowed}:
            reasons.append("foreign_id_leak")

    if has_foreign_language_drift(combined_text):
        reasons.append("foreign_language_drift")

    deduped_reasons = list(dict.fromkeys(reasons))
    state.audit_result = ReviewAuditResult(approved=not deduped_reasons, reasons=deduped_reasons)
    return state


def node_deterministic_fallback(state: ReviewTrackState) -> ReviewTrackState:
    chunks = state.curated_chunks
    first = chunks[0] if chunks else None
    second = chunks[1] if len(chunks) > 1 else first
    first_id = str(first["id"]) if first else ""
    second_id = str(second["id"]) if second else first_id
    topic = state.target_topic or state.subject_name or "o tema em revisão"
    first_title = str(first.get("title") or topic) if first else topic
    second_title = str(second.get("title") or topic) if second else topic

    state.draft_track = {
        "summary": f"Roteiro determinístico de revisão segura sobre {topic} ancorado nos trechos autorizados.",
        "sourceMode": "deterministic_no_ai",
        "modelUsed": "deterministic_review_fallback",
        "steps": [
            {
                "step": 1,
                "title": f"Conceito-chave: {topic}",
                "instruction": f"Releia os pontos centrais de \"{first_title}\" e anote o conceito principal com suas palavras.",
                "chunkIds": [first_id] if first_id else [],
            },
            {
                "step": 2,
                "title": "Pergunta socrática guiada",
                "instruction": f"A partir de \"{second_title}\", qual detalhe diferencia {topic} de outros conceitos já vistos em aula?",
                "chunkIds": [second_id] if second_id else [],
            },
            {
                "step": 3,
                "title": "Exercício curto de verificação",
                "instruction": f"Formule uma explicação curta (2 frases) aplicando {topic} em um exemplo concreto.",
                "chunkIds": [cid for cid in dict.fromkeys([first_id, second_id]) if cid],
            },
        ],
    }
    state.final_status = "FALLBACK_DETERMINISTIC"
    return state


async def node_persist_single_writer(
    state: ReviewTrackState,
    scope: StudentAgentScope,
    save_track_fn: SaveTrackFn = save_student_review_track,
) -> ReviewTrackState:
    draft = state.draft_track or {}
    payload = {
        "targetTopic": state.target_topic,
        "trackStatus": state.final_status,
        "allowedChunkIds": state.allowed_chunk_ids,
        "gapIds": state.gap_ids,
        "steps": draft.get("steps") or [],
        "summary": str(draft.get("summary") or f"Trilha de revisão sobre {state.target_topic}."),
        "sourceMode": str(draft.get("sourceMode") or "deterministic_no_ai"),
        "modelUsed": str(draft.get("modelUsed") or "deterministic"),
    }
    state.persisted_record = await save_track_fn(scope, payload)
    return state


async def run_review_track_graph(
    scope: StudentAgentScope,
    *,
    planner_fn: PlannerFn | None = None,
    fetch_context_fn: FetchContextFn = get_student_review_context,
    save_track_fn: SaveTrackFn = save_student_review_track,
    max_iterations: int = MAX_REVIEW_ITERATIONS,
    planner_timeout_seconds: float = DEFAULT_PLANNER_TIMEOUT_SECONDS,
) -> ReviewTrackState:
    state = ReviewTrackState(
        student_id=str(scope.student_id),
        class_id=str(scope.class_id),
        subject_id=str(scope.subject_id),
        user_id=str(scope.user_id),
    )
    # Nó 1 — Diagnosticador
    await node_diagnostician(state, scope, fetch_context_fn=fetch_context_fn)
    if state.final_status == "NO_GAPS":
        return state

    # Nó 2 — Curador RAG
    node_rag_curator(state)

    # Ciclo controlado: Nó 3 (Tutor Planejador) <-> Nó 4 (Auditor Pedagógico)
    while True:
        try:
            await asyncio.wait_for(
                node_tutor_planner(state, planner_fn=planner_fn),
                timeout=planner_timeout_seconds,
            )
        except Exception:
            state.audit_result = ReviewAuditResult(
                approved=False,
                reasons=["planner_error_or_timeout"],
            )
            node_deterministic_fallback(state)
            break

        node_pedagogical_auditor(state)
        if state.audit_result.approved:
            state.final_status = "READY"
            break
        if state.iteration < max_iterations:
            state.iteration += 1
            continue
        # Nó 4b — Fallback Determinístico
        node_deterministic_fallback(state)
        break

    # Nó 5 — Persistência Single Writer
    await node_persist_single_writer(state, scope, save_track_fn=save_track_fn)
    return state


def _sanitize_student_topic(topic: str) -> str:
    cleaned = _SENSITIVE_LABEL_RE.sub("estudo guiado", topic or "")
    cleaned = _UUID_RE.sub("", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -:;.,")
    return cleaned or "o tema em revisão"


def format_review_track_for_student(state: ReviewTrackState) -> str:
    if state.final_status == "NO_GAPS":
        subj = _sanitize_student_topic(state.subject_name) if state.subject_name else "esta disciplina"
        return (
            f"Ótima notícia! Você não tem pontos pendentes de revisão registrados em **{subj}** no momento. "
            "Qual tema da matéria você gostaria de explorar ou praticar agora?"
        )

    draft = state.draft_track or {}
    steps = draft.get("steps") or []
    safe_topic = _sanitize_student_topic(state.target_topic)
    lines = [
        f"Preparei sua **Trilha de Revisão Personalizada** em **{safe_topic}** (3 passos guiados):",
    ]
    for step in steps:
        if not isinstance(step, dict):
            continue
        num = step.get("step", "")
        title = str(step.get("title") or "").strip()
        instruction = _CITATION_BRACKET_RE.sub("", str(step.get("instruction") or "")).strip()
        instruction = _UUID_RE.sub("", instruction).strip()
        lines.append(f"**{num}. {title}** — {instruction}")
    lines.append("Por qual desses 3 passos você quer começar agora?")
    return "\n\n".join(lines)


class ReviewTrackAgent(BaseAgent):
    async def _run_async_impl(self, ctx: InvocationContext) -> AsyncGenerator[Event, None]:
        actions = EventActions()
        node_ctx = Context(ctx, event_actions=actions, node=self)
        try:
            scope = StudentAgentScope(
                user_id=str(ctx.session.state.get("cortex_user_id", "")),
                class_id=str(ctx.session.state.get("cortex_class_id", "")),
                subject_id=str(ctx.session.state.get("cortex_subject_id", "")),
                student_id=str(ctx.session.state.get("cortex_student_id", "")),
                query=str(ctx.session.state.get("cortex_query", "") or "revisão personalizada"),
            )
            record_office_trace(node_ctx.state, "customer", "LOADED", "review_track_diagnostician")
            state = await run_review_track_graph(scope)
            record_office_trace(
                node_ctx.state,
                "supervisor",
                "APPROVED",
                f"review_track:{state.final_status.lower()}",
            )
            text = format_review_track_for_student(state)
            node_ctx.state["review_track_status"] = state.final_status
            node_ctx.state["responding_agent"] = "professor"
            node_ctx.state["responding_room"] = "classroom"
        except Exception:
            record_office_trace(node_ctx.state, "supervisor", "FALLBACK", "review_track_unavailable")
            text = (
                "Não foi possível montar sua trilha de revisão agora. "
                "Me diga qual tema da disciplina você quer revisar primeiro e vamos passo a passo!"
            )

        yield Event(
            invocation_id=ctx.invocation_id,
            author=self.name,
            content=types.Content(role="model", parts=[types.Part(text=text)]),
            actions=actions,
            turn_complete=True,
        )


review_track_agent = ReviewTrackAgent(
    name="review_track_agent",
    description="Executa o grafo de estados da Trilha de Revisão Personalizada do estudante.",
)
