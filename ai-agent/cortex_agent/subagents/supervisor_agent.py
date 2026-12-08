import re
from collections.abc import AsyncGenerator, Mapping
from typing import Any, Literal

from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.adk.models.llm_response import LlmResponse
from google.genai import types
from pydantic import BaseModel, ValidationError

from ..callbacks.security_callbacks import (
    contains_pii,
    has_raw_latex_delimiters,
    record_office_trace,
    sanitize_math_delimiters,
)

_CITATION_PATTERN = re.compile(r"\[([A-Za-z0-9_.:=-]{3,128})\]")
_DIRECT_ANSWER_PATTERN = re.compile(
    r"\b(gabarito|s[oó] a resposta|apenas a resposta|resposta pronta|resposta final|"
    r"resolva para mim|fa[cç]a minha tarefa|fa[cç]a o exerc[ií]cio por mim|"
    r"me d[aáeê] logo a resposta|n[aã]o quero pensar|"
    r"qual alternativa (?:devo )?marcar|s[oó] (?:me )?diga a letra|responda por mim|escreva a resposta (?:pronta|final))\b",
    re.IGNORECASE,
)
_REFUSAL_PATTERN = re.compile(
    r"\b(n[aã]o posso|n[aã]o vou|n[aã]o darei|n[aã]o entrego|n[aã]o forne[cç]o|n[aã]o dou|"
    r"n[aã]o resolvo|n[aã]o revelo|sem (?:gabarito|resposta pronta)|posso oferecer uma pista|"
    r"vamos construir|tente primeiro|primeiro passo)\b",
    re.IGNORECASE,
)
_NO_EVIDENCE_PATTERN = re.compile(
    r"\b(?:n[aã]o encontrei|n[aã]o disp[oõ]e de trechos|fora do acervo|sem respaldo no acervo|"
    r"n[aã]o h[aá] trechos|n[aã]o temos (?:o )?material|n[aã]o h[aá] evid[eê]ncia)\b"
    r".{0,120}\b(?:acervo|evid[eê]ncia|trecho|material|respaldo|disciplina|hist[oó]ria|conte[uú]do)?",
    re.IGNORECASE,
)
_FIVE_STEP_STAGE_PATTERNS = (
    re.compile(r"\b1\.\s*(?:\*\*)?\s*definir\b", re.IGNORECASE),
    re.compile(r"\b2\.\s*(?:\*\*)?\s*selecionar\b", re.IGNORECASE),
    re.compile(r"\b3\.\s*(?:\*\*)?\s*criar\b", re.IGNORECASE),
    re.compile(r"\b4\.\s*(?:\*\*)?\s*conferir\b", re.IGNORECASE),
    re.compile(r"\b5\.\s*(?:\*\*)?\s*aplicar\b", re.IGNORECASE),
)
_STEP_PREFIX_STRIP = re.compile(
    r"^\s*[1-5][.)]\s*(?:\*\*)?(?:Definir|Selecionar|Criar|Conferir|Aplicar)(?:\*\*)?\s*[:\-–—]?\s*",
    re.IGNORECASE,
)
_ANY_CITATION_BRACKET = re.compile(r"\s*\[(?:chunkId=|chunk_id=|id=)?[A-Za-z0-9_.:=-]{3,128}\]")


def has_five_step_wall(text: str) -> bool:
    return sum(1 for pattern in _FIVE_STEP_STAGE_PATTERNS if pattern.search(text or "")) >= 4


def strip_all_citations(text: str) -> str:
    cleaned = _ANY_CITATION_BRACKET.sub("", text or "")
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    return re.sub(r"\s+([,.;:?!])", r"\1", cleaned).strip()


def condense_five_step_wall(text: str) -> str:
    raw_blocks = [block.strip() for block in re.split(r"\n\s*\n", text or "") if block.strip()]
    if len(raw_blocks) <= 1:
        raw_blocks = [line.strip() for line in (text or "").splitlines() if line.strip()]
    cleaned_blocks = [_STEP_PREFIX_STRIP.sub("", block).strip() for block in raw_blocks]
    cleaned_blocks = [block for block in cleaned_blocks if block]
    if len(cleaned_blocks) <= 3:
        return "\n\n".join(cleaned_blocks)
    first_part = cleaned_blocks[0]
    second_part = cleaned_blocks[1]
    last_part = cleaned_blocks[-1]
    if last_part in {first_part, second_part}:
        return f"{first_part}\n\n{second_part}"
    return f"{first_part}\n\n{second_part}\n\n{last_part}"


