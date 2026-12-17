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

    async def test_admin_mode_sees_real_student_interactions_and_never_routes_to_professor(self):
        app_name = "admin-live-monitoring-test"
        sessions = InMemorySessionService()
        runner = Runner(agent=root_agent, app_name=app_name, session_service=sessions)
        for query in (
            "como está a interação com o aluno Lucas?",
            "tem aluno interagindo agora?",
        ):
            with self.subTest(query=query):
                session = await sessions.create_session(
                    app_name=app_name,
                    user_id="admin-test",
                    state={
                        "cortex_profile": "admin",
                        "cortex_simulate_student": False,
                        "cortex_subject_name": "História",
                        "cortex_management_summary": {
                            "className": "2º ano A",
                            "subjectName": "História",
                            "recordCount": 2,
                            "signalCounts": {"progresso": 1, "tentativa_cola": 1},
                            "gapCounts": {"tentativa_cola": 1},
                            "recentInteractions": [
                                {
                                    "studentName": "Lucas",
                                    "topic": "Constituição de 1824",
                                    "signalType": "tentativa_cola",
                                    "status": "registrado",
                                    "summary": "Pedido de resposta pronta relacionado a Constituição de 1824.",
                                    "timestamp": "2026-12-05T01:30:00.000Z",
                                }
                            ],
                            "recentGapAlerts": [
                                {
                                    "kind": "tentativa_cola",
                                    "studentName": "Lucas",
                                    "description": "Tentativa de obter resposta pronta durante o estudo guiado.",
                                    "timestamp": "2026-12-05T01:30:00.000Z",
                                }
                            ],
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
                            parts=[types.Part(text=query)],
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
                self.assertIn("Lucas", response_text)
                self.assertIn("Constituição de 1824", response_text)
                self.assertIn("pedido de resposta pronta", response_text)
                self.assertNotIn("tentativa_cola", response_text)
                self.assertNotIn("LearningGap", response_text)
                self.assertFalse(
                    any(event.author in {"professor_agent", "supervisor_agent"} for event in events)
                )

    def test_local_ollama_agent_strips_uuids_from_prompt_and_student_output(self):
        from types import SimpleNamespace
        from google.adk.models.llm_request import LlmRequest
        from google.adk.models.llm_response import LlmResponse
        from cortex_agent.agent import (
            _before_local_model,
            _prepare_local_prompt_state,
            _sanitize_local_after_model,
            local_ollama_agent,
            sanitize_student_output_uuids,
        )

        self.assertNotIn("Tutor local", local_ollama_agent.instruction)
        self.assertIn("{cortex_class_name?}", local_ollama_agent.instruction)
        self.assertIn("{cortex_local_rag_context?}", local_ollama_agent.instruction)

        raw_uuid = "11111111-2222-4333-8444-555555555555"
        ctx = SimpleNamespace(
            state={
                "cortex_profile": "student",
                "cortex_class_name": "2º ano A",
                "cortex_subject_name": "História",
                "cortex_query": f"Explique turma {raw_uuid}",
                "cortex_rag_context": f"[chunkId={raw_uuid} · Constituição] Texto histórico.",
                "cortex_history_summary": f"Usuario: oi {raw_uuid}",
            }
        )
        _prepare_local_prompt_state(ctx.state)
        self.assertNotIn(raw_uuid, ctx.state["cortex_local_rag_context"])
        self.assertNotIn(raw_uuid, ctx.state["cortex_query"])
        self.assertNotIn(raw_uuid, ctx.state["cortex_history_summary"])

        req = LlmRequest(
            contents=[types.Content(role="user", parts=[types.Part(text=f"Ajuda ({raw_uuid})")])]
        )
        self.assertIsNone(_before_local_model(ctx, req))
        rendered_req = "\n".join(p.text or "" for c in req.contents for p in (c.parts or []))
        self.assertNotIn(raw_uuid, rendered_req)

        resp = LlmResponse(
            content=types.Content(
                role="model",
                parts=[
                    types.Part(
                        text=f"Aqui é o Tutor local. Veja Fonte verificada #6b5503ea e ({raw_uuid})."
                    )
                ],
            )
        )
        self.assertIsNone(_sanitize_local_after_model(ctx, resp))
        out_text = resp.content.parts[0].text
        self.assertNotIn("Tutor local", out_text)
        self.assertNotIn(raw_uuid, out_text)
        self.assertIn("Fonte verificada #6b5503ea", out_text)
        self.assertEqual(
            sanitize_student_output_uuids(
                f"Consulte Fonte verificada #abcd1234 ou https://notebook.google.com/notebook/{raw_uuid} ({raw_uuid})."
            ),
            "Consulte Fonte verificada #abcd1234 ou Caderno NotebookLM oficial da disciplina.",
        )


if __name__ == "__main__":
    unittest.main()
