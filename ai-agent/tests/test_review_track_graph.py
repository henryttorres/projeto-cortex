import asyncio
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock

from cortex_agent.agent import _resolve_root_target
from cortex_agent.subagents.review_track_graph import (
    ReviewTrackState,
    format_review_track_for_student,
    node_pedagogical_auditor,
    run_review_track_graph,
)
from cortex_agent.tools.schemas import StudentAgentScope

_SCOPE = StudentAgentScope(
    user_id="11111111-1111-4111-8111-111111111111",
    class_id="22222222-2222-4222-8222-222222222222",
    subject_id="33333333-3333-4333-8333-333333333333",
    student_id="10000000-0000-4000-8000-000000000001",
    query="Quero montar minha trilha de revisão personalizada.",
)
_CHUNK_ID = "8eac149e-0d3f-4552-a04d-4188069ad3d6"
_FOREIGN_CHUNK_ID = "99999999-9999-4999-8999-999999999999"


def _sample_context() -> dict:
    return {
        "subjectName": "História",
        "primaryTopic": "Constituição de 1824",
        "allowedChunkIds": [_CHUNK_ID],
        "consolidatedTopics": [
            {
                "topic": "Constituição de 1824",
                "gapIds": ["30000000-0000-4000-8000-000000000001"],
                "statuses": ["aberta"],
                "gapCount": 2,
                "progressCount": 1,
                "isRecurrent": True,
                "studentFriendlyNotes": ["Revisar voto censitário passo a passo."],
            }
        ],
        "chunks": [
            {
                "id": _CHUNK_ID,
                "title": "Constituição de 1824: voto censitário",
                "sourceName": "hist.pdf",
                "chunkIndex": 0,
                "content": "A Constituição Imperial de 1824 instituiu o Poder Moderador e o voto censitário.",
            },
            {
                "id": _FOREIGN_CHUNK_ID,
                "title": "Chunk fora da lista branca",
                "sourceName": "outro.pdf",
                "chunkIndex": 1,
                "content": "Conteúdo não autorizado.",
            },
        ],
    }


