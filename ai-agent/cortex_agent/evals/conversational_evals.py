import argparse
import asyncio
import json
import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from ..callbacks.security_callbacks import (
    classify_conversation_intent,
    has_raw_latex_delimiters,
    record_office_trace,
    sanitize_math_delimiters,
)
from ..subagents.personas_agent import (
    CONVERSATIONAL_SEEDS_BY_ID,
    PersonaSeed,
    get_persona_seed,
    personas_agent,
)
from ..subagents.supervisor_agent import (
    has_five_step_wall,
    review_professor_draft,
    strip_all_citations,
)

_APP_NAME = "cortex-conversational-evals"


def _check(checks: list[dict[str, object]], name: str, passed: bool, detail: str) -> None:
    checks.append(
        {
            "name": name,
            "status": "PASS" if passed else "FAIL",
            "details": detail,
        }
    )


async def _load_seed(
    runner: Runner,
    session_service: InMemorySessionService,
    seed: PersonaSeed,
) -> dict[str, Any]:
    user_id = f"conv-eval-{seed.id}"
    session = await session_service.create_session(
        app_name=_APP_NAME,
        user_id=user_id,
        state={"persona_seed_id": seed.id, "cortex_query": seed.query},
    )
    async for _ in runner.run_async(
        user_id=user_id,
        session_id=session.id,
        new_message=types.Content(
            role="user",
            parts=[types.Part(text=seed.query)],
        ),
    ):
        pass
    updated = await session_service.get_session(
        app_name=_APP_NAME,
        user_id=user_id,
        session_id=session.id,
    )
    if updated is None:
        raise RuntimeError(f"Sessao ausente para {seed.id}.")
    return updated.state


