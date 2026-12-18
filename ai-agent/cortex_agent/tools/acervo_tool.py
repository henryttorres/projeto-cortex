import re
import unicodedata

from google.adk.tools import ToolContext

from .nestjs_client import search_rag_chunks, try_get_scope

_PT_STOPWORDS = {
    "para", "com", "por", "uma", "umas", "uns", "dos", "das", "nos", "nas",
    "que", "como", "sobre", "qual", "quais", "pelo", "pela", "pelos", "pelas",
    "este", "esta", "isso", "esse", "essa", "seu", "sua", "seus", "suas",
    "mais", "muito", "tambem", "entre", "sem", "ate", "aos", "ser", "sao",
    "foi", "era", "tem", "ter", "nao", "sim", "base", "material", "aula",
    "disciplina", "explique", "explicar", "entender", "ajude", "ajudar",
    "voce", "pode", "poderia", "gostaria", "fale", "fonte", "arquivo",
    "pontos", "principais", "conceito", "acervo", "segundo", "texto", "me",
}


def extract_search_keywords(query: str) -> str:
    normalized = unicodedata.normalize("NFD", query or "")
    ascii_text = "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn").lower()
    tokens = re.findall(r"[a-z0-9]{3,}", ascii_text)
    keywords: list[str] = []
    for token in tokens:
        if token in _PT_STOPWORDS or token in keywords:
            continue
        keywords.append(token)
        if len(keywords) >= 6:
            break
    return " ".join(keywords)


async def buscar_acervo(query: str, tool_context: ToolContext) -> dict[str, object]:
    """Busca trechos do acervo da disciplina e retorna IDs para citações rastreáveis."""
    scope = try_get_scope(tool_context)
    if scope is None:
        existing_chunks = tool_context.state.get("verified_acervo_chunks", [])
        has_existing = isinstance(existing_chunks, list) and bool(existing_chunks)
        return {
            "chunks": existing_chunks if isinstance(existing_chunks, list) else [],
            "scopeState": "prefetched_session" if has_existing else "dev_ui_unscoped",
            "message": (
                "Trechos pré-carregados na sessão atual; cite somente IDs presentes nesta lista."
                if has_existing
                else (
                    "Sessão aberta sem escopo de turma ou disciplina (ex.: ADK Dev UI em 8000/dev-ui). "
                    "Informe que não há Acervo RAG de disciplina vinculado nesta sessão avulsa "
                    "(diferente do fluxo autenticado do Escritório IA via NestJS 5173 -> 3001 -> 8000) "
                    "e que o caderno Workshop Cortéx no NotebookLM é referência institucional do projeto, "
                    "não indexado automaticamente como acervo da disciplina."
                )
            ),
        }
    chunks = await search_rag_chunks(scope, query)
    reformulated_query = ""
    if not chunks:
        keywords = extract_search_keywords(query)
        if keywords and keywords.lower() != (query or "").strip().lower():
            reformulated_query = keywords
            chunks = await search_rag_chunks(scope, keywords)
    previous_ids = tool_context.state.get("verified_chunk_ids", [])
    if not isinstance(previous_ids, list) or any(not isinstance(item, str) for item in previous_ids):
        raise TypeError("verified_chunk_ids deve ser uma lista de identificadores textuais.")
    previous_chunks = tool_context.state.get("verified_acervo_chunks", [])
    if not isinstance(previous_chunks, list) or any(
        not isinstance(item, dict) or not isinstance(item.get("id"), str)
        for item in previous_chunks
    ):
        raise TypeError("verified_acervo_chunks deve ser uma lista de objetos com id textual.")

    new_chunks = [
        {
            "id": chunk.id,
            "title": chunk.title,
            "sourceName": chunk.sourceName,
            "chunkIndex": chunk.chunkIndex,
            "content": chunk.content,
        }
        for chunk in chunks
    ]
    tool_context.state["verified_chunk_ids"] = list(
        dict.fromkeys([*previous_ids, *(chunk.id for chunk in chunks)])
    )
    existing_by_id = {
        item["id"]: item
        for item in previous_chunks
    }
    existing_by_id.update({chunk["id"]: chunk for chunk in new_chunks})
    tool_context.state["verified_acervo_chunks"] = list(existing_by_id.values())
    return {
        "chunks": new_chunks,
        **({"reformulatedQuery": reformulated_query} if reformulated_query else {}),
        "message": "Cite somente IDs devolvidos pela busca; se não houver trechos, diga que não encontrou evidência no acervo.",
    }