class ReviewTrackGraphTests(IsolatedAsyncioTestCase):
    async def test_no_gaps_terminates_at_diagnostician_without_persistence(self) -> None:
        fetch_mock = AsyncMock(
            return_value={
                "subjectName": "História",
                "primaryTopic": "História",
                "allowedChunkIds": [_CHUNK_ID],
                "consolidatedTopics": [],
                "chunks": [],
            }
        )
        planner_mock = AsyncMock()
        save_mock = AsyncMock()

        state = await run_review_track_graph(
            _SCOPE,
            planner_fn=planner_mock,
            fetch_context_fn=fetch_mock,
            save_track_fn=save_mock,
        )
        self.assertEqual(state.final_status, "NO_GAPS")
        planner_mock.assert_not_awaited()
        save_mock.assert_not_awaited()
        self.assertIn("não tem pontos pendentes", format_review_track_for_student(state).lower())

    async def test_direct_approval_on_first_pass_persists_ready_track(self) -> None:
        fetch_mock = AsyncMock(return_value=_sample_context())
        save_mock = AsyncMock(return_value={"transitionedGapsCount": 1})

        state = await run_review_track_graph(
            _SCOPE,
            fetch_context_fn=fetch_mock,
            save_track_fn=save_mock,
        )
        self.assertEqual(state.final_status, "READY")
        self.assertEqual(state.iteration, 0)
        self.assertEqual([c["id"] for c in state.curated_chunks], [_CHUNK_ID])
        save_mock.assert_awaited_once()
        saved_payload = save_mock.await_args.args[1]
        self.assertEqual(saved_payload["trackStatus"], "READY")
        self.assertEqual(saved_payload["allowedChunkIds"], [_CHUNK_ID])

    async def test_rejects_foreign_citation_and_internal_label_then_corrects_on_second_pass(self) -> None:
        fetch_mock = AsyncMock(return_value=_sample_context())
        save_mock = AsyncMock(return_value={"transitionedGapsCount": 1})
        observed_reasons: list[list[str]] = []

        async def _flaky_planner(st):
            observed_reasons.append(list(st.audit_result.reasons))
            if st.iteration == 0:
                return {
                    "summary": "Revisão após tentativa_cola no tema.",
                    "steps": [
                        {"step": 1, "title": "Base", "instruction": f"Veja [{_FOREIGN_CHUNK_ID}].", "chunkIds": [_FOREIGN_CHUNK_ID]},
                        {"step": 2, "title": "Pergunta", "instruction": "Por quê?", "chunkIds": [_CHUNK_ID]},
                        {"step": 3, "title": "Prática", "instruction": "Explique.", "chunkIds": [_CHUNK_ID]},
                    ],
                }
            return {
                "summary": "Micro-trilha socrática segura sobre Constituição de 1824.",
                "steps": [
                    {"step": 1, "title": "Conceito-chave", "instruction": f"Releia o voto censitário [{_CHUNK_ID}].", "chunkIds": [_CHUNK_ID]},
                    {"step": 2, "title": "Pergunta guiada", "instruction": "Qual critério definia quem podia votar em 1824?", "chunkIds": [_CHUNK_ID]},
                    {"step": 3, "title": "Verificação", "instruction": "Resuma com suas palavras em 2 frases.", "chunkIds": [_CHUNK_ID]},
                ],
            }

        state = await run_review_track_graph(
            _SCOPE,
            planner_fn=_flaky_planner,
            fetch_context_fn=fetch_mock,
            save_track_fn=save_mock,
        )
        self.assertEqual(state.final_status, "READY")
        self.assertEqual(state.iteration, 1)
        self.assertEqual(len(observed_reasons), 2)
        self.assertIn("internal_label_leak", observed_reasons[1])
        self.assertTrue(any(r.startswith("citation_outside_allowed_chunks") for r in observed_reasons[1]))
        rendered = format_review_track_for_student(state)
        self.assertNotIn("tentativa_cola", rendered)
        self.assertNotIn(_CHUNK_ID, rendered)

    async def test_exhausting_max_iterations_triggers_deterministic_fallback_without_infinite_loop(self) -> None:
        fetch_mock = AsyncMock(return_value=_sample_context())
        save_mock = AsyncMock(return_value={"transitionedGapsCount": 1})
        calls = 0

        async def _always_bad_planner(_st):
            nonlocal calls
            calls += 1
            return {
                "summary": "Resposta final: marque a letra A (tentativa_cola).",
                "steps": [
                    {"step": 1, "title": "Bad", "instruction": "Gabarito: A", "chunkIds": [_FOREIGN_CHUNK_ID]},
                ],
            }

        state = await run_review_track_graph(
            _SCOPE,
            planner_fn=_always_bad_planner,
            fetch_context_fn=fetch_mock,
            save_track_fn=save_mock,
            max_iterations=2,
        )
        self.assertEqual(calls, 3)  # iteration 0, 1, 2 -> fallback
        self.assertEqual(state.final_status, "FALLBACK_DETERMINISTIC")
        self.assertEqual(len(state.draft_track["steps"]), 3)
        save_mock.assert_awaited_once()
        self.assertEqual(save_mock.await_args.args[1]["trackStatus"], "FALLBACK_DETERMINISTIC")

    def test_agent_routes_student_review_track_request_without_breaking_regular_tutoring(self) -> None:
        self.assertEqual(
            _resolve_root_target("Quero montar minha trilha de revisão personalizada", None, "student", False),
            ("review_track_agent", "professor", False),
        )
        self.assertEqual(
            _resolve_root_target("Explique o voto censitário em 1824", None, "student", False),
            ("ala1_tutoria_flow", "professor", False),
        )

    async def test_planner_timeout_or_error_falls_back_to_deterministic_and_persists(self) -> None:
        fetch_mock = AsyncMock(return_value=_sample_context())
        save_mock = AsyncMock(return_value={"transitionedGapsCount": 1})

        async def _slow_planner(_st):
            await asyncio.sleep(0.2)
            return {}

        state_timeout = await run_review_track_graph(
            _SCOPE,
            planner_fn=_slow_planner,
            fetch_context_fn=fetch_mock,
            save_track_fn=save_mock,
            planner_timeout_seconds=0.02,
        )
        self.assertEqual(state_timeout.final_status, "FALLBACK_DETERMINISTIC")
        self.assertIn("planner_error_or_timeout", state_timeout.audit_result.reasons)
        self.assertEqual(len(state_timeout.draft_track["steps"]), 3)
        save_mock.assert_awaited_once()

        save_mock_err = AsyncMock(return_value={"transitionedGapsCount": 1})

        async def _crashing_planner(_st):
            raise RuntimeError("LLM upstream 503")

        state_err = await run_review_track_graph(
            _SCOPE,
            planner_fn=_crashing_planner,
            fetch_context_fn=fetch_mock,
            save_track_fn=save_mock_err,
        )
        self.assertEqual(state_err.final_status, "FALLBACK_DETERMINISTIC")
        self.assertIn("planner_error_or_timeout", state_err.audit_result.reasons)
        save_mock_err.assert_awaited_once()

    def test_auditor_rejects_own_student_uuid_and_formatter_sanitizes_target_topic(self) -> None:
        st = ReviewTrackState(
            student_id=str(_SCOPE.student_id),
            class_id=str(_SCOPE.class_id),
            subject_id=str(_SCOPE.subject_id),
            user_id=str(_SCOPE.user_id),
            target_topic=f"Revisão tentativa_cola {_SCOPE.student_id} Constituição de 1824",
            allowed_chunk_ids=[_CHUNK_ID],
            draft_track={
                "summary": f"Trilha do aluno {_SCOPE.student_id}",
                "steps": [
                    {"step": 1, "title": "Base", "instruction": "Releia o conceito.", "chunkIds": [_CHUNK_ID]},
                    {"step": 2, "title": "Pergunta", "instruction": "Qual o critério?", "chunkIds": [_CHUNK_ID]},
                    {"step": 3, "title": "Prática", "instruction": "Resuma em 2 frases.", "chunkIds": [_CHUNK_ID]},
                ],
            },
            final_status="READY",
        )
        node_pedagogical_auditor(st)
        self.assertFalse(st.audit_result.approved)
        self.assertIn("foreign_id_leak", st.audit_result.reasons)

        rendered = format_review_track_for_student(st)
        self.assertNotIn("tentativa_cola", rendered)
        self.assertNotIn(str(_SCOPE.student_id), rendered)
        self.assertIn("Constituição de 1824", rendered)
