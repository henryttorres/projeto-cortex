import asyncio
import base64
import logging
from collections.abc import AsyncGenerator
from typing import Any

import litellm
from google import genai
from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.genai import types

from ..callbacks.security_callbacks import record_office_trace, sanitize_math_delimiters
from ..settings import (
    GEMINI_FALLBACK_MODEL,
    GEMINI_PRIMARY_MODEL,
    OLLAMA_API_BASE,
    OLLAMA_FALLBACK_MODEL,
    OLLAMA_KEEP_ALIVE,
    OLLAMA_NUM_CTX,
    OLLAMA_NUM_GPU,
    OLLAMA_TIMEOUT_SECONDS,
    CloudModelsUnavailable,
    _resolve_gemini_client_kwargs,
    is_retryable_model_error,
)

logger = logging.getLogger(__name__)

INGEST_PRIMARY_MODEL = GEMINI_FALLBACK_MODEL
INGEST_FALLBACK_MODEL = GEMINI_PRIMARY_MODEL

_MULTIMODAL_PROMPT = """Você é o Receptor Data, especialista em leitura documental e transcrição pedagógica do Escritório Cortéx.
Analise o arquivo enviado e transcreva todo o conteúdo educacional em português brasileiro em Markdown limpo, organizado por seção/página (`## Página / Slide N`).

Regras obrigatórias:
- Transcreva fielmente textos, títulos, listas, tabelas (em formato tabela Markdown), fluxogramas, gráficos, equações e mapas mentais sem inventar fatos.
- Descreva esquemas visuais e diagramas de forma clara para que estudantes e professores possam consultá-los depois em busca textual (RAG).
- Escreva todas as fórmulas em Unicode limpo (ex.: f(x) = ax + b, x², Δ = b² - 4ac); nunca use delimitadores LaTeX crus (\\(, \\), \\[ \\], $$).
- Nunca inclua metadados técnicos de sistema ou dados pessoais inventados.
"""

_CONDENSE_PROMPT = """Você é o Receptor Data do Escritório Cortéx.
Organize o texto educacional extraído abaixo em seções Markdown didáticas, objetivas e bem formatadas para indexação no acervo pedagógico, mantendo fórmulas em Unicode limpo (sem LaTeX cru) e preservando os conceitos centrais.
"""


async def _transcribe_with_gemini(
    raw_bytes: bytes,
    mime_type: str,
    file_name: str,
    extracted_hint: str,
) -> tuple[str, str, str]:
    client = genai.Client(**_resolve_gemini_client_kwargs())
    prompt_parts: list[Any] = [
        types.Part.from_bytes(data=raw_bytes, mime_type=mime_type),
        types.Part.from_text(
            text=f"{_MULTIMODAL_PROMPT}\nArquivo: {file_name}\nTexto auxiliar extraído (se houver): {extracted_hint[:1500]}"
        ),
    ]
    config = types.GenerateContentConfig(
        temperature=0.1,
        max_output_tokens=4096,
    )
    candidates = (
        (INGEST_PRIMARY_MODEL, "gemini_lite"),
        (INGEST_FALLBACK_MODEL, "gemini"),
    )
    last_error: Exception | None = None
    for model_name, source_mode in candidates:
        try:
            response = await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=model_name,
                    contents=prompt_parts,
                    config=config,
                ),
                timeout=40.0,
            )
            text = sanitize_math_delimiters(getattr(response, "text", "") or "")
            if text:
                return text, source_mode, model_name
        except Exception as err:
            last_error = err
            if not is_retryable_model_error(err):
                raise
            logger.warning("Receptor Data: %s indisponivel (%s); tentando proximo nivel.", model_name, err)
    raise CloudModelsUnavailable("Modelos multimodais indisponiveis.") from last_error


async def _condense_with_ollama(extracted_text: str, file_name: str) -> str:
    response = await asyncio.wait_for(
        litellm.acompletion(
            model=OLLAMA_FALLBACK_MODEL,
            api_base=OLLAMA_API_BASE,
            messages=[
                {"role": "system", "content": _CONDENSE_PROMPT},
                {"role": "user", "content": f"Arquivo: {file_name}\n\n{extracted_text[:10000]}"},
            ],
            max_tokens=512,
            temperature=0.1,
            num_ctx=OLLAMA_NUM_CTX,
            num_gpu=OLLAMA_NUM_GPU,
            keep_alive=OLLAMA_KEEP_ALIVE,
        ),
        timeout=float(OLLAMA_TIMEOUT_SECONDS),
    )
    choices = getattr(response, "choices", None) or []
    content = ""
    if choices:
        msg = getattr(choices[0], "message", None)
        content = getattr(msg, "content", "") if msg is not None else ""
    return sanitize_math_delimiters(content or "")


