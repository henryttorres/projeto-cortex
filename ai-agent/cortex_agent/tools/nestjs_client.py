import os

from typing import Any

import httpx
from google.adk.tools import ToolContext
from pydantic import TypeAdapter, ValidationError

from .schemas import (
    AgentScope,
    ClassDiagnosis,
    LearningGapRecord,
    RagChunk,
    StudentAgentScope,
    StudentContextResponse,
)


def get_scope(tool_context: ToolContext) -> AgentScope:
    state = tool_context.state
    return AgentScope(
        user_id=str(state.get("cortex_user_id", "")),
        class_id=str(state.get("cortex_class_id", "")),
        subject_id=str(state.get("cortex_subject_id", "")),
        query=str(state.get("cortex_query", "")),
    )


def try_get_scope(tool_context: ToolContext) -> AgentScope | None:
    try:
        return get_scope(tool_context)
    except ValidationError:
        return None


async def _get(path: str, scope: AgentScope, query: str | None = None) -> object:
    token = os.environ.get("CORTEX_INTERNAL_TOKEN", "")
    if not token:
        raise RuntimeError("CORTEX_INTERNAL_TOKEN não está configurado no agente.")
    base_url = os.environ.get("CORTEX_BACKEND_URL", "http://127.0.0.1:3001/api").rstrip("/")
    params: dict[str, str] = {"userId": str(scope.user_id), "subjectId": str(scope.subject_id)}
    if query:
        params["query"] = query
    async with httpx.AsyncClient(base_url=base_url, timeout=12.0) as client:
        response = await client.get(
            path,
            params=params,
            headers={"X-Cortex-Internal-Token": token},
        )
        response.raise_for_status()
        return response.json()


async def search_rag_chunks(scope: AgentScope, query: str) -> list[RagChunk]:
    result = await _get(
        f"/internal/ai/classes/{scope.class_id}/rag-chunks",
        scope,
        query,
    )
    return TypeAdapter(list[RagChunk]).validate_python(result)


async def get_learning_gaps(scope: AgentScope) -> list[LearningGapRecord]:
    result = await _get(
        f"/internal/ai/classes/{scope.class_id}/learning-gaps",
        scope,
    )
    return TypeAdapter(list[LearningGapRecord]).validate_python(result)


async def get_student_context(scope: StudentAgentScope) -> StudentContextResponse:
    result = await _get(
        f"/internal/ai/classes/{scope.class_id}/students/{scope.student_id}/context",
        scope,
    )
    return StudentContextResponse.model_validate(result)


async def _post(path: str, payload: dict[str, Any]) -> object:
    token = os.environ.get("CORTEX_INTERNAL_TOKEN", "")
    if not token:
        raise RuntimeError("CORTEX_INTERNAL_TOKEN não está configurado no agente.")
    base_url = os.environ.get("CORTEX_BACKEND_URL", "http://127.0.0.1:3001/api").rstrip("/")
    async with httpx.AsyncClient(base_url=base_url, timeout=15.0) as client:
        response = await client.post(
            path,
            json=payload,
            headers={"X-Cortex-Internal-Token": token},
        )
        response.raise_for_status()
        return response.json()


async def get_class_diagnosis(scope: AgentScope) -> ClassDiagnosis | None:
    result = await _get(
        f"/internal/ai/classes/{scope.class_id}/diagnosis",
        scope,
    )
    return TypeAdapter(ClassDiagnosis | None).validate_python(result)


async def get_student_review_context(scope: StudentAgentScope) -> dict[str, Any]:
    result = await _get(
        f"/internal/ai/classes/{scope.class_id}/students/{scope.student_id}/review-context",
        scope,
    )
    if not isinstance(result, dict):
        raise ValueError("Resposta inválida de review-context do NestJS.")
    return result


async def save_student_review_track(
    scope: StudentAgentScope,
    payload: dict[str, Any],
) -> dict[str, Any]:
    body = {
        "userId": str(scope.user_id),
        "subjectId": str(scope.subject_id),
        **payload,
    }
    result = await _post(
        f"/internal/ai/classes/{scope.class_id}/students/{scope.student_id}/review-tracks",
        body,
    )
    if not isinstance(result, dict):
        raise ValueError("Resposta inválida ao salvar StudentReviewTrack no NestJS.")
    return result
