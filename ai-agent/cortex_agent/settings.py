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
os.environ.setdefault("LITELLM_LOCAL_MODEL_COST_MAP", "True")


def _ensure_local_no_proxy() -> None:
    for env_key in ("NO_PROXY", "no_proxy"):
        existing = [item.strip() for item in os.getenv(env_key, "").split(",") if item.strip()]
        for host in ("127.0.0.1", "localhost"):
            if host not in existing:
                existing.append(host)
        os.environ[env_key] = ",".join(existing)


_ensure_local_no_proxy()
logger = logging.getLogger(__name__)

CORTEX_MODEL_PROVIDER = os.getenv("CORTEX_MODEL_PROVIDER", "hybrid").strip().lower()
if CORTEX_MODEL_PROVIDER != "hybrid":
    raise ValueError("CORTEX_MODEL_PROVIDER deve ser 'hybrid'.")

GEMINI_PRIMARY_MODEL = os.getenv("GEMINI_PRIMARY_MODEL", "gemini-flash-latest").strip()
GEMINI_FALLBACK_MODEL = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-flash-lite-latest").strip()
OLLAMA_API_BASE = os.getenv("OLLAMA_API_BASE", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_FALLBACK_MODEL = (
    os.getenv("OLLAMA_FALLBACK_MODEL")
    or os.getenv("OLLAMA_MODEL")
    or "ollama_chat/qwen2.5:3b"
).strip()
OLLAMA_NUM_CTX = int(os.getenv("OLLAMA_NUM_CTX", "2048"))
OLLAMA_MAX_TOKENS = int(os.getenv("OLLAMA_MAX_TOKENS", "384"))
OLLAMA_NUM_GPU = int(os.getenv("OLLAMA_NUM_GPU", "99"))
OLLAMA_KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "30m").strip() or "30m"
OLLAMA_TIMEOUT_SECONDS = int(os.getenv("OLLAMA_TIMEOUT_SECONDS", "65"))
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
        async with httpx.AsyncClient(timeout=timeout_s, trust_env=False) as client:
            response = await client.get(f"{OLLAMA_API_BASE}/api/tags")
            return response.status_code == 200
    except Exception:
        return False


class CloudModelsUnavailable(RuntimeError):
    code = 503


VALID_MODEL_OVERRIDES = {"auto", "gemini", "gemini_lite", "ollama_local"}


@dataclass
class ModelUsage:
    source_mode: str = "gemini"
    model_used: str = GEMINI_PRIMARY_MODEL
    model_override: str = "auto"
    selection_mode: str = "auto"
    fallback_reason: str = ""
    prompt_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0
    llm_elapsed_s: float = 0.0
    tokens_per_second: float | None = None

    def use_gemini_lite(self, reason: str = "") -> None:
        if self.source_mode == "gemini":
            self.source_mode = "gemini_lite"
            self.model_used = GEMINI_FALLBACK_MODEL
        if reason and not self.fallback_reason:
            self.fallback_reason = reason

    def use_ollama(self, reason: str = "") -> None:
        self.source_mode = "ollama_local"
        self.model_used = OLLAMA_FALLBACK_MODEL
        if reason and not self.fallback_reason:
            self.fallback_reason = reason

    def record_llm_response(self, response: LlmResponse, elapsed_s: float) -> None:
        if elapsed_s > 0:
            self.llm_elapsed_s += elapsed_s
        meta = getattr(response, "usage_metadata", None)
        p_tok = 0
        o_tok = 0
        t_tok = 0
        if meta is not None:
            p_tok = int(
                getattr(meta, "prompt_token_count", None)
                or (meta.get("prompt_token_count") if isinstance(meta, dict) else 0)
                or 0
            )
            o_tok = int(
                getattr(meta, "candidates_token_count", None)
                or (meta.get("candidates_token_count") if isinstance(meta, dict) else 0)
                or 0
            )
            t_tok = int(
                getattr(meta, "total_token_count", None)
                or (meta.get("total_token_count") if isinstance(meta, dict) else 0)
                or (p_tok + o_tok)
            )
        if o_tok == 0 and response.content and response.content.parts:
            text_chunks = " ".join(p.text or "" for p in response.content.parts).strip()
            if text_chunks:
                o_tok = max(1, round(len(text_chunks.split()) * 1.35))
                if t_tok == 0:
                    t_tok = p_tok + o_tok
        self.prompt_tokens += max(0, p_tok)
        self.output_tokens += max(0, o_tok)
        self.total_tokens += max(0, t_tok or (p_tok + o_tok))
        if self.output_tokens > 0 and self.llm_elapsed_s > 0.05:
            self.tokens_per_second = round(self.output_tokens / self.llm_elapsed_s, 1)


