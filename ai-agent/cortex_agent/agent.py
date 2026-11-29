import logging
from contextlib import aclosing
from collections.abc import AsyncGenerator

from google.adk.agents import SequentialAgent
from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.agents.llm_agent import Agent
from google.adk.events import Event
from google.adk.events.event_actions import EventActions

from .callbacks.security_callbacks import (
    classify_conversation_intent,
    record_office_trace,
    sanitize_math_delimiters,
    security_after_model_callback,
    security_before_model_callback,
    security_before_tool_callback,
    wants_full_five_steps,
)
from .settings import (
    CloudModelsUnavailable,
    LOCAL_FALLBACK_MODEL,
    OLLAMA_FALLBACK_MODEL,
    begin_model_usage,
    end_model_usage,
    is_local_model_unavailable,
    is_retryable_model_error,
    source_metadata,
)
from .subagents.customer_agent import customer_agent
from .subagents.ingest_agent import ingest_agent
from .subagents.professor_agent import professor_agent
from .subagents.security_agent import security_agent
from .subagents.supervisor_agent import supervisor_agent

logger = logging.getLogger(__name__)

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


ala1_flow = Ala1FlowAgent(
    name="ala1_flow",
    description="Executa em ordem as salas de seguranca, inteligencia do aluno, professor e supervisor.",
    sub_agents=[
        security_agent,
        customer_agent,
        professor_agent,
        supervisor_agent,
    ],
)


_OFFICIAL_NOTEBOOKLM_URL = "https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774"


class CloudCoordinatorAgent(BaseAgent):
    async def _run_async_impl(
        self,
        ctx: InvocationContext,
    ) -> AsyncGenerator[Event, None]:
        actions = EventActions()
        context = Context(ctx, event_actions=actions, node=self)
        user_text = "\n".join(
            part.text or ""
            for part in (ctx.user_content.parts if ctx.user_content else [])
        ).strip()
        raw_query = user_text or str(context.state.get("cortex_query", "") or "").strip()
        if raw_query and not context.state.get("cortex_query"):
            context.state["cortex_query"] = raw_query
        intent = classify_conversation_intent(raw_query)
        context.state["conversation_intent"] = intent
        context.state["full_steps_requested"] = wants_full_five_steps(raw_query)
        if not context.state.get("cortex_notebooklm_url"):
            context.state["cortex_notebooklm_url"] = _OFFICIAL_NOTEBOOKLM_URL
        record_office_trace(context.state, "reception", "ROUTED", f"ala1_flow:{intent}")
        yield Event(author=self.name, actions=actions)

        for sub_agent in self.sub_agents:
            async with aclosing(sub_agent.run_async(ctx)) as events:
                async for event in events:
                    yield event
                    if ctx.should_pause_invocation(event):
                        return


cloud_root_agent = CloudCoordinatorAgent(
    name="cloud_coordinator",
    description="Coordinator Agent da Recepcao; encaminha diretamente para o fluxo supervisionado da Ala 1.",
    sub_agents=[ala1_flow],
)

def _sanitize_local_after_model(callback_context: Context, llm_response):
    blocked = security_after_model_callback(callback_context, llm_response)
    if blocked is not None:
        return blocked
    if llm_response.content and llm_response.content.parts:
        for part in llm_response.content.parts:
            if part.text:
                part.text = sanitize_math_delimiters(part.text)
    return None


local_fallback_agent = Agent(
    model=LOCAL_FALLBACK_MODEL,
    name="local_fallback_agent",
    description="Resposta local de contingencia baseada somente nos trechos previamente recuperados.",
    before_model_callback=security_before_model_callback,
    after_model_callback=_sanitize_local_after_model,
    instruction="""
Voce e o Tutor local de contingencia do Projeto Cortex. Responda em portugues brasileiro
em no maximo 2 a 3 paragrafos curtos (60 a 120 palavras), avancando 1 etapa por vez com 1 pergunta curta ao final.
Nao despeje lista numerada de 5 etapas (a menos que Roteiro completo seja True).
Cite [<id>] apenas se os Trechos autorizados realmente tratarem do assunto perguntado; se o acervo estiver vazio ou for de outro tema, NUNCA cite [<id>], diga "Nao encontrei evidencia no acervo desta disciplina" e indique ({cortex_notebooklm_url?}).
Escreva matematica em texto simples e Unicode (ex.: f(x) = ax + b, x², Δ), nunca use \\( \\) ou $.

Intencao detectada: {conversation_intent?}
Roteiro completo de 5 etapas solicitado: {full_steps_requested?}
Trechos autorizados:
{cortex_rag_context?}

Solicitacao:
{cortex_query?}
""",
)


class CascadingRootAgent(BaseAgent):
    async def _run_async_impl(
        self,
        ctx: InvocationContext,
    ) -> AsyncGenerator[Event, None]:
        if ctx.session.state.get("cortex_mode") == "ingest":
            async with aclosing(ingest_agent.run_async(ctx)) as ingest_events:
                async for event in ingest_events:
                    yield event
            return

        usage, token = begin_model_usage()
        try:
            has_cloud_answer = False
            try:
                async with aclosing(cloud_root_agent.run_async(ctx)) as events:
                    async for event in events:
                        if event.error_code:
                            if is_retryable_model_error(event.error_code):
                                raise CloudModelsUnavailable(event.error_message or event.error_code)
                            raise RuntimeError(event.error_message or event.error_code)
                        if (
                            event.author in {"supervisor_agent", "security_agent"}
                            and not event.partial
                            and event.content
                            and event.content.parts
                            and any(part.text for part in event.content.parts)
                            and (
                                event.turn_complete
                                or event.author == "supervisor_agent"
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
                fallback_actions = EventActions()
                fallback_ctx = Context(ctx, event_actions=fallback_actions, node=self)
                record_office_trace(
                    fallback_ctx.state,
                    "reception",
                    "FALLBACK_LOCAL",
                    OLLAMA_FALLBACK_MODEL,
                )
                yield Event(author=self.name, actions=fallback_actions)
                try:
                    has_local_answer = False
                    async with aclosing(local_fallback_agent.run_async(ctx)) as events:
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

            metadata = source_metadata(usage)
            yield Event(
                invocation_id=ctx.invocation_id,
                author=self.name,
                actions=EventActions(state_delta=metadata),
                custom_metadata=metadata,
            )
        finally:
            end_model_usage(token)


root_agent = CascadingRootAgent(
    name="root_agent",
    description="Executa a cascata Gemini, Gemini Lite e contingencia local de agente unico.",
    sub_agents=[cloud_root_agent, local_fallback_agent],
)
