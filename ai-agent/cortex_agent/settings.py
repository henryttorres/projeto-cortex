import contextvars
import logging
import os
from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Any

import httpx
from google.adk.models.base_llm import BaseLlm
from google.adk.models.google_llm import Gemini
from google.adk.models.lite_llm import LiteLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.genai import types
from pydantic import PrivateAttr

os.environ.setdefault("GOOGLE_GENAI_USE_VERTEXAI", "0")
logger = logging.getLogger(__name__)

CORTEX_MODEL_PROVIDER = os.getenv("CORTEX_MODEL_PROVIDER", "hybrid").strip().lower()
if CORTEX_MODEL_PROVIDER != "hybrid":
    raise ValueError("CORTEX_MODEL_PROVIDER deve ser 'hybrid'.")

GEMINI_PRIMARY_MODEL = os.getenv("GEMINI_PRIMARY_MODEL", "gemini-flash-latest").strip()
GEMINI_FALLBACK_MODEL = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-flash-lite-latest").strip()
OLLAMA_API_BASE = os.getenv("OLLAMA_API_BASE", "http://localhost:11434").rstrip("/")
OLLAMA_FALLBACK_MODEL = os.getenv(
    "OLLAMA_FALLBACK_MODEL",
    "ollama_chat/qwen2.5:1.5b",
).strip()
if not GEMINI_PRIMARY_MODEL or not GEMINI_FALLBACK_MODEL or not OLLAMA_API_BASE or not OLLAMA_FALLBACK_MODEL:
    raise ValueError("Configure os modelos Gemini e Ollama usados na cascata.")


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


def is_retryable_model_error(
    error: BaseException | str | int | None,
    extra_codes: set[int] | None = None,
) -> bool:
    retryable_codes = {404, 429, 500, 502, 503, 504} | (extra_codes or set())
    retryable_names = {
        "404",
        "429",
        "500",
        "502",
        "503",
        "504",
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
    current: BaseException | None = error if isinstance(error, BaseException) else None
    if current is None:
        return str(error).upper() in retryable_names

    visited: set[int] = set()
    while current is not None and id(current) not in visited:
        visited.add(id(current))
        for value in (getattr(current, "code", None), getattr(current, "status_code", None)):
            try:
                if int(value) in retryable_codes:
                    return True
            except (TypeError, ValueError):
                if str(value).upper() in retryable_names:
                    return True
        response = getattr(current, "response", None)
        try:
            if int(getattr(response, "status_code", 0)) in retryable_codes:
                return True
        except (TypeError, ValueError):
            pass
        if isinstance(current, (httpx.NetworkError, httpx.TimeoutException, ConnectionError, TimeoutError, OSError)):
            return True
        current = current.__cause__ or current.__context__
    return False


def is_local_model_unavailable(error: BaseException | str | int | None) -> bool:
    return is_retryable_model_error(error, extra_codes={500, 502, 504})


class CascadingGemini(BaseLlm):
    _primary: Gemini | None = PrivateAttr(default=None)
    _fallback: Gemini | None = PrivateAttr(default=None)

    def __init__(self) -> None:
        super().__init__(model=GEMINI_PRIMARY_MODEL)

    def _models(self) -> tuple[Gemini, Gemini]:
        if self._primary is None or self._fallback is None:
            retry_options = types.HttpRetryOptions(attempts=1)
            self._primary = Gemini(model=GEMINI_PRIMARY_MODEL, retry_options=retry_options)
            self._fallback = Gemini(model=GEMINI_FALLBACK_MODEL, retry_options=retry_options)
        return self._primary, self._fallback

    async def _collect(
        self,
        model: Gemini,
        request: LlmRequest,
        stream: bool,
    ) -> list[LlmResponse]:
        scoped_request = request.model_copy(update={"model": model.model})
        responses: list[LlmResponse] = []
        async for response in model.generate_content_async(scoped_request, stream=stream):
            if response.error_code:
                if is_retryable_model_error(response.error_code):
                    raise CloudModelsUnavailable(response.error_message or response.error_code)
                raise RuntimeError(response.error_message or response.error_code)
            responses.append(response)
        return responses

    async def generate_content_async(
        self,
        llm_request: LlmRequest,
        stream: bool = False,
    ) -> AsyncGenerator[LlmResponse, None]:
        primary_model, fallback_model = self._models()
        try:
            responses = await self._collect(primary_model, llm_request, stream)
        except Exception as primary_error:
            if not is_retryable_model_error(primary_error):
                raise
            logger.warning(
                "Modelo primario %s indisponivel (%s code=%s msg=%s); alternando para %s.",
                GEMINI_PRIMARY_MODEL,
                type(primary_error).__name__,
                getattr(primary_error, "code", getattr(primary_error, "status_code", None)),
                str(primary_error)[:220],
                GEMINI_FALLBACK_MODEL,
            )
            try:
                responses = await self._collect(fallback_model, llm_request, stream)
            except Exception as fallback_error:
                if not is_retryable_model_error(fallback_error):
                    raise
                logger.warning(
                    "Modelo backup %s indisponivel (%s code=%s); acionando contingencia local.",
                    GEMINI_FALLBACK_MODEL,
                    type(fallback_error).__name__,
                    getattr(fallback_error, "code", getattr(fallback_error, "status_code", None)),
                )
                raise CloudModelsUnavailable(
                    f"{GEMINI_PRIMARY_MODEL} e {GEMINI_FALLBACK_MODEL} estao indisponiveis."
                ) from fallback_error
            usage = _active_model_usage.get()
            if usage:
                usage.use_gemini_lite()
        for response in responses:
            yield response


CLOUD_MODEL = CascadingGemini()
LOCAL_FALLBACK_MODEL = LiteLlm(
    model=OLLAMA_FALLBACK_MODEL,
    api_base=OLLAMA_API_BASE,
)
MODEL_FAST = CLOUD_MODEL
MODEL_SMART = CLOUD_MODEL
MODEL = CLOUD_MODEL

retry_config = types.GenerateContentConfig(
    http_options=types.HttpOptions(
        retry_options=types.HttpRetryOptions(
            attempts=1,
            http_status_codes=[429, 503],
        )
    )
)


def get_generate_config(model: str | BaseLlm) -> types.GenerateContentConfig | None:
    return retry_config if isinstance(model, str) else None


def source_metadata(usage: ModelUsage) -> dict[str, Any]:
    return {
        "sourceMode": usage.source_mode,
        "modelUsed": usage.model_used,
        "isAiGenerated": True,
    }