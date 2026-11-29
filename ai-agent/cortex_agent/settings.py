import asyncio
import contextvars
import logging
import os
import re
import time
from collections.abc import AsyncGenerator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv
from google.adk.models.base_llm import BaseLlm
from google.adk.models.google_llm import Gemini
from google.adk.models.lite_llm import LiteLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.genai import types
from pydantic import PrivateAttr

load_dotenv(Path(__file__).with_name(".env"), override=False)
os.environ.setdefault("GOOGLE_GENAI_USE_VERTEXAI", "0")
logger = logging.getLogger(__name__)

CORTEX_MODEL_PROVIDER = os.getenv("CORTEX_MODEL_PROVIDER", "hybrid").strip().lower()
if CORTEX_MODEL_PROVIDER != "hybrid":
    raise ValueError("CORTEX_MODEL_PROVIDER deve ser 'hybrid'.")

GEMINI_PRIMARY_MODEL = os.getenv("GEMINI_PRIMARY_MODEL", "gemini-flash-latest").strip()
GEMINI_FALLBACK_MODEL = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-flash-lite-latest").strip()
OLLAMA_API_BASE = os.getenv("OLLAMA_API_BASE", "http://localhost:11434").rstrip("/")
OLLAMA_FALLBACK_MODEL = (
    os.getenv("OLLAMA_FALLBACK_MODEL")
    or os.getenv("OLLAMA_MODEL")
    or "ollama_chat/qwen2.5:3b"
).strip()
if not GEMINI_PRIMARY_MODEL or not GEMINI_FALLBACK_MODEL or not OLLAMA_API_BASE or not OLLAMA_FALLBACK_MODEL:
    raise ValueError("Configure os modelos Gemini e Ollama usados na cascata.")


TIER_COOLDOWN_SECONDS = float(os.getenv("CORTEX_MODEL_COOLDOWN_SECONDS", "45"))
_TIER_COOLDOWN_UNTIL: dict[str, float] = {}


def reset_model_cooldowns() -> None:
    _TIER_COOLDOWN_UNTIL.clear()


def _is_model_in_cooldown(model_name: str) -> bool:
    until = _TIER_COOLDOWN_UNTIL.get(model_name, 0.0)
    return time.monotonic() < until


def _mark_model_cooldown(model_name: str) -> None:
    if TIER_COOLDOWN_SECONDS > 0:
        _TIER_COOLDOWN_UNTIL[model_name] = time.monotonic() + TIER_COOLDOWN_SECONDS


async def is_ollama_reachable(timeout_s: float = 1.5) -> bool:
    try:
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            response = await client.get(f"{OLLAMA_API_BASE}/api/tags")
            return response.status_code == 200
    except Exception:
        return False


class CloudModelsUnavailable(RuntimeError):
    code = 503


@dataclass
class ModelUsage:
    source_mode: str = "gemini"
    model_used: str = GEMINI_PRIMARY_MODEL

    def use_gemini_lite(self) -> None:
        if self.source_mode == "gemini":
            self.source_mode = "gemini_lite"
            self.model_used = GEMINI_FALLBACK_MODEL

    def use_ollama(self) -> None:
        self.source_mode = "ollama_local"
        self.model_used = OLLAMA_FALLBACK_MODEL


_active_model_usage: contextvars.ContextVar[ModelUsage | None] = contextvars.ContextVar(
    "cortex_model_usage",
    default=None,
)


def begin_model_usage() -> tuple[ModelUsage, contextvars.Token[ModelUsage | None]]:
    usage = ModelUsage()
    return usage, _active_model_usage.set(usage)


def end_model_usage(token: contextvars.Token[ModelUsage | None]) -> None:
    _active_model_usage.reset(token)


def _resolve_gemini_client_kwargs() -> dict[str, Any]:
    use_vertex = os.getenv("GOOGLE_GENAI_USE_VERTEXAI", "0").strip().lower() in {"1", "true"}
    return {"vertexai": use_vertex}


def _error_codes(error: BaseException | str | int | None) -> tuple[set[int], set[str]]:
    numeric_codes: set[int] = set()
    named_codes: set[str] = set()
    if error is None:
        return numeric_codes, named_codes
    if not isinstance(error, BaseException):
        text = str(error).strip().upper()
        try:
            numeric_codes.add(int(text))
        except ValueError:
            if text:
                named_codes.add(text)
        return numeric_codes, named_codes

    visited: set[int] = set()
    current: BaseException | None = error
    while current is not None and id(current) not in visited:
        visited.add(id(current))
        for value in (
            getattr(current, "code", None),
            getattr(current, "status_code", None),
            getattr(current, "status", None),
        ):
            if value is None:
                continue
            try:
                numeric_codes.add(int(value))
            except (TypeError, ValueError):
                text = str(value).strip().upper()
                if text:
                    named_codes.add(text)
        response = getattr(current, "response", None)
        if response is not None:
            try:
                numeric_codes.add(int(getattr(response, "status_code", 0)))
            except (TypeError, ValueError):
                pass
        current = current.__cause__ or current.__context__
    return numeric_codes, named_codes