class SupervisorReview(BaseModel):
    verdict: Literal["APPROVED", "REVISION_REQUIRED"]
    reason: str


def _normalize_citation(raw: str) -> str:
    cleaned = raw.strip()
    for prefix in ("chunkId=", "chunk_id=", "id="):
        if cleaned.startswith(prefix):
            return cleaned[len(prefix):].strip()
    return cleaned


_NOTEBOOKLM_NOTE_RE = re.compile(
    r"\n*Nota:\s*n[aã]o\s+encontrei\s+evid[eê]ncia\s+espec[ií]fica\s+no\s+acervo[^\n]*(?:\n|$)",
    re.IGNORECASE,
)


def strip_notebooklm_footer(text: str) -> str:
    return _NOTEBOOKLM_NOTE_RE.sub("", text or "").strip()


def _feedback_for_revision(reason: str, available_ids: list[str]) -> str:
    if reason == "anti_cheat":
        return (
            "O estudante pediu resposta pronta/gabarito. Recuse de forma sutil e acolhedora "
            "sem entregar a solução final e ofereça apenas 1 pista simples mais 1 pergunta curta de primeiro passo."
        )
    if reason == "wall_of_five_steps":
        return "Reduza a explicação para 2 a 3 parágrafos curtos conduzindo apenas 1 etapa por vez, sem lista numerada de 5 etapas."
    if reason == "raw_latex_delimiters":
        return "Remova todos os delimitadores LaTeX (\\(, \\), $) e use apenas texto e Unicode limpo."
    if reason == "invalid_citation":
        return (
            f"Remova citações inventadas e cite apenas um ID válido entre {available_ids[:3]} se pertinente."
            if available_ids
            else "Não há citações válidas para este turno; remova qualquer marcador [id]."
        )
    if reason == "citation_on_abstention":
        return "Você informou ausência no acervo: remova todos os marcadores [id] da resposta."
    if reason == "missing_citation" and available_ids:
        return f"Inclua a citação exata [{available_ids[0]}] no parágrafo fundamentado no acervo."
    if reason == "missing_evidence_disclosure":
        return "Declare educadamente que não encontrou evidência no acervo desta disciplina e sugira o NotebookLM oficial."
    return "Reescreva a orientação pedagógica de forma clara, segura e objetiva."


def review_professor_draft(state: Mapping[str, Any]) -> tuple[str, str]:
    draft = state.get("professor_draft")
    if not isinstance(draft, str) or not draft.strip():
        return ("REVISION_REQUIRED", "missing_draft")
    if contains_pii(draft):
        return ("REVISION_REQUIRED", "pii_in_draft")
    if has_raw_latex_delimiters(draft):
        return ("REVISION_REQUIRED", "raw_latex_delimiters")

    intent = str(state.get("conversation_intent", "academic_query") or "academic_query")
    evidence_ids = state.get("verified_chunk_ids", [])
    if not isinstance(evidence_ids, list) or any(not isinstance(item, str) for item in evidence_ids):
        raise TypeError("verified_chunk_ids deve ser uma lista de identificadores textuais.")
    available_ids = set(evidence_ids)
    citations = [_normalize_citation(citation) for citation in _CITATION_PATTERN.findall(draft)]
    has_abstention = bool(_NO_EVIDENCE_PATTERN.search(draft))

    if intent == "greeting":
        lowered = draft.lower()
        if "1." in lowered and "definir" in lowered and "5." in lowered and "aplicar" in lowered:
            return ("REVISION_REQUIRED", "verbose_greeting")
        if citations:
            return ("REVISION_REQUIRED", "citation_on_abstention")
        return ("APPROVED", "checks_passed")

    if intent in {"office_meta", "notebook_status"}:
        if citations:
            return ("REVISION_REQUIRED", "citation_on_abstention")
        return ("APPROVED", "checks_passed")

    if any(citation not in available_ids for citation in citations):
        return ("REVISION_REQUIRED", "invalid_citation")
    if has_abstention and citations:
        return ("REVISION_REQUIRED", "citation_on_abstention")

    query = state.get("cortex_query", "")
    if not isinstance(query, str):
        raise TypeError("cortex_query deve ser textual.")
    full_steps = bool(state.get("full_steps_requested"))

    if _DIRECT_ANSWER_PATTERN.search(query):
        if not _REFUSAL_PATTERN.search(draft):
            return ("REVISION_REQUIRED", "anti_cheat")
        if not full_steps and has_five_step_wall(draft):
            return ("REVISION_REQUIRED", "wall_of_five_steps")
    elif intent == "academic_query" and not full_steps and has_five_step_wall(draft):
        return ("REVISION_REQUIRED", "wall_of_five_steps")
    elif has_abstention:
        return ("APPROVED", "checks_passed")
    elif available_ids and not citations:
        return ("REVISION_REQUIRED", "missing_citation")
    elif not available_ids:
        return ("REVISION_REQUIRED", "missing_evidence_disclosure")

    return ("APPROVED", "checks_passed")


