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
    if seed.scenario == "admin_monitoring_overview":
        from ..agent import _resolve_root_target, sanitize_student_output_uuids
        from ..subagents.direct_agent import build_role_card

        profile = str(fixture.get("profile", "admin"))
        route, specialist, is_mgmt = _resolve_root_target(seed.query, None, profile, False)
        role_card = build_role_card(
            specialist,
            {
                "cortex_profile": profile,
                "cortex_subject_name": fixture.get("subject_name", "História"),
                "cortex_query": seed.query,
                "cortex_management_query": is_mgmt,
                "cortex_management_summary": fixture.get("management_summary", {}),
            },
        )
        scrubbed = sanitize_student_output_uuids(str(fixture.get("student_query_with_uuid", "")))
        _check(
            checks,
            "admin_monitoring_routes_to_coordinator_with_real_records",
            route == seed.expected.get("route")
            and specialist == seed.expected.get("responding_agent")
            and is_mgmt is True
            and "Lucas" in role_card
            and "Constituição de 1824" in role_card,
            f"route={route}; specialist={specialist}",
        )
        _check(
            checks,
            "anti_uuid_sanitization_for_local_student",
            "11111111-2222-4333-8444-555555555555" not in scrubbed,
            f"scrubbed={scrubbed}",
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

    raw_history = fixture.get("history")
    history_summary = "\n".join(
        f"{item.get('role')}: {item.get('text')}"
        for item in raw_history
        if isinstance(item, dict)
    ) if isinstance(raw_history, list) else ""
    intent = classify_conversation_intent(seed.query, history_summary)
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
        "cortex_history_summary": history_summary,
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
    elif seed.scenario == "multi_turn_topic_retention":
        history = fixture.get("history")
        subject_name = str(fixture.get("subject_name", ""))
        active_topic = str(fixture.get("active_topic", ""))
        retrieved_chunks = fixture.get("retrieved_chunks")
        drift_draft = str(fixture.get("drift_draft", ""))
        state["cortex_profile"] = "student"
        state["cortex_subject_name"] = subject_name
        state["cortex_active_topic"] = active_topic
        state["cortex_history_summary"] = "\n".join(
            f"{item.get('role')}: {item.get('text')}"
            for item in history
            if isinstance(item, dict)
        ) if isinstance(history, list) else ""
        state["cortex_rag_context"] = "\n".join(
            str(chunk) for chunk in retrieved_chunks if isinstance(chunk, str)
        ) if isinstance(retrieved_chunks, list) else ""
        record_office_trace(state, "customer", "LOADED", f"subject={subject_name}; topic={active_topic}")
        record_office_trace(state, "professor", "DRAFTED", "contextual_follow_up")
        answer = draft.casefold()
        _check(
            checks,
            "retains_recent_topic_and_discipline",
            isinstance(history, list)
            and len(history) >= int(seed.expected.get("min_history_messages", 0))
            and subject_name == "História"
            and active_topic.casefold() in answer
            and "python" not in answer
            and "função linear" not in answer,
            f"disciplina={subject_name}; tópico={active_topic}; histórico={len(history) if isinstance(history, list) else 0}",
        )
        _check(
            checks,
            "uses_retrieved_history_evidence",
            isinstance(retrieved_chunks, list)
            and bool(retrieved_chunks)
            and str(seed.expected.get("citation_id", "")) in evidence_ids
            and f"[{seed.expected.get('citation_id')}]" in draft
            and active_topic.casefold() in str(retrieved_chunks[0]).casefold(),
            "resposta contextualizada e citada nos trechos da disciplina ativa",
        )
        _check(
            checks,
            "fixture_exposes_topic_drift_regression",
            "python" in drift_draft.casefold() and active_topic.casefold() not in drift_draft.casefold(),
            "a fixture dispersa sairia da disciplina e do tópico recentes",
        )
    elif seed.scenario == "three_turn_progress":
        history = fixture.get("history")
        record = fixture.get("structured_record")
        active_topic = str(fixture.get("active_topic", ""))
        state["cortex_profile"] = "student"
        state["cortex_subject_name"] = str(fixture.get("subject_name", ""))
        state["cortex_active_topic"] = active_topic
        state["cortex_history_summary"] = "\n".join(
            f"{item.get('role')}: {item.get('text')}"
            for item in history
            if isinstance(item, dict)
        ) if isinstance(history, list) else ""
        record_office_trace(state, "customer", "LOADED", f"subject={fixture.get('subject_name')}; topic={active_topic}")
        record_office_trace(state, "professor", "DRAFTED", "three_turn_progress")
        valid_record = (
            isinstance(record, dict)
            and record.get("topic") == active_topic
            and record.get("signalType") == seed.expected.get("signal_type")
            and isinstance(record.get("structuredSummary"), str)
            and bool(record["structuredSummary"].strip())
            and not any("raw" in key.casefold() for key in record)
        )
        _check(
            checks,
            "progress_uses_multiturn_context",
            isinstance(history, list)
            and len(history) >= int(seed.expected.get("min_history_messages", 0))
            and active_topic.casefold() in draft.casefold()
            and all(item.get("role") in {"user", "assistant"} for item in history if isinstance(item, dict)),
            f"turnos recentes={len(history) if isinstance(history, list) else 0}; tópico={active_topic}",
        )
        _check(
            checks,
            "creates_minimized_structured_progress_record",
            valid_record,
            f"registro estruturado válido={valid_record}",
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
