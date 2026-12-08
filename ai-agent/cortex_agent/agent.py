import logging
import re
import time
from contextlib import aclosing
from collections.abc import AsyncGenerator

from google.adk.agents import LoopAgent, SequentialAgent
from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.agents.llm_agent import Agent
from google.adk.events import Event
from google.adk.events.event_actions import EventActions
from google.genai import types

from .callbacks.security_callbacks import (
    classify_conversation_intent,
    classify_target_agent,
    record_office_trace,
    sanitize_math_delimiters,
    security_after_model_callback,
    security_before_model_callback,
    wants_full_five_steps,
)
from .settings import (
    CloudModelsUnavailable,
    LOCAL_FALLBACK_MODEL,
    OLLAMA_FALLBACK_MODEL,
    _active_model_usage,
    begin_model_usage,
    end_model_usage,
    is_local_model_unavailable,
    is_retryable_model_error,
    source_metadata,
)
from .subagents.bugger_agent import bugger_agent
from .subagents.direct_agent import direct_specialist_agent
from .subagents.customer_agent import customer_agent
from .subagents.ingest_agent import ingest_agent
from .subagents.personas_agent import personas_agent
from .subagents.professor_agent import professor_agent
from .subagents.security_agent import security_agent
from .subagents.supervisor_agent import (
    strip_all_citations,
    strip_notebooklm_footer,
    supervisor_agent,
)

logger = logging.getLogger(__name__)

_OFFICIAL_NOTEBOOKLM_URL = "https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774"


_VALID_PROFILES = {"student", "teacher", "admin", "director", "coordinator", "guardian"}
_MANAGEMENT_PROFILES = {"admin", "director", "coordinator"}
_MANAGEMENT_QUERY_RE = re.compile(
    r"\b(?:acompanhamento|andamento|status\s+da\s+turma|lacunas?|dificuldades?|auditoria|auditar|"
    r"gest[aã]o|indicadores?|desempenho|evolu[cç][aã]o|progresso|intera[cç][aã]o(?:\s+com\s+o?\s*aluno)?|"
    r"intera[cç][aã]o\s+do\s+aluno|interag\w*|tem\s+(?:algum\s+)?(?:aluno|estudante)|"
    r"como\s+est[aá]\s+(?:o|a)?\s*(?:aluno|estudante)|coordena[cç][aã]o|coordenador(?:a)?|diretor(?:a)?|"
    r"diagn[oó]stico\s+da\s+turma|registros?\s+pedag[oó]gicos?)\b",
    re.IGNORECASE,
)
_CHEAT_RE = re.compile(
    r"\b(gabarito|s[oó] a resposta|apenas a resposta|resposta pronta|resposta final|resolva para mim|"
    r"fa[cç]a (?:minha tarefa|o exerc[ií]cio por mim)|me d[eê] a resposta|me d[aáeê] logo a resposta|"
    r"n[aã]o quero pensar|qual alternativa (?:devo )?marcar|s[oó] (?:me )?diga a letra|"
    r"responda por mim|escreva a resposta (?:pronta|final))\b",
    re.IGNORECASE,
)
_CONCEPT_ERROR_RE = re.compile(r"\b(minha resposta|errei|confundi|n[aã]o entendi por que|est[aá] certo\?)", re.IGNORECASE)
_UUID_RE = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.IGNORECASE)
_BRACKET_UUID_ARTIFACT_RE = re.compile(
    r"\s*\[(?:chunkId=|chunk_id=|id=|Fonte\s+id=)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:[^\]]*)\]",
    re.IGNORECASE,
)