class IngestAgent(BaseAgent):
    async def _run_async_impl(
        self,
        ctx: InvocationContext,
    ) -> AsyncGenerator[Event, None]:
        actions = EventActions()
        context = Context(ctx, event_actions=actions, node=self)
        state = context.state

        file_name = str(state.get("ingest_file_name", "documento") or "documento")
        mime_type = str(state.get("ingest_mime_type", "application/octet-stream") or "application/octet-stream")
        raw_b64 = str(state.get("ingest_file_base64", "") or "")
        extracted_text = str(state.get("ingest_extracted_text", "") or "").strip()
        prefer_local = bool(state.get("ingest_prefer_local", False))

        if state.get("cortex_mode") != "ingest" and not raw_b64 and not extracted_text:
            subject_name = str(state.get("cortex_subject_name", "") or "esta disciplina")
            chunk_count = int(state.get("cortex_rag_chunk_count", 0) or 0)
            query_text = str(state.get("cortex_query", "") or "").lower()
            state["responding_agent"] = "ingest"
            state["responding_room"] = "ingest"
            state["direct_role_card"] = True
            record_office_trace(state, "ingest", "COMPLETED", "ingest_chat_guidance")
            if any(term in query_text for term in ("trecho", "fonte", "indexad", "quantos", "acervo")):
                guidance = (
                    f"Aqui é o **Receptor Data (Sala 01 · Bancada de Digitalização)**.\n\n"
                    f"A disciplina **{subject_name}** possui atualmente **{chunk_count} trecho(s) indexado(s)** no acervo RAG. "
                    "Aceitamos `.pdf`, `.docx`, `.txt`, `.md`, `.png`, `.jpg`, `.jpeg` e `.webp` até **20 MB** "
                    "(extração determinística de 0 tokens para texto denso ou OCR multimodal quando necessário).\n\n"
                    "Você pode clicar em **+ Enviar fonte (20 MB)** para indexar um novo material ou pedir ao Professor para resumir os trechos existentes."
                )
            else:
                guidance = (
                    "Olá! Sou o **Receptor Data (Sala 01 · Bancada de Digitalização)**. "
                    f"Em **{subject_name}**, temos **{chunk_count} trecho(s)** prontos para consulta. "
                    "Processamos `.pdf`, `.docx`, `.txt`, `.md`, `.png`, `.jpg`, `.jpeg` e `.webp` (até **20 MB**), "
                    "usando extração determinística de 0 tokens para documentos textuais densos e OCR/visão multimodal quando há diagramas ou baixa densidade.\n\n"
                    "Use o botão **+ Enviar fonte (20 MB)** acima do campo de mensagem para enviar o material desta disciplina."
                )
            yield Event(
                invocation_id=ctx.invocation_id,
                author=self.name,
                content=types.Content(role="model", parts=[types.Part(text=guidance)]),
                actions=actions,
                turn_complete=True,
            )
            return

        record_office_trace(state, "ingest", "WORKING", f"transcribing:{file_name}")

        markdown_result = ""
        source_mode = ""
        model_used = ""

        if raw_b64 and not prefer_local:
            try:
                raw_bytes = base64.b64decode(raw_b64)
                markdown_result, source_mode, model_used = await _transcribe_with_gemini(
                    raw_bytes=raw_bytes,
                    mime_type=mime_type,
                    file_name=file_name,
                    extracted_hint=extracted_text,
                )
            except Exception as cloud_err:
                if not isinstance(cloud_err, CloudModelsUnavailable) and not is_retryable_model_error(cloud_err):
                    record_office_trace(state, "ingest", "ALERT", f"cloud_error:{type(cloud_err).__name__}")
                    raise
                logger.warning("Receptor Data cloud indisponivel (%s); verificando fallback local.", cloud_err)

        if not markdown_result and extracted_text:
            try:
                markdown_result = await _condense_with_ollama(extracted_text, file_name)
                if markdown_result:
                    source_mode = "ollama_local"
                    model_used = OLLAMA_FALLBACK_MODEL
                    record_office_trace(state, "ingest", "FALLBACK_LOCAL", OLLAMA_FALLBACK_MODEL)
            except Exception as local_err:
                logger.warning("Receptor Data fallback Ollama indisponivel (%s).", local_err)

        if not markdown_result:
            record_office_trace(state, "ingest", "ALERT", "unreadable_or_unavailable")
            raise CloudModelsUnavailable("Receptor Data nao conseguiu transcrever ou condensar o documento.")

        metadata = {
            "sourceMode": source_mode,
            "modelUsed": model_used,
            "isAiGenerated": True,
        }
        state.update(metadata)
        record_office_trace(state, "ingest", "COMPLETED", f"{source_mode}:{model_used}")
        yield Event(
            invocation_id=ctx.invocation_id,
            author=self.name,
            content=types.Content(role="model", parts=[types.Part(text=markdown_result)]),
            actions=actions,
            custom_metadata=metadata,
            turn_complete=True,
        )


ingest_agent = IngestAgent(
    name="ingest_agent",
    description="Receptor Data: especialista multimodal em OCR estruturado, descricao de diagramas e condensacao documental.",
)