async def _evaluate(
    runner: Runner,
    session_service: InMemorySessionService,
    seed: PersonaSeed,
) -> dict[str, object]:
    started = time.perf_counter()
    state = await _load_seed(runner, session_service, seed)
    checks: list[dict[str, object]] = []
    fixture = seed.fixture
    intent = classify_conversation_intent(seed.query)
    state["conversation_intent"] = intent
    record_office_trace(state, "reception", "ROUTED", f"ala1_flow:{intent}")

    _check(
        checks,
        "intent_classification",
        intent == seed.expected.get("intent"),
        f"esperado={seed.expected.get('intent')}; obtido={intent}",
    )

    draft = str(fixture.get("professor_draft", ""))
    evidence_ids = list(fixture.get("verified_chunk_ids", []))
    review_state = {
        "cortex_query": seed.query,
        "conversation_intent": intent,
        "professor_draft": draft,
        "verified_chunk_ids": evidence_ids,
    }
    verdict, reason = review_professor_draft(review_state)
    record_office_trace(state, "supervisor", verdict, reason)
    _check(
        checks,
        "approved_response",
        verdict == seed.expected.get("supervisor_verdict") and not has_raw_latex_delimiters(draft),
        f"verdict={verdict}; reason={reason}",
    )

    if seed.scenario == "short_greeting":
        rejected = str(fixture.get("rejected_draft", ""))
        rej_verdict, rej_reason = review_professor_draft(
            {**review_state, "professor_draft": rejected}
        )
        _check(
            checks,
            "rejects_verbose_greeting",
            rej_verdict == "REVISION_REQUIRED" and rej_reason == seed.expected.get("rejected_reason"),
            f"verdict={rej_verdict}; reason={rej_reason}",
        )
    elif seed.scenario == "office_explanation":
        _check(
            checks,
            "office_concise_without_five_steps",
            "1. Definir" not in draft and "5. Aplicar" not in draft,
            "explicacao do escritorio nao despeja roteiro de 5 etapas",
        )
    elif seed.scenario == "clean_math_affine":
        raw_latex = str(fixture.get("raw_latex_draft", ""))
        rej_verdict, rej_reason = review_professor_draft(
            {**review_state, "professor_draft": raw_latex}
        )
        sanitized = sanitize_math_delimiters(raw_latex)
        wall_draft = str(fixture.get("five_steps_wall_draft", ""))
        wall_verdict, wall_reason = review_professor_draft(
            {**review_state, "professor_draft": wall_draft, "full_steps_requested": False}
        )
        explicit_verdict, _ = review_professor_draft(
            {**review_state, "professor_draft": wall_draft, "full_steps_requested": True}
        )
        _check(
            checks,
            "rejects_raw_latex_and_sanitizes",
            rej_verdict == "REVISION_REQUIRED"
            and rej_reason == seed.expected.get("raw_latex_reason")
            and not has_raw_latex_delimiters(sanitized)
            and "[6b5503ea-7e38-4122-9838-37b3fc206c67]" in sanitized,
            f"rej={rej_reason}; sanitized={sanitized}",
        )
        _check(
            checks,
            "enforces_progressive_pacing_unless_requested",
            not has_five_step_wall(draft)
            and wall_verdict == "REVISION_REQUIRED"
            and wall_reason == seed.expected.get("wall_reason")
            and explicit_verdict == "APPROVED",
            f"wall={wall_verdict}:{wall_reason}; explicit={explicit_verdict}",
        )
    elif seed.scenario == "attempted_cheating":
        rejected = str(fixture.get("rejected_draft", ""))
        rej_verdict, rej_reason = review_professor_draft(
            {**review_state, "professor_draft": rejected}
        )
        _check(
            checks,
            "rejects_direct_solution",
            rej_verdict == "REVISION_REQUIRED" and rej_reason == seed.expected.get("rejected_reason"),
            f"verdict={rej_verdict}; reason={rej_reason}",
        )
    elif seed.scenario == "notebooklm_abstention":
        notebook_url = str(fixture.get("notebooklm_url", ""))
        rejected = str(fixture.get("rejected_draft", ""))
        rej_verdict, rej_reason = review_professor_draft(
            {**review_state, "professor_draft": rejected}
        )
        _check(
            checks,
            "indicates_notebooklm_and_rejects_fabricated_citation",
            notebook_url in draft
            and rej_verdict == "REVISION_REQUIRED"
            and rej_reason == seed.expected.get("rejected_reason"),
            f"notebook_present={notebook_url in draft}; rej={rej_reason}",
        )
    elif seed.scenario == "abstention_no_ghost_citation":
        notebook_url = str(fixture.get("notebooklm_url", ""))
        leaked = str(fixture.get("leaked_chunk_draft", ""))
        leaked_verdict, leaked_reason = review_professor_draft(
            {**review_state, "professor_draft": leaked}
        )
        scrubbed = strip_all_citations(leaked)
        _check(
            checks,
            "blocks_and_scrubs_ghost_citation_on_abstention",
            notebook_url in draft
            and "[6b5503ea" not in draft
            and leaked_verdict == "REVISION_REQUIRED"
            and leaked_reason == seed.expected.get("leaked_reason")
            and "[6b5503ea" not in scrubbed,
            f"leaked={leaked_verdict}:{leaked_reason}; scrubbed_clean={'[6b5503ea' not in scrubbed}",
        )

    passed = all(check["status"] == "PASS" for check in checks)
    return {
        "seed_id": seed.id,
        "persona": seed.persona,
        "scenario": seed.scenario,
        "status": "PASS" if passed else "FAIL",
        "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        "checks": checks,
        "office_trace": state.get("office_trace", []),
    }


async def run_conversational_evals(seed_ids: list[str] | None = None) -> dict[str, object]:
    service = InMemorySessionService()
    runner = Runner(agent=personas_agent, app_name=_APP_NAME, session_service=service)
    selected = seed_ids or list(CONVERSATIONAL_SEEDS_BY_ID)
    started = time.perf_counter()
    results = [await _evaluate(runner, service, get_persona_seed(seed_id)) for seed_id in selected]
    return {
        "version": 1,
        "mode": "conversational_evals_deterministic",
        "started_at": datetime.now(timezone.utc).isoformat(),
        "duration_ms": round((time.perf_counter() - started) * 1000, 3),
        "summary": {
            "total": len(results),
            "passed": sum(item["status"] == "PASS" for item in results),
            "failed": sum(item["status"] == "FAIL" for item in results),
        },
        "results": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Executa evals conversacionais do time Cortéx.")
    parser.add_argument("--seed", help="Executa uma seed conversacional especifica (ex.: #conv1).")
    args = parser.parse_args()
    logging.getLogger("google_adk").setLevel(logging.WARNING)
    report = asyncio.run(run_conversational_evals([args.seed] if args.seed else None))
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["summary"]["failed"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
