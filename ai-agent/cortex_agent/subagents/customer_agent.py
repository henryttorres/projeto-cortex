from collections.abc import AsyncGenerator

from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.adk.tools import ToolContext

from ..callbacks.security_callbacks import record_office_trace
from ..tools.customer_tool import load_student_context


class CustomerAgent(BaseAgent):
    async def _run_async_impl(
        self,
        ctx: InvocationContext,
    ) -> AsyncGenerator[Event, None]:
        actions = EventActions()
        callback_context = Context(ctx, event_actions=actions, node=self)
        state = callback_context.state
        previous_turns = int(state.get("turn_count", 0) or 0)
        state["turn_count"] = previous_turns + 1
        state["greeting_already_sent"] = bool(state.get("greeting_already_sent")) or previous_turns > 0

        if state.get("security_status") == "BLOCKED":
            record_office_trace(state, "customer", "SKIPPED", "security_block")
        elif state.get("customer_context_loaded"):
            record_office_trace(state, "customer", "REUSED", "multiturn_context_cached")
        elif isinstance(state.get("cortex_learning_gaps"), list):
            prefetched = state.get("cortex_learning_gaps", [])
            summary = "\n".join(
                f"- {item.get('kind', 'registro')}: {str(item.get('description', ''))[:240]}"
                for item in prefetched
                if isinstance(item, dict)
            ) or "Nenhuma lacuna registrada para esta disciplina."
            state["student_profile"] = {
                **({"className": str(state.get("cortex_class_name", "") or "")} if state.get("cortex_class_name") else {}),
                "subjectName": str(state.get("cortex_subject_name", "") or "Disciplina"),
            }
            state["learning_gaps_summary"] = summary
            state["customer_context_loaded"] = True
            record_office_trace(state, "customer", "LOADED", f"{len(prefetched)}_lacunas_prefetched")
        else:
            tool_context = ToolContext(ctx, event_actions=actions, node=self)
            result = await load_student_context(tool_context)
            loaded = bool(result["loaded"])
            state["customer_context_loaded"] = loaded
            status = "LOADED" if loaded else "SKIPPED"
            record_office_trace(
                state,
                "customer",
                status,
                str(result["message"]),
            )

        yield Event(
            author=self.name,
            actions=actions,
        )


customer_agent = CustomerAgent(
    name="customer_agent",
    description="Consulta no NestJS, sem escrita, o contexto pedagogico autorizado do estudante.",
)