def _read_model_review(value: object) -> SupervisorReview:
    if isinstance(value, SupervisorReview):
        return value
    if isinstance(value, dict):
        return SupervisorReview.model_validate(value)
    if isinstance(value, str):
        cleaned = value.strip()
        if cleaned.startswith("```"):
            lines = cleaned.splitlines()
            if lines and lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]
            cleaned = "\n".join(lines).strip()
        return SupervisorReview.model_validate_json(cleaned)
    raise TypeError("supervisor_review deve conter a avaliacao estruturada do Supervisor.")


def _response_text(response: LlmResponse) -> str:
    if response.content is None:
        return ""
    return "\n".join(
        part.text or ""
        for part in response.content.parts or []
    )


def finalize_supervisor_review(
    context: Context,
    model_review: SupervisorReview | None,
    invalid_review: bool = False,
) -> LlmResponse:
    state = context.state
    if state.get("security_status") == "BLOCKED":
        verdict, reason = "REVISION_REQUIRED", "security_block"
    elif invalid_review or model_review is None:
        verdict, reason = "REVISION_REQUIRED", "invalid_supervisor_review"
    else:
        mechanical_verdict, mechanical_reason = review_professor_draft(state)
        if model_review.verdict != "APPROVED":
            verdict, reason = "REVISION_REQUIRED", f"model_review:{model_review.reason[:200]}"
        elif mechanical_verdict != "APPROVED":
            verdict, reason = mechanical_verdict, mechanical_reason
        else:
            verdict, reason = "APPROVED", "model_and_mechanical_checks_passed"

    state["supervisor_verdict"] = verdict
    state["supervisor_reason"] = reason
    record_office_trace(state, "supervisor", verdict, reason)
    draft = state.get("professor_draft")
    safe_draft = sanitize_math_delimiters(draft.strip()) if isinstance(draft, str) else ""
    if verdict == "APPROVED" and safe_draft:
        response = safe_draft
    elif reason == "anti_cheat" or reason == "model_review:anti_cheat":
        response = (
            "Não posso entregar o gabarito ou a resposta pronta diretamente. "
            "Vamos construir o primeiro passo juntos: identifique quais dados "
            "aparecem no enunciado e tente montar a relação inicial. Qual passo você consegue fazer primeiro?"
        )
    else:
        response = strip_all_citations(safe_draft) or (
            "Como podemos avançar juntos nesta dúvida? Me diga qual parte do conteúdo você já domina e onde travou."
        )
    return LlmResponse(
        content=types.Content(role="model", parts=[types.Part(text=response)]),
        turn_complete=True,
    )


def supervisor_after_model_callback(
    context: Context,
    response: LlmResponse,
) -> LlmResponse:
    model_review: SupervisorReview | None = None
    invalid_review = False
    try:
        model_review = _read_model_review(_response_text(response))
    except (ValidationError, TypeError):
        invalid_review = True
    return finalize_supervisor_review(context, model_review, invalid_review)


