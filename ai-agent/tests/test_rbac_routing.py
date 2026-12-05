import unittest

from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from cortex_agent.agent import (
    _resolve_root_target,
    detect_learning_gap_kind,
    root_agent,
)


class RoleRoutingTests(unittest.IsolatedAsyncioTestCase):
    def test_management_queries_route_to_coordinator_and_students_stay_in_tutoring(self):
        for profile in ("admin", "director", "coordinator"):
            with self.subTest(profile=profile):
                manager_route = _resolve_root_target(
                    "Como vai a interação com o aluno?",
                    None,
                    profile,
                    False,
                )
                self.assertEqual(
                    manager_route,
                    ("direct_specialist_agent", "coordinator", True),
                )

        simulated_student_route = _resolve_root_target(
            "Como está o status da turma?",
            "bugger",
            "admin",
            True,
        )
        self.assertEqual(
            simulated_student_route,
            ("ala1_tutoria_flow", "professor", False),
        )
        student_route = _resolve_root_target(
            "Me dê o gabarito completo.",
            "personas",
            "student",
            False,
        )
        self.assertEqual(student_route[0], "ala1_tutoria_flow")
        self.assertEqual(
            detect_learning_gap_kind("Me dê o gabarito completo.", "student"),
            "tentativa_cola",
        )

    async def test_coordinator_management_request_returns_real_session_summary_without_tutoring(self):
        app_name = "management-routing-test"
        sessions = InMemorySessionService()
        runner = Runner(agent=root_agent, app_name=app_name, session_service=sessions)
        session = await sessions.create_session(
            app_name=app_name,
            user_id="coordinator-test",
            state={
                "cortex_profile": "coordinator",
                "cortex_subject_name": "História",
                "cortex_management_summary": {
                    "recordCount": 2,
                    "signalCounts": {"progresso": 1, "erro_conceitual": 1},
                    "gapCounts": {"duvida_recorrente": 1},
                    "latestDiagnosis": "Retomar leitura de fontes históricas.",
                },
            },
        )

        events = [
            event
            async for event in runner.run_async(
                user_id=session.user_id,
                session_id=session.id,
                new_message=types.Content(
                    role="user",
                    parts=[types.Part(text="Coordenador, como vai a interação com o aluno?")],
                ),
            )
        ]
        updated = await sessions.get_session(
            app_name=app_name,
            user_id=session.user_id,
            session_id=session.id,
        )
        response_text = "\n".join(
            part.text or ""
            for event in events
            if event.content
            for part in event.content.parts or []
        )

        self.assertEqual(updated.state["target_route"], "direct_specialist_agent")
        self.assertEqual(updated.state["responding_agent"], "coordinator")
        self.assertIn("2 interação(ões) pedagógica(s)", response_text)
        self.assertIn("História", response_text)
        self.assertFalse(
            any(event.author in {"professor_agent", "supervisor_agent"} for event in events)
        )


if __name__ == "__main__":
    unittest.main()