_active_model_usage: contextvars.ContextVar[ModelUsage | None] = contextvars.ContextVar(
    "cortex_model_usage",
    default=None,
)


def begin_model_usage(model_override: str = "auto") -> tuple[ModelUsage, contextvars.Token[ModelUsage | None]]:
    normalized = (model_override or "auto").strip().lower()
    if normalized not in VALID_MODEL_OVERRIDES:
        normalized = "auto"
    if normalized == "gemini":
        usage = ModelUsage(
            source_mode="gemini",
            model_used=GEMINI_PRIMARY_MODEL,
            model_override="gemini",
            selection_mode="manual",
        )
    elif normalized == "gemini_lite":
        usage = ModelUsage(
            source_mode="gemini_lite",
            model_used=GEMINI_FALLBACK_MODEL,
            model_override="gemini_lite",
            selection_mode="manual",
        )
    elif normalized == "ollama_local":
        usage = ModelUsage(
            source_mode="ollama_local",
            model_used=OLLAMA_FALLBACK_MODEL,
            model_override="ollama_local",
            selection_mode="manual",
        )
    else:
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
        if isinstance(current := error, httpx.HTTPStatusError):
            req_url = str(getattr(getattr(current, "request", None), "url", "") or "")
            if "/internal/ai/" in req_url:
                return False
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
        force_primary = bool(usage and usage.model_override == "gemini")
        start_with_lite = bool(
            usage
            and (
                usage.model_override == "gemini_lite"
                or usage.source_mode == "gemini_lite"
                or (not force_primary and _is_model_in_cooldown(primary_model.model))
            )
        )

        if not start_with_lite:
            try:
                t0 = time.perf_counter()
                responses = await self._collect_tier(
                    primary_model,
                    primary_vertex,
                    use_vertex,
                    llm_request,
                    stream,
                    timeout_s=8.0 if force_primary else 6.0,
                )
                elapsed_s = time.perf_counter() - t0
                for idx, response in enumerate(responses):
                    if usage and (idx == len(responses) - 1 or getattr(response, "usage_metadata", None) is not None):
                        usage.record_llm_response(response, elapsed_s if idx == len(responses) - 1 else 0.0)
                    yield response
                return
            except Exception as primary_error:
                if not is_retryable_model_error(primary_error):
                    raise
                _mark_model_cooldown(primary_model.model)
                if usage:
                    usage.use_gemini_lite("gemini_primary_rate_limited")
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

        for attempt in range(2):
            try:
                t1 = time.perf_counter()
                responses = await self._collect_tier(
                    fallback_model,
                    fallback_vertex,
                    use_vertex,
                    llm_request,
                    stream,
                    timeout_s=12.0,
                )
                elapsed_lite = time.perf_counter() - t1
                break
            except Exception as fallback_error:
                if not is_retryable_model_error(fallback_error):
                    raise
                if attempt == 0 and not isinstance(fallback_error, (TimeoutError, asyncio.TimeoutError)):
                    logger.info(
                        "Modelo backup %s com erro transitorio (%s); aguardando 1.2s para nova tentativa.",
                        GEMINI_FALLBACK_MODEL,
                        type(fallback_error).__name__,
                    )
                    await asyncio.sleep(1.2)
                    continue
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
            for idx, response in enumerate(responses):
                if idx == len(responses) - 1 or getattr(response, "usage_metadata", None) is not None:
                    usage.record_llm_response(response, elapsed_lite if idx == len(responses) - 1 else 0.0)
        for response in responses:
            yield response


CLOUD_MODEL = CascadingGemini()
LOCAL_FALLBACK_MODEL = LiteLlm(
    model=OLLAMA_FALLBACK_MODEL,
    api_base=OLLAMA_API_BASE,
    timeout=OLLAMA_TIMEOUT_SECONDS,
    temperature=0.2,
    max_tokens=OLLAMA_MAX_TOKENS,
    num_ctx=OLLAMA_NUM_CTX,
    num_gpu=OLLAMA_NUM_GPU,
    keep_alive=OLLAMA_KEEP_ALIVE,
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
    meta: dict[str, Any] = {
        "sourceMode": usage.source_mode,
        "modelUsed": usage.model_used,
        "isAiGenerated": True,
        "selectionMode": usage.selection_mode,
        "usage": {
            "promptTokens": usage.prompt_tokens,
            "outputTokens": usage.output_tokens,
            "totalTokens": usage.total_tokens,
            "tokensPerSecond": usage.tokens_per_second,
        },
    }
    if usage.fallback_reason:
        meta["fallbackReason"] = usage.fallback_reason
    return meta