def is_not_found_model_error(error: BaseException | str | int | None) -> bool:
    numeric_codes, named_codes = _error_codes(error)
    if 404 in numeric_codes or bool(named_codes & {"404", "NOT_FOUND", "MODEL_NOT_FOUND"}):
        return True
    text = str(error or "").upper()
    return "NOT_FOUND" in text or "404" in text


def is_retryable_model_error(
    error: BaseException | str | int | None,
    extra_codes: set[int] | None = None,
) -> bool:
    retryable_codes = {400, 401, 403, 404, 408, 429, 500, 502, 503, 504} | (extra_codes or set())
    retryable_names = {
        "400",
        "401",
        "403",
        "404",
        "408",
        "429",
        "500",
        "502",
        "503",
        "504",
        "INVALID_ARGUMENT",
        "API_KEY_INVALID",
        "UNAUTHENTICATED",
        "PERMISSION_DENIED",
        "NOT_FOUND",
        "MODEL_NOT_FOUND",
        "RESOURCE_EXHAUSTED",
        "INTERNAL",
        "DEADLINE_EXCEEDED",
        "UNAVAILABLE",
        "SERVICE_UNAVAILABLE",
    }
    if extra_codes:
        retryable_names |= {str(code) for code in extra_codes}

    numeric_codes, named_codes = _error_codes(error)
    if (numeric_codes & retryable_codes) or (named_codes & retryable_names):
        return True

    if isinstance(error, BaseException):
        visited: set[int] = set()
        current: BaseException | None = error
        while current is not None and id(current) not in visited:
            visited.add(id(current))
            if isinstance(
                current,
                (
                    httpx.NetworkError,
                    httpx.TimeoutException,
                    httpx.HTTPStatusError,
                    ConnectionError,
                    TimeoutError,
                    OSError,
                ),
            ):
                return True
            if type(current).__name__ in {"ClientError", "ServerError", "APIError"}:
                return True
            msg = str(current).upper()
            if any(name in msg for name in retryable_names if not name.isdigit()):
                return True
            if re.search(r"\b(?:400|401|403|404|408|429|500|502|503|504)\b", msg):
                return True
            current = current.__cause__ or current.__context__
    return False


def is_local_model_unavailable(error: BaseException | str | int | None) -> bool:
    return is_retryable_model_error(error, extra_codes={500, 502, 504})


