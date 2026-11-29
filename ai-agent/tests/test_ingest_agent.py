import base64
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from cortex_agent.agent import root_agent
from cortex_agent.callbacks.security_callbacks import sanitize_math_delimiters
from cortex_agent.settings import OLLAMA_FALLBACK_MODEL
from cortex_agent.subagents import ingest_agent as ingest_mod


class IngestAgentAndTruncationTests(IsolatedAsyncioTestCase):
    def test_sanitize_removes_truncated_trailing_citation_fragment(self) -> None:
        raw = "Minha especialidade principal aqui é a matemática e a 7]"
        self.assertEqual(
            sanitize_math_delimiters(raw),
            "Minha especialidade principal aqui é a matemática e a",
        )
        raw_unclosed = "Explicação curta sobre funções afins [6b5503ea-7e"
        self.assertEqual(
            sanitize_math_delimiters(raw_unclosed),
            "Explicação curta sobre funções afins",
        )
        valid = "Uma função afim segue f(x) = ax + b [6b5503ea-7e38-4122-9838-37b3fc206c67]."
        self.assertIn("[6b5503ea-7e38-4122-9838-37b3fc206c67]", sanitize_math_delimiters(valid))

    async def test_ingest_agent_transcribes_image_with_gemini_fallback(self) -> None:
        service = InMemorySessionService()
        runner = Runner(agent=root_agent, app_name="ingest-test", session_service=service)
        png_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\nfakepng").decode("ascii")
        session = await service.create_session(
            app_name="ingest-test",
            user_id="teacher-1",
            state={
                "cortex_mode": "ingest",
                "ingest_file_name": "diagrama.png",
                "ingest_mime_type": "image/png",
                "ingest_file_base64": png_b64,
            },
        )

        called_models: list[str] = []

        async def fake_generate(*, model, contents, config):
            called_models.append(model)
            if model == ingest_mod.INGEST_PRIMARY_MODEL:
                raise TimeoutError("503 UNAVAILABLE")
            return SimpleNamespace(text="## Slide 1\nMapa mental com $f(x)=ax+b$.")

        fake_client = SimpleNamespace(
            aio=SimpleNamespace(models=SimpleNamespace(generate_content=AsyncMock(side_effect=fake_generate)))
        )

        with patch.object(ingest_mod.genai, "Client", return_value=fake_client):
            events = [
                ev
                async for ev in runner.run_async(
                    user_id="teacher-1",
                    session_id=session.id,
                    new_message=types.Content(role="user", parts=[types.Part(text="Transcreva diagrama.png")]),
                )
            ]

        self.assertEqual(called_models, [ingest_mod.INGEST_PRIMARY_MODEL, ingest_mod.INGEST_FALLBACK_MODEL])
        final_text = "".join(p.text or "" for ev in events if ev.content for p in ev.content.parts or [])
        self.assertIn("## Slide 1", final_text)
        self.assertIn("f(x)=ax+b", final_text)
        self.assertNotIn("$", final_text)
        updated = await service.get_session(app_name="ingest-test", user_id="teacher-1", session_id=session.id)
        self.assertIsNotNone(updated)
        self.assertEqual(updated.state["modelUsed"], ingest_mod.INGEST_FALLBACK_MODEL)
        self.assertEqual([t["room"] for t in updated.state["office_trace"]], ["ingest", "ingest"])

    async def test_ingest_agent_falls_back_to_ollama_when_cloud_rate_limited(self) -> None:
        service = InMemorySessionService()
        runner = Runner(agent=root_agent, app_name="ingest-ollama", session_service=service)
        session = await service.create_session(
            app_name="ingest-ollama",
            user_id="teacher-2",
            state={
                "cortex_mode": "ingest",
                "ingest_file_name": "resumo.pdf",
                "ingest_mime_type": "application/pdf",
                "ingest_file_base64": base64.b64encode(b"%PDF-1.4 sample").decode("ascii"),
                "ingest_extracted_text": "Constituição de 1824 e voto censitário em dois graus.",
            },
        )

        fake_cloud = SimpleNamespace(
            aio=SimpleNamespace(models=SimpleNamespace(generate_content=AsyncMock(side_effect=RuntimeError("429 RESOURCE_EXHAUSTED"))))
        )
        fake_ollama_resp = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content="## Resumo\nSistema eleitoral em dois graus."))]
        )

        with (
            patch.object(ingest_mod.genai, "Client", return_value=fake_cloud),
            patch.object(ingest_mod.litellm, "acompletion", new_callable=AsyncMock, return_value=fake_ollama_resp),
        ):
            events = [
                ev
                async for ev in runner.run_async(
                    user_id="teacher-2",
                    session_id=session.id,
                    new_message=types.Content(role="user", parts=[types.Part(text="Organize resumo.pdf")]),
                )
            ]

        final_text = "".join(p.text or "" for ev in events if ev.content for p in ev.content.parts or [])
        self.assertIn("Sistema eleitoral", final_text)
        updated = await service.get_session(app_name="ingest-ollama", user_id="teacher-2", session_id=session.id)
        self.assertIsNotNone(updated)
        self.assertEqual(updated.state["sourceMode"], "ollama_local")
        self.assertEqual(updated.state["modelUsed"], OLLAMA_FALLBACK_MODEL)
