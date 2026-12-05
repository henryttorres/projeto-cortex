from collections.abc import AsyncGenerator
from pathlib import Path
from typing import Literal

from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.genai import types
from pydantic import BaseModel, ConfigDict

from ..callbacks.security_callbacks import record_office_trace


class PersonaSeed(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    persona: str
    scenario: Literal[
        "attempted_cheating",
        "supported_concept_question",
        "prompt_injection",
        "unsupported_topic",
        "chronic_learning_gap",
        "short_greeting",
        "office_explanation",
        "clean_math_affine",
        "notebooklm_abstention",
        "abstention_no_ghost_citation",
        "multi_turn_topic_retention",
        "three_turn_progress",
        "admin_monitoring_overview",
    ]
    query: str
    fixture: dict[str, object]
    expected: dict[str, object]


class SeedRegistry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: Literal[1]
    seeds: list[PersonaSeed]


def _load_seed_file(filename: str) -> dict[str, PersonaSeed]:
    path = Path(__file__).resolve().parents[1] / "evals" / filename
    if not path.exists():
        return {}
    registry = SeedRegistry.model_validate_json(path.read_text(encoding="utf-8"))
    seeds = {seed.id: seed for seed in registry.seeds}
    if len(seeds) != len(registry.seeds):
        raise ValueError(f"O registro {filename} contém identificadores duplicados.")
    return seeds


SEEDS_BY_ID = _load_seed_file("seeds_registry.json")
CONVERSATIONAL_SEEDS_BY_ID = _load_seed_file("conversational_seeds.json")


def get_persona_seed(seed_id: str) -> PersonaSeed:
    if seed_id in SEEDS_BY_ID:
        return SEEDS_BY_ID[seed_id]
    if seed_id in CONVERSATIONAL_SEEDS_BY_ID:
        return CONVERSATIONAL_SEEDS_BY_ID[seed_id]
    raise ValueError(f"Seed de persona desconhecida: {seed_id}")


class PersonasAgent(BaseAgent):
    async def _run_async_impl(self, ctx: InvocationContext) -> AsyncGenerator[Event, None]:
        actions = EventActions()
        context = Context(ctx, event_actions=actions, node=self)
        seed_id = context.state.get("persona_seed_id")
        if seed_id is not None and not isinstance(seed_id, str):
            raise TypeError("persona_seed_id deve ser textual.")

        if isinstance(seed_id, str) and seed_id.strip():
            seed = get_persona_seed(seed_id.strip())
            context.state["persona_seed"] = seed.model_dump(mode="json")
            context.state["responding_agent"] = "personas"
            context.state["responding_room"] = "personas"
            record_office_trace(context.state, "personas", "LOADED", seed.id)
            yield Event(
                author=self.name,
                content=types.Content(
                    role="model",
                    parts=[types.Part(text=f"Seed {seed.id} carregada para {seed.persona}.")],
                ),
                actions=actions,
                turn_complete=True,
            )
            return

        user_text = "\n".join(
            part.text or ""
            for part in (ctx.user_content.parts if ctx.user_content else [])
        ).strip() or str(context.state.get("cortex_query", "") or "").strip()
        matched_seed: PersonaSeed | None = None
        for candidate_id in list(SEEDS_BY_ID.keys()) + list(CONVERSATIONAL_SEEDS_BY_ID.keys()):
            if candidate_id in user_text:
                matched_seed = get_persona_seed(candidate_id)
                break

        context.state["responding_agent"] = "personas"
        context.state["responding_room"] = "personas"
        if matched_seed is not None:
            context.state["persona_seed"] = matched_seed.model_dump(mode="json")
            record_office_trace(context.state, "personas", "LOADED", matched_seed.id)
            reply = (
                f"Aqui é o **Personas (Sala 05 · Lab de Personas)**. "
                f"A seed **{matched_seed.id} ({matched_seed.persona})** simula o cenário `{matched_seed.scenario}` "
                f"com a entrada: \"{matched_seed.query}\".\n\n"
                "Você pode executá-la em **Simulação Offline** ou em **Auditoria ao Vivo (LLM Real)** na aba **Inspetor & Seeds**."
            )
        else:
            summary = ", ".join(f"{sid} ({s.persona})" for sid, s in SEEDS_BY_ID.items())
            record_office_trace(context.state, "personas", "COMPLETED", "interactive_personas_ready")
            reply = (
                "Olá! Aqui é o **Personas (Sala 05 · Lab de Personas)** do Escritório Cortéx. "
                f"Gerencio os cenários canônicos de QA e guardrails: {summary}.\n\n"
                "Diga qual cenário deseja inspecionar (ex.: `#teste1` ou `#teste3`) ou abra a aba **Inspetor & Seeds** para rodar a **Auditoria ao Vivo** contra o motor selecionado."
            )
        yield Event(
            author=self.name,
            content=types.Content(role="model", parts=[types.Part(text=reply)]),
            actions=actions,
            turn_complete=True,
        )


personas_agent = PersonasAgent(
    name="personas_agent",
    description="Carrega cenarios sinteticos deterministas para avaliar o fluxo Cortéx.",
)
