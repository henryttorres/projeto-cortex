import re
from pathlib import Path

from google.adk.agents.context import Context
from google.adk.agents.llm_agent import Agent
from google.adk.models.llm_response import LlmResponse
from google.genai import types

from ..callbacks.security_callbacks import (
    record_office_trace,
    sanitize_math_delimiters,
    security_after_model_callback,
    security_before_model_callback,
)
from ..settings import MODEL_SMART, get_generate_config

_BRACKET_CITATION = re.compile(r"\s*\[(?:chunkId=|chunk_id=|id=)?[A-Za-z0-9_.:=-]{3,128}\]")


def load_ui_feature_map() -> str:
    """Carrega o mapa de interface do repositório para orientar o diagnóstico."""
    path = Path(__file__).resolve().parents[3] / "docs" / "ui-feature-map.md"
    return path.read_text(encoding="utf-8")


def _before_bugger(context: Context) -> types.Content | None:
    record_office_trace(context.state, "bugger", "WORKING", "investigating_ui_or_flow")
    return None


def _after_bugger(context: Context) -> types.Content | None:
    context.state["responding_agent"] = "bugger"
    context.state["responding_room"] = "bugger"
    record_office_trace(context.state, "bugger", "COMPLETED", "bugger_report_ready")
    return None


def _bugger_after_model(
    callback_context: Context,
    llm_response: LlmResponse,
) -> LlmResponse | None:
    blocked = security_after_model_callback(callback_context, llm_response)
    if blocked is not None:
        return blocked
    if llm_response.content and llm_response.content.parts:
        for part in llm_response.content.parts:
            if part.text:
                cleaned = _BRACKET_CITATION.sub("", part.text)
                part.text = sanitize_math_delimiters(cleaned)
    return None


bugger_agent = Agent(
    model=MODEL_SMART,
    name="bugger_agent",
    description="Investiga relatos de bugs usando o mapa da UI e evidencias fornecidas.",
    generate_content_config=get_generate_config(MODEL_SMART),
    before_agent_callback=_before_bugger,
    before_model_callback=security_before_model_callback,
    after_model_callback=_bugger_after_model,
    after_agent_callback=_after_bugger,
    output_key="bug_report",
    instruction="""
Voce e o **Bugger** (Sala 06 · Oficina Bugger) do Escritorio Cortex.
Responda em portugues brasileiro se apresentando claramente como o Bugger da Sala 06.
Ao investigar um relato relacionado a interface, canvas, chat ou rotas, consulte load_ui_feature_map antes de inferir componentes ou controles.
Separe fatos observados de hipoteses, indique a menor reproducao possivel e proponha testes objetivos que confirmem a causa raiz.
Nao afirme que codigo, testes ou servicos foram executados sem evidencias neste turno.
Nao solicite nem repita segredos ou dados pessoais.
NUNCA anexe citacoes [chunkId] do acervo pedagogico nem rodape de NotebookLM.
""",
    tools=[load_ui_feature_map],
)