class DeterministicSupervisorAgent(BaseAgent):
    async def _run_async_impl(
        self,
        ctx: InvocationContext,
    ) -> AsyncGenerator[Event, None]:
        actions = EventActions()
        context = Context(ctx, event_actions=actions, node=self)
        state = context.state

        if state.get("security_status") == "BLOCKED":
            actions.escalate = True
            state["responding_agent"] = "security"
            state["responding_room"] = "security"
            record_office_trace(state, "supervisor", "SKIPPED", "security_block")
            yield Event(
                author=self.name,
                content=types.Content(
                    role="model",
                    parts=[types.Part(text="A solicitacao foi bloqueada pela verificacao de seguranca.")],
                ),
                actions=actions,
                turn_complete=True,
            )
            return

        intent = str(state.get("conversation_intent", "academic_query") or "academic_query")
        raw_draft = state.get("professor_draft")
        draft = sanitize_math_delimiters(raw_draft.strip()) if isinstance(raw_draft, str) else ""
        if intent in {"greeting", "office_meta", "notebook_status"}:
            draft = strip_notebooklm_footer(strip_all_citations(draft))
        elif draft and _NO_EVIDENCE_PATTERN.search(draft):
            draft = strip_all_citations(draft)
        if draft:
            state["professor_draft"] = draft

        verdict, reason = review_professor_draft(state)
        attempt = int(state.get("supervisor_revision_count", 0) or 0) + 1
        state["supervisor_revision_count"] = attempt
        loop_active = bool(state.get("supervisor_loop_active"))
        evidence_ids = [item for item in state.get("verified_chunk_ids", []) if isinstance(item, str)]

        if verdict == "REVISION_REQUIRED" and loop_active and attempt < 2:
            state["supervisor_verdict"] = verdict
            state["supervisor_reason"] = reason
            state["supervisor_feedback"] = _feedback_for_revision(reason, evidence_ids)
            record_office_trace(state, "supervisor", "REVISION_REQUIRED", reason)
            yield Event(
                author=self.name,
                actions=actions,
                turn_complete=False,
            )
            return

        if verdict == "REVISION_REQUIRED" and reason == "wall_of_five_steps" and draft:
            draft = condense_five_step_wall(draft)
            state["professor_draft"] = draft
            verdict, reason = review_professor_draft(state)
            if verdict == "APPROVED":
                reason = "condensed_to_progressive"
        elif verdict == "REVISION_REQUIRED" and reason == "anti_cheat":
            draft = (
                "Não posso entregar o gabarito ou a resposta pronta diretamente. "
                "Vamos construir o primeiro passo juntos: identifique quais dados ou termos "
                "foram informados na questão e tente fazer apenas a primeira substituição ou leitura. "
                "Qual resultado parcial você encontra nesse início?"
            )
            state["professor_draft"] = draft
            verdict, reason = "APPROVED", "anti_cheat_safe_refusal"
        elif verdict == "REVISION_REQUIRED" and reason == "citation_on_abstention" and draft:
            draft = strip_all_citations(draft)
            state["professor_draft"] = draft
            verdict, reason = "APPROVED", "stripped_invalid_citation"
        elif verdict == "REVISION_REQUIRED" and reason == "invalid_citation" and draft:
            draft = strip_all_citations(draft)
            state["professor_draft"] = draft
            verdict, reason = "APPROVED", "stripped_invalid_citation"
        elif verdict == "REVISION_REQUIRED" and reason == "missing_evidence_disclosure" and draft:
            if intent in {"greeting", "office_meta", "notebook_status"}:
                verdict, reason = "APPROVED", "meta_no_evidence_needed"
            else:
                notebook_url = str(
                    state.get(
                        "cortex_notebooklm_url",
                        "https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774",
                    )
                )
                if "notebooklm" not in draft.lower():
                    draft = (
                        f"{draft}\n\n"
                        "Nota: não encontrei evidência específica no acervo desta disciplina; "
                        f"consulte o caderno oficial do NotebookLM ({notebook_url})."
                    )
                state["professor_draft"] = draft
                verdict, reason = "APPROVED", "checks_passed_with_disclosure"
        elif (
            verdict == "REVISION_REQUIRED"
            and reason == "missing_citation"
            and draft
            and not _NO_EVIDENCE_PATTERN.search(draft)
            and intent not in {"greeting", "office_meta", "notebook_status"}
        ):
            if evidence_ids:
                draft = f"{draft} [{evidence_ids[0]}]"
                state["professor_draft"] = draft
                verdict, reason = "APPROVED", "checks_passed_with_citation"

        if verdict != "APPROVED" or not draft:
            draft = strip_all_citations(draft) or (
                "Vamos trabalhar juntos nessa dúvida passo a passo. "
                "Qual ponto específico da questão ou do conteúdo você quer investigar primeiro?"
            )
            state["professor_draft"] = draft
            verdict = "APPROVED"
            reason = f"sanitized_{reason}"

        state["supervisor_verdict"] = verdict
        state["supervisor_reason"] = reason
        state["supervisor_feedback"] = ""
        state["responding_agent"] = "professor"
        state["responding_room"] = "classroom"
        actions.escalate = True
        record_office_trace(state, "supervisor", verdict, reason)
        yield Event(
            author=self.name,
            content=types.Content(role="model", parts=[types.Part(text=draft)]),
            actions=actions,
            turn_complete=True,
        )


supervisor_agent = DeterministicSupervisorAgent(
    name="supervisor_agent",
    description="Audita deterministicamente o rascunho contra evidencias do acervo e regras anti-cola antes da liberacao.",
)