class CascadingGemini(BaseLlm):
    _primary: Gemini | None = PrivateAttr(default=None)
    _primary_vertex_fallback: Gemini | None = PrivateAttr(default=None)
    _fallback: Gemini | None = PrivateAttr(default=None)
    _fallback_vertex_fallback: Gemini | None = PrivateAttr(default=None)
    _last_client_kwargs: dict[str, Any] | None = PrivateAttr(default=None)

    def __init__(self) -> None:
        super().__init__(model=GEMINI_PRIMARY_MODEL)

    def _models(self) -> tuple[Gemini, Gemini, Gemini, Gemini, bool]:
        client_kwargs = _resolve_gemini_client_kwargs()
        if self._primary is None or self._fallback is None or self._last_client_kwargs != client_kwargs:
            retry_options = types.HttpRetryOptions(attempts=1)
            self._last_client_kwargs = dict(client_kwargs)
            self._primary = Gemini(
                model=GEMINI_PRIMARY_MODEL,
                retry_options=retry_options,
                client_kwargs=client_kwargs,
            )
            self._primary_vertex_fallback = Gemini(
                model="gemini-2.5-flash",
                retry_options=retry_options,
                client_kwargs=client_kwargs,
            )
            self._fallback = Gemini(
                model=GEMINI_FALLBACK_MODEL,
                retry_options=retry_options,
                client_kwargs=client_kwargs,
            )
            self._fallback_vertex_fallback = Gemini(
                model="gemini-2.5-flash-lite",
                retry_options=retry_options,
                client_kwargs=client_kwargs,
            )
        return (
            self._primary,
            self._primary_vertex_fallback,
            self._fallback,
            self._fallback_vertex_fallback,
            bool(client_kwargs.get("vertexai")),
        )

    async def _collect(
        self,
        model: Gemini,
        request: LlmRequest,
        stream: bool,
    ) -> list[LlmResponse]:
        updates: dict[str, Any] = {"model": model.model}
        if (
            model.model.startswith("gemini-2.5")
            and request.config is not None
            and request.config.thinking_config is not None
        ):
            updates["config"] = request.config.model_copy(
                update={
                    "thinking_config": types.ThinkingConfig(thinking_budget=0),
                }
            )
        scoped_request = request.model_copy(update=updates)
        responses: list[LlmResponse] = []
        async for response in model.generate_content_async(scoped_request, stream=stream):
            if response.error_code:
                if is_retryable_model_error(response.error_code):
                    raise CloudModelsUnavailable(response.error_message or response.error_code)
                raise RuntimeError(response.error_message or response.error_code)
            responses.append(response)
        return responses

    async def _collect_tier(
        self,
        primary_candidate: Gemini,
        vertex_candidate: Gemini,
        use_vertex: bool,
        request: LlmRequest,
        stream: bool,
        timeout_s: float = 9.0,
    ) -> list[LlmResponse]:
        try:
            return await asyncio.wait_for(
                self._collect(primary_candidate, request, stream),
                timeout=timeout_s,
            )
        except Exception as primary_error:
            if (
                use_vertex
                and primary_candidate.model != vertex_candidate.model
                and is_not_found_model_error(primary_error)
            ):
                logger.warning(
                    "Alias %s indisponivel na Vertex Express (404); tentando modelo equivalente %s.",
                    primary_candidate.model,
                    vertex_candidate.model,
                )
                return await asyncio.wait_for(
                    self._collect(vertex_candidate, request, stream),
                    timeout=timeout_s,
                )
            raise

    async def generate_content_async(
        self,
        llm_request: LlmRequest,
        stream: bool = False,
    ) -> AsyncGenerator[LlmResponse, None]:
        primary_model, primary_vertex, fallback_model, fallback_vertex, use_vertex = self._models()
        usage = _active_model_usage.get()
        start_with_lite = bool(
            (usage and usage.source_mode == "gemini_lite")
            or _is_model_in_cooldown(primary_model.model)
        )

        if not start_with_lite:
            try:
                responses = await self._collect_tier(
                    primary_model,
                    primary_vertex,
                    use_vertex,
                    llm_request,
                    stream,
                    timeout_s=6.0,
                )
                for response in responses:
                    yield response
                return
            except Exception as primary_error:
                if not is_retryable_model_error(primary_error):
                    raise
                _mark_model_cooldown(primary_model.model)
                logger.warning(
                    "Modelo primario %s indisponivel (%s code=%s msg=%s); alternando para %s.",
                    GEMINI_PRIMARY_MODEL,
                    type(primary_error).__name__,
                    getattr(primary_error, "code", getattr(primary_error, "status_code", None)),
                    str(primary_error)[:220],
                    GEMINI_FALLBACK_MODEL,
                )

        if _is_model_in_cooldown(fallback_model.model):
            logger.info("Modelo backup %s em cooldown recente; tentando verificacao rapida.", fallback_model.model)

        try:
            responses = await self._collect_tier(
                fallback_model,
                fallback_vertex,
                use_vertex,
                llm_request,
                stream,
                timeout_s=11.0,
            )
        except Exception as fallback_error:
            if not is_retryable_model_error(fallback_error):
                raise
            logger.warning(
                "Modelo backup %s indisponivel (%s code=%s msg=%s); acionando contingencia local.",
                GEMINI_FALLBACK_MODEL,
                type(fallback_error).__name__,
                getattr(fallback_error, "code", getattr(fallback_error, "status_code", None)),
                str(fallback_error)[:220],
            )
            raise CloudModelsUnavailable(
                f"{GEMINI_PRIMARY_MODEL} e {GEMINI_FALLBACK_MODEL} estao indisponiveis."
            ) from fallback_error

        if usage:
            usage.use_gemini_lite()
        for response in responses:
            yield response


CLOUD_MODEL = CascadingGemini()
LOCAL_FALLBACK_MODEL = LiteLlm(
    model=OLLAMA_FALLBACK_MODEL,
    api_base=OLLAMA_API_BASE,
    timeout=18,
    num_ctx=2048,
    max_tokens=512,
    keep_alive="5m",
)
MODEL_FAST = CLOUD_MODEL
MODEL_SMART = CLOUD_MODEL
MODEL = CLOUD_MODEL

retry_config = types.GenerateContentConfig(
    temperature=0.2,
    max_output_tokens=1280,
    thinking_config=types.ThinkingConfig(
        thinking_level=types.ThinkingLevel.LOW,
    ),
    http_options=types.HttpOptions(
        timeout=9500,
        retry_options=types.HttpRetryOptions(
            attempts=1,
            http_status_codes=[429, 503],
        ),
    ),
)


def get_generate_config(model: str | BaseLlm) -> types.GenerateContentConfig | None:
    if isinstance(model, LiteLlm):
        return None
    return retry_config


def source_metadata(usage: ModelUsage) -> dict[str, Any]:
    return {
        "sourceMode": usage.source_mode,
        "modelUsed": usage.model_used,
        "isAiGenerated": True,
    }