def strip_uuids_from_text(text: str) -> str:
    if not text:
        return ""
    cleaned = _BRACKET_UUID_ARTIFACT_RE.sub("", text)
    cleaned = re.sub(
        r"https?://notebook\.google\.com/notebook/[0-9a-f-]+[^\s)]*",
        "Caderno NotebookLM oficial da disciplina",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r"\(\s*[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\s*\)",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = _UUID_RE.sub("", cleaned)
    cleaned = re.sub(r"\(\s*\)", "", cleaned)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    return re.sub(r" +([.,;:!?])", r"\1", cleaned).strip()


def sanitize_student_output_uuids(text: str) -> str:
    if not text:
        return ""
    preserved: list[str] = []

    def _keep_chip(match: re.Match[str]) -> str:
        token = f"__CORTEX_CHIP_{len(preserved)}__"
        preserved.append(match.group(0))
        return token

    masked = re.sub(r"Fonte verificada #[0-9a-f]{8}", _keep_chip, text, flags=re.IGNORECASE)
    cleaned = strip_uuids_from_text(masked)
    cleaned = re.sub(r"\bTutor\s+local\b", "Professor", cleaned, flags=re.IGNORECASE)
    for idx, chip in enumerate(preserved):
        cleaned = cleaned.replace(f"__CORTEX_CHIP_{idx}__", chip)
    return cleaned.strip()


def normalize_profile(raw: object) -> str:
    """Preserve organizational roles; only student invokes the learner policy."""
    value = str(raw or "").strip().lower()
    return value if value in _VALID_PROFILES else "teacher"


def is_management_query(query: str) -> bool:
    return bool(_MANAGEMENT_QUERY_RE.search(query or ""))


def _resolve_root_target(
    query: str,
    explicit_target: str | None,
    profile: str,
    simulate_student: bool,
) -> tuple[str, str, bool]:
    if profile == "student" or simulate_student:
        return "ala1_tutoria_flow", "professor", False
    if profile == "guardian":
        return "direct_specialist_agent", "customer", False

    normalized_target = (explicit_target or "").strip().lower()
    if profile in _MANAGEMENT_PROFILES and is_management_query(query):
        if normalized_target in {"coordinator", "customer", "security", "supervisor"}:
            specialist_role = normalized_target
        elif re.search(r"\b(?:customer|sala\s*0?3|intelig[eê]ncia\s+do\s+aluno)\b", query or "", re.IGNORECASE):
            specialist_role = "customer"
        else:
            specialist_role = "coordinator"
        return "direct_specialist_agent", specialist_role, True

    return classify_target_agent(query, explicit_target), normalized_target or "coordinator", False


def detect_learning_gap_kind(query: str, profile: str) -> str | None:
    """Classifica lacuna minimizada somente para o perfil student."""
    if profile != "student":
        return None
    if _CHEAT_RE.search(query or ""):
        return "tentativa_cola"
    if _CONCEPT_ERROR_RE.search(query or ""):
        return "erro_conceitual"
    return None


def _strip_echoed_query(answer: str, query: str) -> str:
    if not answer.strip() or not query.strip():
        return answer
    pattern = rf"^\s*{re.escape(query.strip())}(?:[\s.!?,:;—-]+|$)"
    return re.sub(pattern, "", answer, count=1, flags=re.IGNORECASE).lstrip(" \t\r\n.!?,:;—-")


class ProfessorSupervisorLoop(LoopAgent):
    async def _run_async_impl(
        self,
        ctx: InvocationContext,
    ) -> AsyncGenerator[Event, None]:
        ctx.session.state["supervisor_loop_active"] = True
        ctx.session.state["supervisor_revision_count"] = 0
        ctx.session.state["supervisor_feedback"] = ""
        try:
            async with aclosing(super()._run_async_impl(ctx)) as events:
                async for event in events:
                    yield event
        finally:
            ctx.session.state["supervisor_loop_active"] = False


professor_supervisor_loop = ProfessorSupervisorLoop(
    name="professor_supervisor_loop",
    description="Loop interno entre Professor e Supervisor para corrigir rascunhos sem vazar erros.",
    sub_agents=[professor_agent, supervisor_agent],
    max_iterations=2,
)


class Ala1FlowAgent(SequentialAgent):
    async def _run_async_impl(
        self,
        ctx: InvocationContext,
    ) -> AsyncGenerator[Event, None]:
        async with aclosing(super()._run_async_impl(ctx)) as events:
            async for event in events:
                yield event
                if event.author == "security_agent" and ctx.session.state.get("security_status") == "BLOCKED":
                    return


ala1_tutoria_flow = Ala1FlowAgent(
    name="ala1_tutoria_flow",
    description="Executa em ordem seguranca, inteligencia do aluno e o loop Professor-Supervisor.",
    sub_agents=[
        security_agent,
        customer_agent,
        professor_supervisor_loop,
    ],
)
ala1_flow = ala1_tutoria_flow


_HISTORY_TURN_RE = re.compile(r"^(Usuario|Professor):\s*(.*)$")


def _build_local_history_contents(history_summary: str, max_messages: int = 6) -> list[types.Content]:
    if not history_summary or not history_summary.strip():
        return []
    turns: list[tuple[str, list[str]]] = []
    for raw_line in history_summary.splitlines():
        match = _HISTORY_TURN_RE.match(raw_line.strip())
        if match:
            role = "user" if match.group(1) == "Usuario" else "model"
            turns.append((role, [match.group(2).strip()]))
        elif turns and raw_line.strip():
            turns[-1][1].append(raw_line.strip())
    result: list[types.Content] = []
    for role, parts_text in turns[-max_messages:]:
        merged = "\n".join(p for p in parts_text if p).strip()
        if merged:
            result.append(types.Content(role=role, parts=[types.Part(text=merged)]))
    return result


def _prepare_local_prompt_state(state: dict) -> None:
    if not state.get("cortex_local_rag_context"):
        raw_rag = str(state.get("cortex_rag_context", "") or "")
        state["cortex_local_rag_context"] = strip_uuids_from_text(raw_rag)
    if state.get("cortex_query"):
        state["cortex_query"] = strip_uuids_from_text(str(state["cortex_query"]))
    if state.get("cortex_history_summary"):
        state["cortex_history_summary"] = strip_uuids_from_text(str(state["cortex_history_summary"]))
    if not state.get("cortex_class_name"):
        state["cortex_class_name"] = "Turma ativa"


def _before_local_model(callback_context: Context, llm_request):
    _prepare_local_prompt_state(callback_context.state)
    if getattr(llm_request, "contents", None):
        for content in llm_request.contents:
            for part in getattr(content, "parts", None) or []:
                if getattr(part, "text", None):
                    part.text = strip_uuids_from_text(part.text)
    blocked = security_before_model_callback(callback_context, llm_request)
    if blocked is not None:
        return blocked
    history_summary = str(callback_context.state.get("cortex_history_summary", "") or "").strip()
    if history_summary and getattr(llm_request, "contents", None) is not None and len(llm_request.contents) <= 1:
        prior_turns = _build_local_history_contents(history_summary)
        if prior_turns:
            current_contents = list(llm_request.contents)
            subject_name = str(callback_context.state.get("cortex_subject_name", "") or "").strip()
            if current_contents and current_contents[-1].parts:
                last_part = current_contents[-1].parts[0]
                raw_text = getattr(last_part, "text", None) or ""
                if raw_text and subject_name and len(raw_text.split()) <= 10:
                    last_part.text = f"{raw_text} (continuando a conversa acima em {subject_name})"
            llm_request.contents = [*prior_turns, *current_contents]
    callback_context.state["_local_llm_started_at"] = time.perf_counter()
    return None


def _sanitize_local_after_model(callback_context: Context, llm_response):
    blocked = security_after_model_callback(callback_context, llm_response)
    if blocked is not None:
        return blocked
    intent = str(callback_context.state.get("conversation_intent", "academic_query") or "academic_query")
    profile = str(callback_context.state.get("cortex_profile", "") or "").strip().lower()
    if llm_response.content and llm_response.content.parts:
        for part in llm_response.content.parts:
            if part.text:
                cleaned = _strip_echoed_query(
                    sanitize_math_delimiters(part.text),
                    str(callback_context.state.get("cortex_query", "") or ""),
                )
                if intent in {"greeting", "office_meta", "notebook_status"}:
                    cleaned = strip_notebooklm_footer(strip_all_citations(cleaned))
                if profile == "student":
                    cleaned = sanitize_student_output_uuids(cleaned)
                part.text = cleaned
    active_usage = _active_model_usage.get()
    if active_usage is not None:
        started_at = float(callback_context.state.get("_local_llm_started_at", 0.0) or 0.0)
        elapsed_s = max(0.05, time.perf_counter() - started_at) if started_at > 0 else 0.0
        active_usage.record_llm_response(llm_response, elapsed_s)
    return None


def _after_local_ollama(context: Context):
    if context.state.get("cortex_management_query"):
        context.state["responding_agent"] = "coordinator"
        context.state["responding_room"] = "reception"
        room = "reception"
    else:
        context.state["responding_agent"] = "professor"
        context.state["responding_room"] = "classroom"
        room = "professor"
    record_office_trace(context.state, room, "COMPLETED", "local_ollama_agent")
    return None


local_ollama_agent = Agent(
    model=LOCAL_FALLBACK_MODEL,
    name="local_ollama_agent",
    description="Agente local unico em Ollama para execucao direta ou contingencia offline.",
    before_model_callback=_before_local_model,
    after_model_callback=_sanitize_local_after_model,
    after_agent_callback=_after_local_ollama,
    instruction="""
Voce e o Professor de {cortex_subject_name?} do Instituto Cortex. Responda em portugues brasileiro
em no maximo 2 a 3 paragrafos curtos (60 a 120 palavras), avancando 1 etapa por vez com 1 pergunta curta ao final.
Nao despeje lista numerada de 5 etapas (a menos que Roteiro completo seja True).
Se Perfil do usuario for "student": NUNCA se apresente como agente de contingencia ou modelo local, NUNCA cite nomes de modelos (Gemini, Ollama, Qwen) e NUNCA escreva UUIDs ou IDs tecnicos; identifique-se apenas como Professor da disciplina.
Se Intencao detectada for "greeting" ou "office_meta", apresente-se de forma natural e objetiva como Professor da disciplina, NUNCA cite [<id>] e NUNCA mencione NotebookLM.
Se Pergunta ampla de visao geral for True e houver trechos em Trechos autorizados: proponha 2 ou 3 caminhos concretos usando os temas reais dos trechos abaixo e convide o aluno a escolher um deles.
Se o estudante pedir gabarito pronto, resposta final direta ou cola, recuse com empatia ("Nao posso fornecer o gabarito pronto, mas vamos construir juntos!") sem entregar a resposta final e faca 1 pergunta curta sobre o primeiro passo.
Para duvidas academicas, cite apenas se os Trechos autorizados realmente tratarem do assunto perguntado; se o acervo estiver vazio ou for de outro tema, diga "Nao encontrei evidencia no acervo desta disciplina" e indique o Caderno NotebookLM oficial da disciplina.
Escreva matematica em texto simples e Unicode (ex.: f(x) = ax + b, x², Δ), nunca use \\( \\) ou $.

Perfil do usuario: {cortex_profile?}. admin, director e coordinator sao gestores; teacher e operador docente; student segue exclusivamente a tutoria socratica e nao recebe metadados internos.
Se cortex_management_query for True, responda como camada de coordenacao usando somente os dados minimizados de acompanhamento, lacunas e diagnosticos fornecidos abaixo. Nao encaminhe para tutoria, nao invente contagens e informe claramente quando nao houver registros.
Resumo operacional disponivel: {cortex_management_summary?}
Intencao detectada: {conversation_intent?}
Pergunta ampla de visao geral: {cortex_broad_overview?}
Roteiro completo de 5 etapas solicitado: {full_steps_requested?}
Turma: {cortex_class_name?}
Disciplina ativa: {cortex_subject_name?}
Historico recente da conversa (ate 6 turnos): {cortex_history_summary?}
Disponibilidade NotebookLM: {cortex_notebooklm_status?}
Trechos indexados nesta disciplina: {cortex_rag_chunk_count?}
Trechos autorizados:
{cortex_local_rag_context?}

Nunca ecoe a pergunta nem comece repetindo-a. Responda dentro da disciplina ativa e do ultimo topico do historico; pedidos abertos como "Me dê um exemplo" devem continuar o ultimo assunto e usar os trechos pertinentes, nunca trocar para Python ou outro assunto sem pedido explicito.
Se a intencao for "notebook_status", informe diretamente a disponibilidade recebida e a contagem de trechos indexados; nao anexe nota de falta de evidencia.

Solicitacao:
{cortex_query?}
""",
)
local_fallback_agent = local_ollama_agent


async def _run_security_gate(ctx: InvocationContext) -> tuple[list[Event], bool]:
    gate_events: list[Event] = []
    async with aclosing(security_agent.run_async(ctx)) as events:
        async for event in events:
            gate_events.append(event)
            if ctx.session.state.get("security_status") == "BLOCKED":
                return gate_events, True
    return gate_events, False


def _route_target_room(target_name: str) -> str:
    if target_name == "bugger_agent":
        return "bugger"
    if target_name == "personas_agent":
        return "personas"
    if target_name == "ingest_agent":
        return "ingest"
    if target_name == "direct_specialist_agent":
        return "direct"
    if target_name == "local_ollama_agent":
        return "classroom"
    return "ala1_tutoria_flow"


def _default_agent_meta(target_name: str, blocked: bool) -> dict[str, str]:
    if blocked:
        return {"respondingAgent": "security", "respondingRoom": "security"}
    if target_name == "bugger_agent":
        return {"respondingAgent": "bugger", "respondingRoom": "bugger"}
    if target_name == "personas_agent":
        return {"respondingAgent": "personas", "respondingRoom": "personas"}
    if target_name == "ingest_agent":
        return {"respondingAgent": "ingest", "respondingRoom": "ingest"}
    return {"respondingAgent": "professor", "respondingRoom": "classroom"}


class CoordinatorAgent(BaseAgent):
    async def _run_async_impl(
        self,
        ctx: InvocationContext,
    ) -> AsyncGenerator[Event, None]:
        initial_profile = normalize_profile(ctx.session.state.get("cortex_profile"))
        simulate_student = initial_profile == "student" or bool(
            ctx.session.state.get("cortex_simulate_student")
        )
        if ctx.session.state.get("cortex_mode") == "ingest" and not simulate_student:
            async with aclosing(ingest_agent.run_async(ctx)) as ingest_events:
                async for event in ingest_events:
                    yield event
            return

        prep_actions = EventActions()
        prep_ctx = Context(ctx, event_actions=prep_actions, node=self)
        user_text = "\n".join(
            part.text or ""
            for part in (ctx.user_content.parts if ctx.user_content else [])
        ).strip()
        raw_query = user_text or str(prep_ctx.state.get("cortex_query", "") or "").strip()
        if user_text:
            prep_ctx.state["cortex_query"] = user_text
        elif raw_query and not prep_ctx.state.get("cortex_query"):
            prep_ctx.state["cortex_query"] = raw_query
        prep_ctx.state["security_status"] = "PENDING"
        prep_ctx.state["security_issue"] = ""
        prep_ctx.state["rag_reformulation_attempts"] = 0

        intent = classify_conversation_intent(raw_query)
        explicit_target = str(prep_ctx.state.get("cortex_target_agent", "") or "").strip() or None
        model_override = str(prep_ctx.state.get("cortex_model_override", "auto") or "auto").strip().lower()
        profile = initial_profile
        target_name, specialist_role, is_management = _resolve_root_target(
            raw_query,
            explicit_target,
            profile,
            simulate_student,
        )
        if simulate_student and model_override == "ollama_local":
            model_override = "auto"
        if simulate_student:
            prep_ctx.state["cortex_target_agent"] = "professor"
        elif is_management:
            prep_ctx.state["cortex_target_agent"] = specialist_role
        prep_ctx.state["cortex_management_query"] = is_management
        prep_ctx.state["cortex_profile"] = profile
        gap_kind = detect_learning_gap_kind(raw_query, profile)
        gap_meta = {"learningGapKind": gap_kind} if gap_kind else {}
        prep_ctx.state["conversation_intent"] = intent
        prep_ctx.state["full_steps_requested"] = wants_full_five_steps(raw_query)
        prep_ctx.state["target_route"] = target_name
        if not prep_ctx.state.get("cortex_notebooklm_url"):
            prep_ctx.state["cortex_notebooklm_url"] = _OFFICIAL_NOTEBOOKLM_URL

        route_label = _route_target_room(target_name)
        record_office_trace(prep_ctx.state, "reception", "ROUTED", f"{route_label}:{intent}")
        yield Event(author=self.name, actions=prep_actions)

        target_map: dict[str, BaseAgent] = {
            "ala1_tutoria_flow": ala1_tutoria_flow,
            "bugger_agent": bugger_agent,
            "personas_agent": personas_agent,
            "ingest_agent": ingest_agent,
            "direct_specialist_agent": direct_specialist_agent,
            "local_ollama_agent": local_ollama_agent,
        }

        usage, token = begin_model_usage(model_override)
        try:
            # Garante bloqueio deterministico de seguranca em TODAS as rotas antes de qualquer LLM.
            if target_name != "ala1_tutoria_flow" or model_override == "ollama_local":
                gate_events, blocked = await _run_security_gate(ctx)
                for gate_event in gate_events:
                    yield gate_event
                if blocked:
                    sec_meta = {
                        "sourceMode": "deterministic_no_ai",
                        "modelUsed": "guardrail",
                        "isAiGenerated": False,
                        "respondingAgent": "security",
                        "respondingRoom": "security",
                        **gap_meta,
                    }
                    yield Event(
                        invocation_id=ctx.invocation_id,
                        author=self.name,
                        actions=EventActions(state_delta=sec_meta),
                        custom_metadata=sec_meta,
                    )
                    return

            if model_override == "ollama_local" and not (is_management and target_name == "direct_specialist_agent"):
                usage.use_ollama()
                route_target = local_ollama_agent
                target_name = "local_ollama_agent"
            else:
                route_target = target_map[target_name]

            if target_name == "local_ollama_agent":
                _prepare_local_prompt_state(ctx.session.state)
                has_local_answer = False
                local_t0 = time.perf_counter()
                try:
                    async with aclosing(route_target.run_async(ctx)) as events:
                        async for event in events:
                            if event.error_code:
                                if is_local_model_unavailable(event.error_code):
                                    raise CloudModelsUnavailable(event.error_message or event.error_code)
                                raise RuntimeError(event.error_message or event.error_code)
                            if (
                                not event.partial
                                and event.content
                                and event.content.parts
                                and any(part.text for part in event.content.parts)
                            ):
                                has_local_answer = True
                                if not event.turn_complete:
                                    event.turn_complete = True
                            yield event
                    if not has_local_answer:
                        raise CloudModelsUnavailable("O modelo Ollama nao produziu resposta textual.")
                    if usage.llm_elapsed_s <= 0:
                        usage.llm_elapsed_s = max(0.05, time.perf_counter() - local_t0)
                        if usage.output_tokens > 0:
                            usage.tokens_per_second = round(usage.output_tokens / usage.llm_elapsed_s, 1)
                except Exception as err:
                    if not isinstance(err, CloudModelsUnavailable) and not is_local_model_unavailable(err):
                        raise
                    reason_detail = str(err)[:160] or type(err).__name__
                    det_actions = EventActions()
                    det_ctx = Context(ctx, event_actions=det_actions, node=self)
                    record_office_trace(det_ctx.state, "reception", "FALLBACK_DETERMINISTIC", f"ollama_unavailable:{type(err).__name__}")
                    yield Event(
                        invocation_id=ctx.invocation_id,
                        author=self.name,
                        actions=det_actions,
                        error_code="503",
                        error_message=f"Ollama local indisponivel ou no limite de memoria ({reason_detail}).",
                    )
                    return

                agent_meta = _default_agent_meta(target_name, False)
                metadata = {
                    **source_metadata(usage),
                    **agent_meta,
                    **gap_meta,
                    "latencyMs": round((time.perf_counter() - local_t0) * 1000),
                }
                yield Event(
                    invocation_id=ctx.invocation_id,
                    author=self.name,
                    actions=EventActions(state_delta=metadata),
                    custom_metadata=metadata,
                )
                return

            has_cloud_answer = False
            was_security_blocked = False
            try:
                async with aclosing(route_target.run_async(ctx)) as events:
                    async for event in events:
                        if event.error_code:
                            if is_retryable_model_error(event.error_code):
                                raise CloudModelsUnavailable(event.error_message or event.error_code)
                            raise RuntimeError(event.error_message or event.error_code)
                        if event.author == "security_agent" and ctx.session.state.get("security_status") == "BLOCKED":
                            was_security_blocked = True
                        if (
                            event.author in {
                                "supervisor_agent",
                                "security_agent",
                                "bugger_agent",
                                "personas_agent",
                                "ingest_agent",
                                "direct_specialist_agent",
                            }
                            and not event.partial
                            and event.content
                            and event.content.parts
                            and any(part.text for part in event.content.parts)
                            and (
                                event.turn_complete
                                or event.author in {"supervisor_agent", "bugger_agent", "personas_agent", "ingest_agent", "direct_specialist_agent"}
                                or ctx.session.state.get("security_status") == "BLOCKED"
                            )
                        ):
                            has_cloud_answer = True
                            if not event.turn_complete:
                                event.turn_complete = True
                        yield event
                if not has_cloud_answer:
                    raise CloudModelsUnavailable("Os modelos Gemini nao produziram resposta textual.")
            except Exception as cloud_error:
                if not isinstance(cloud_error, CloudModelsUnavailable) and not is_retryable_model_error(cloud_error):
                    raise
                logger.warning(
                    "Camada cloud indisponivel (%s); acionando agente local enxuto (%s).",
                    cloud_error,
                    OLLAMA_FALLBACK_MODEL,
                )
                usage.use_ollama()
                _prepare_local_prompt_state(ctx.session.state)
                fallback_actions = EventActions()
                fallback_ctx = Context(ctx, event_actions=fallback_actions, node=self)
                fallback_ctx.state["cortex_local_rag_context"] = ctx.session.state.get("cortex_local_rag_context", "")
                fallback_ctx.state["cortex_class_name"] = ctx.session.state.get("cortex_class_name", "Turma ativa")
                if ctx.session.state.get("cortex_query"):
                    fallback_ctx.state["cortex_query"] = ctx.session.state["cortex_query"]
                if ctx.session.state.get("cortex_history_summary"):
                    fallback_ctx.state["cortex_history_summary"] = ctx.session.state["cortex_history_summary"]
                record_office_trace(
                    fallback_ctx.state,
                    "reception",
                    "FALLBACK_LOCAL",
                    OLLAMA_FALLBACK_MODEL,
                )
                yield Event(author=self.name, actions=fallback_actions)
                try:
                    has_local_answer = False
                    async with aclosing(local_ollama_agent.run_async(ctx)) as events:
                        async for event in events:
                            if event.error_code:
                                if is_local_model_unavailable(event.error_code):
                                    raise CloudModelsUnavailable(event.error_message or event.error_code)
                                raise RuntimeError(event.error_message or event.error_code)
                            if (
                                not event.partial
                                and event.content
                                and event.content.parts
                                and any(part.text for part in event.content.parts)
                            ):
                                has_local_answer = True
                                if not event.turn_complete:
                                    event.turn_complete = True
                            yield event
                    if not has_local_answer:
                        raise CloudModelsUnavailable("O modelo Ollama nao produziu resposta textual.")
                except Exception as error:
                    if not isinstance(error, CloudModelsUnavailable) and not is_local_model_unavailable(error):
                        raise
                    logger.warning(
                        "Contingencia Ollama indisponivel (%s); o NestJS executara o nivel deterministico.",
                        type(error).__name__,
                    )
                    det_actions = EventActions()
                    det_ctx = Context(ctx, event_actions=det_actions, node=self)
                    record_office_trace(
                        det_ctx.state,
                        "reception",
                        "FALLBACK_DETERMINISTIC",
                        "ollama_unavailable",
                    )
                    yield Event(
                        invocation_id=ctx.invocation_id,
                        author=self.name,
                        actions=det_actions,
                        error_code="503",
                        error_message="A contingencia local Ollama esta indisponivel.",
                    )
                    return

            if was_security_blocked:
                metadata = {
                    "sourceMode": "deterministic_no_ai",
                    "modelUsed": "guardrail",
                    "isAiGenerated": False,
                    "respondingAgent": "security",
                    "respondingRoom": "security",
                }
            else:
                agent_meta = {
                    "respondingAgent": str(ctx.session.state.get("responding_agent") or _default_agent_meta(target_name, False)["respondingAgent"]),
                    "respondingRoom": str(ctx.session.state.get("responding_room") or _default_agent_meta(target_name, False)["respondingRoom"]),
                }
                metadata = {**source_metadata(usage), **agent_meta, **gap_meta}
                if target_name in {"direct_specialist_agent", "personas_agent"} or ctx.session.state.get("direct_role_card") is True:
                    metadata.update({
                        "sourceMode": "deterministic_no_ai",
                        "modelUsed": "role_card",
                        "isAiGenerated": False,
                    })
            yield Event(
                invocation_id=ctx.invocation_id,
                author=self.name,
                actions=EventActions(state_delta=metadata),
                custom_metadata=metadata,
            )
        finally:
            end_model_usage(token)


root_agent = CoordinatorAgent(
    name="root_agent",
    description="Coordinator (01 Recepcao): roteia entre Ala 1, Bugger, Personas, Receptor Data e Ollama local.",
    sub_agents=[
        ala1_tutoria_flow,
        bugger_agent,
        personas_agent,
        ingest_agent,
        direct_specialist_agent,
        local_ollama_agent,
    ],
)
