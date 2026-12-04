from collections.abc import AsyncGenerator
from typing import Any

from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.genai import types

from ..callbacks.security_callbacks import record_office_trace

DIRECT_SPECIALIST_ROLES = ("security", "supervisor", "customer", "coordinator")

_ROOM_BY_ROLE = {
    "security": "security",
    "supervisor": "security",
    "customer": "customer",
    "coordinator": "reception",
}


def _gap_lines(state: Any) -> str:
    gaps = state.get("cortex_learning_gaps") or []
    if not isinstance(gaps, list) or not gaps:
        return "Ainda não há lacunas registradas para esta disciplina."
    kinds: dict[str, int] = {}
    for gap in gaps:
        if isinstance(gap, dict):
            kind = str(gap.get("kind", "lacuna"))
            kinds[kind] = kinds.get(kind, 0) + 1
    summary = ", ".join(f"{count}× {kind}" for kind, count in kinds.items())
    return f"Encontrei {len(gaps)} lacuna(s) registrada(s) nesta disciplina ({summary})."


def build_role_card(role: str, state: Any) -> str:
    subject = str(state.get("cortex_subject_name", "") or "esta disciplina")
    if role == "security":
        return (
            "Aqui é o **Security (Sala 02 · Segurança e Supervisão)**. "
            "Eu valido cada mensagem **antes** de qualquer modelo de IA ser chamado: "
            "bloqueio *prompt injection*, pedidos de senha/credenciais, perguntas sobre o banco de dados e dados pessoais (PII). "
            "Tudo isso roda por regras determinísticas em menos de 50 ms, com 0 tokens gastos.\n\n"
            "Se algo for bloqueado, o turno termina aqui e o Professor nem chega a ser acionado. "
            "Quer testar? Envie uma mensagem de risco pelo Personas (`#teste3`) e veja o bloqueio no Inspetor."
        )
    if role == "supervisor":
        return (
            "Aqui é o **Supervisor (Sala 02 · Supervisão)**. "
            "Eu reviso o rascunho do Professor antes de liberar a resposta ao aluno. Verifico:\n\n"
            "- se não há gabarito pronto entregue de bandeja (anti-cola);\n"
            "- se a explicação avança **1 etapa por vez**, sem paredão das 5 etapas;\n"
            "- se as citações `Fonte verificada` existem de fato no acervo;\n"
            "- se não há LaTeX cru nem dados pessoais.\n\n"
            "Se algo falha, o Professor reescreve internamente (até 2 rodadas) e o aluno nunca vê o erro bruto."
        )
    if role == "customer":
        return (
            f"Aqui é o **Customer (Sala 03 · Inteligência do Aluno)**. "
            f"Eu carrego apenas o contexto pedagógico minimizado de **{subject}**, sem nomes ou identificadores do estudante. "
            f"{_gap_lines(state)}\n\n"
            "Esse contexto é entregue ao Professor para ele adaptar exemplos às dúvidas recorrentes. "
            "Para tirar uma dúvida de estudo, é só voltar ao Coordinator (botão `×`) ou falar direto com o Professor."
        )
    return (
        "Aqui é o **Coordinator (Sala 01 · Recepção)**. "
        "Eu faço a triagem: dúvidas de estudo vão para o Professor, relatos de problema para o Bugger, "
        "simulações para o Personas e arquivos para o Receptor Data. Como posso ajudar hoje?"
    )


class DirectSpecialistAgent(BaseAgent):
    """Responde com a ficha real do especialista escolhido no Roster (sem desviar para o Professor)."""

    async def _run_async_impl(self, ctx: InvocationContext) -> AsyncGenerator[Event, None]:
        actions = EventActions()
        context = Context(ctx, event_actions=actions, node=self)
        role = str(context.state.get("cortex_target_agent", "") or "").strip().lower()
        if role not in DIRECT_SPECIALIST_ROLES:
            role = "coordinator"
        room = _ROOM_BY_ROLE[role]
        context.state["responding_agent"] = role
        context.state["responding_room"] = room
        record_office_trace(context.state, room, "COMPLETED", f"direct_{role}_card")
        yield Event(
            author=self.name,
            content=types.Content(role="model", parts=[types.Part(text=build_role_card(role, context.state))]),
            actions=actions,
            turn_complete=True,
        )


direct_specialist_agent = DirectSpecialistAgent(
    name="direct_specialist_agent",
    description="Ficha determinística de Security, Supervisor, Customer ou Coordinator quando escolhidos diretamente.",
)
