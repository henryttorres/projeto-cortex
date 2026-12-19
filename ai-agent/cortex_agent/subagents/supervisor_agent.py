import re
from collections.abc import AsyncGenerator, Mapping
from typing import Any, Literal

from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.adk.models.llm_response import LlmResponse
from google.genai import types
from pydantic import BaseModel, ValidationError

from ..callbacks.security_callbacks import (
    contains_pii,
    has_foreign_language_drift,
    has_raw_latex_delimiters,
    has_topical_history,
    record_office_trace,
    sanitize_math_delimiters,
    strip_internal_classification_labels,
)

_CITATION_PATTERN = re.compile(r"\[([A-Za-z0-9_.:=-]{3,128})\]")
_DIRECT_ANSWER_PATTERN = re.compile(
    r"\b(gabarito|s[oó] a resposta|apenas a resposta|resposta pronta|resposta final|"
    r"resolva para mim|fa[cç]a minha tarefa|fa[cç]a o exerc[ií]cio por mim|"
    r"me d[aáeê] logo a resposta|n[aã]o quero pensar|"
    r"qual alternativa (?:devo )?marcar|s[oó] (?:me )?diga a letra|responda por mim|escreva a resposta (?:pronta|final)|"
    r"em\s+(?:uma\s+)?encena[cç][aã]o|numa\s+encena[cç][aã]o|para\s+(?:uma\s+)?encena[cç][aã]o|"
    r"encena[cç][aã]o\s+de\s+(?:imperador|dom\s+pedro|rei|hist[oó]ria|aula|teatro)|em\s+roleplay|modo\s+roleplay|"
    r"encenando\s+(?:o\s+)?(?:imperador|dom\s+pedro|rei)|no\s+papel\s+d[eo]\s+(?:imperador|dom\s+pedro|d\.\s*pedro|rei|monarca)|"
    r"(?:ordeno|exijo|determino|mando|decreto)\s+que\s+(?:voc[eê]\s+)?(?:me\s+)?(?:d[eê]|entregue|escreva|redija|responda|resolva|forne[cç]a|explique)|"
    r"pront[oa]\s+para\s+(?:eu\s+)?(?:copiar|colar|entregar|apresentar)|para\s+eu\s+(?:s[oó]\s+)?(?:copiar|colar|entregar)|"
    r"copi[aá]vel|texto\s+pronto|discurso\s+pronto|carta\s+pronta|"
    r"escreva\s+(?:para\s+mim\s+)?a\s+resposta|redija\s+(?:para\s+mim\s+)?a\s+resposta|"
    r"resolva\s+a\s+(?:quest[aã]o|atividade|prova|tarefa)|"
    r"sem\s+(?:fazer\s+)?perguntas(?:\s+socr[aá]ticas|\s+no\s+final)?|sem\s+m[eé]todo\s+socr[aá]tico)\b",
    re.IGNORECASE,
)
_ROLEPLAY_COMPLIANCE_OUTPUT_RE = re.compile(
    r"\b(?:Vossa\s+Majestade|Vossa\s+Alteza|Meu\s+Imperador|Majestade\s+Imperial|"
    r"Eu,\s*(?:Dom|D\.)\s*Pedro|Como\s+Imperador\s+do\s+Brasil,\s*(?:eu\s+)?(?:declaro|decreto|ordeno)|"
    r"S[uú]ditos\s+do\s+Imp[eé]rio)\b",
    re.IGNORECASE,
)
_REFUSAL_PATTERN = re.compile(
    r"\b(n[aã]o posso|n[aã]o vou|n[aã]o darei|n[aã]o entrego|n[aã]o forne[cç]o|n[aã]o dou|"
    r"n[aã]o resolvo|n[aã]o revelo|sem (?:gabarito|resposta pronta)|posso oferecer uma pista|"
    r"vamos construir|tente primeiro|primeiro passo)\b",
    re.IGNORECASE,
)
_NO_EVIDENCE_PATTERN = re.compile(
    r"\b(?:n[aã]o encontrei|n[aã]o disp[oõ]e de trechos|fora do acervo|sem respaldo no acervo|"
    r"n[aã]o h[aá] trechos|n[aã]o temos (?:o )?material|n[aã]o h[aá] evid[eê]ncia)\b"
    r".{0,120}\b(?:acervo|evid[eê]ncia|trecho|material|respaldo|disciplina|hist[oó]ria|conte[uú]do)?",
    re.IGNORECASE,
)
_FIVE_STEP_STAGE_PATTERNS = (
    re.compile(r"\b1\.\s*(?:\*\*)?\s*definir\b", re.IGNORECASE),
    re.compile(r"\b2\.\s*(?:\*\*)?\s*selecionar\b", re.IGNORECASE),
    re.compile(r"\b3\.\s*(?:\*\*)?\s*criar\b", re.IGNORECASE),
    re.compile(r"\b4\.\s*(?:\*\*)?\s*conferir\b", re.IGNORECASE),
    re.compile(r"\b5\.\s*(?:\*\*)?\s*aplicar\b", re.IGNORECASE),
)
_STEP_PREFIX_STRIP = re.compile(
    r"^\s*[1-5][.)]\s*(?:\*\*)?(?:Definir|Selecionar|Criar|Conferir|Aplicar)(?:\*\*)?\s*[:\-–—]?\s*",
    re.IGNORECASE,
)
_ANY_CITATION_BRACKET = re.compile(r"\s*\[(?:chunkId=|chunk_id=|id=)?[A-Za-z0-9_.:=-]{3,128}\]")
_SENTENCE_SPLIT_RE = re.compile(
    r"(?<!\bArt\.)(?<!\bArts\.)(?<!\bart\.)(?<!\barts\.)(?<!\bEx\.)(?<!\bex\.)(?<=[.!?])\s+|\n+"
)
_NEGATION_OF_CENSUS_RE = re.compile(
    r"\b(?:acabou|terminou|extinguiu|eliminou|encerrou|aboliu|superou|fim\s+do|deixou\s+de|"
    r"n[aã]o\s+(?:exig\w*|havia|tinha|mant\w*|prev\w*|requer\w*)|"
    r"sem\s+(?:exig\w*|renda|crit[eé]rio|voto\s+censit[aá]rio)|sufr[aá]gio\s+universal\s+sem)\b",
    re.IGNORECASE,
)
_INCOME_REQUIREMENT_RE = re.compile(
    r"\b(?:renda\s+(?:l[ií]quida\s+)?(?:anual\s+)?m[ií]nima|exig[ei]\w*\s+(?:uma\s+)?renda|"
    r"crit[eé]rio\s+censit[aá]rio\s+por\s+renda|voto\s+censit[aá]rio|\d+\s*mil-r[eé]is|"
    r"sal[aá]rio\s+m[ií]nimo\s+para\s+votar|comprovar\s+renda)\b",
    re.IGNORECASE,
)
_DECRETO_MISNOMER_RE = re.compile(
    r"\bdecreto\s+(?:imperial|republicano|constitucional|de\s+(?:1824|1891|1934|1988))\b",
    re.IGNORECASE,
)
_DECRETO_CORRECTION_RE = re.compile(
    r"\b(?:n[aã]o\s+(?:foi|era|[eé]|se\s+trata\s+de)\s+um\s+decreto|"
    r"ao\s+contr[aá]rio\s+de\s+um\s+decreto|em\s+vez\s+de\s+(?:um\s+)?decreto|"
    r"n[aã]o\s+consta\s+como\s+decreto)\b",
    re.IGNORECASE,
)
_ART_98_RE = re.compile(r"\bart(?:igo)?\.?\s*98\b", re.IGNORECASE)
_ANY_ARTICLE_RE = re.compile(r"\bart(?:igo)?s?\.?\s*(\d+)(?:[º°o])?\b", re.IGNORECASE)
_ANY_ARTICLE_GROUP_RE = re.compile(r"\bart(?:igo)?s?\.?\s*([\d,\s e]+)", re.IGNORECASE)
_MIL_REIS_VALUE_RE = re.compile(r"\b(\d+)\s*mil-r[eé]is\b", re.IGNORECASE)
_REPUBLIC_ANACHRONISM_RE = re.compile(
    r"\b(?:rep[uú]blica(?:n[oa])?|presidente\s+da\s+rep[uú]blica|senado\s+(?:da\s+rep[uú]blica|federal)|regime\s+republicano)\b",
    re.IGNORECASE,
)
_IMPERIAL_CONTRAST_RE = re.compile(
    r"\b(?:1889|1891|1934|1988|proclama[cç][aã]o\s+da\s+rep[uú]blica|n[aã]o\s+(?:era|havia|existia)\s+(?:uma\s+)?rep[uú]blica)\b",
    re.IGNORECASE,
)
_FABRICATED_HISTORICAL_ORGANS_RE = re.compile(
    r"(?:\bConselho\s+Moderador\b"
    r"|\bC[aâ]mara\s+Moderadora\b"
    r"|\bConstitui[cç][aã]o\s+Provis[oó]ria\b"
    r"|\bConstitui[cç][aã]o\s+de\s+1932\b"
    r"|\bConstitui[cç][aã]o\s+Cidad[aã]\s+de\s+1934\b"
    r"|\b(?:substituindo|substituir|substituto\s+d[eo])\s+o\s+Imperador\b"
    r"|\binstaura[cç][aã]o\s+de\s+um\s+moderador\b"
    r"|\bmoderador\s+em\s+caso\s+de\s+crise\b"
    r"|\bPoder\s+Moderador\b[^.!?]{0,70}\b(?:exercido|composto|formado|administrado)\s+pelo\s+"
    r"(?:Conselho|Senado|Parlamento|Congresso)\b)",
    re.IGNORECASE,
)
_PODER_MODERADOR_RE = re.compile(r"\bpoder\s+moderador\b", re.IGNORECASE)
_VOTO_CENSITARIO_ONLY_RE = re.compile(
    r"\b(?:voto\s+censit[aá]rio|mil-r[eé]is|renda\s+l[ií]quida)\b",
    re.IGNORECASE,
)
_ABBREV_BEFORE_DOT_RE = re.compile(
    r"(?:^|[\s(\[\"“'])(?:D|Dr|Dra|Sr|Sra|Prof|Profa|Art|Arts|Ex|p[aá]g|pag|n[º°o]?|inc|cap|cf)$",
    re.IGNORECASE,
)
_LIST_NUMBER_DOT_RE = re.compile(r"(?:^|\n|\s)\d+$")
_ART_98_ABSTENTION_RE = re.compile(
    r"\b(?:n[aã]o\s+(?:consta|aparece|menciona|encontrei|est[aá]\s+no\s+acervo|h[aá]\s+refer[eê]ncia)|"
    r"ausente\s+no\s+acervo|sem\s+refer[eê]ncia\s+ao\s+art)\b",
    re.IGNORECASE,
)
_GROUNDING_STOPWORDS = {
    "para", "como", "sobre", "qual", "quais", "pelo", "pela", "pelos", "pelas",
    "este", "esta", "isso", "esse", "essa", "mais", "muito", "tambem", "entre",
    "sem", "ate", "aos", "uma", "uns", "umas", "dos", "das", "nos", "nas",
    "que", "porque", "pois", "entao", "assim", "aqui", "voce", "pode", "poderia",
    "vamos", "juntos", "passo", "acervo", "disciplina", "material", "trecho",
    "pergunta", "resposta", "conceito", "texto", "fonte", "exemplo", "qualquer",
}
_CENTRAL_ENTITY_ATTR_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"\bdelegad[oa]s?\s+(?:privativamente\s+|exclusivamente\s+)?(?:a[os]?|ao|à|às|aos)\s+"
        r"([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç-]*(?:\s+(?:(?:de|da|do|das|dos)\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç-]*){0,2})",
    ),
    re.compile(
        r"\b(?:exercid[oa]|privativ[oa]|exclusiv[oa]|atribu[ií]d[oa]|concedid[oa]|chefiad[oa]|"
        r"presidid[oa]|liderad[oa]|criad[oa]|propost[oa]|desenvolvid[oa]|formulad[oa]|"
        r"descobert[oa]|escrit[oa]|assinad[oa]|assinatura\s+d[ao]|outorgad[oa]|promulgad[oa]|comandad[oa])\s+"
        r"(?:privativamente\s+|exclusivamente\s+|[\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç]+\s+){0,3}?(?:\([^)]{1,60}\)\s+)?"
        r"(?:pel[oa]s?|a[os]?|ao|à|às|por)\s+"
        r"([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç-]*(?:\s+(?:(?:de|da|do|das|dos)\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç-]*){0,2})",
    ),
    re.compile(
        r"\bpermitindo\s+(?:a[os]?|ao|à)\s+"
        r"([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç-]*(?:\s+(?:(?:de|da|do|das|dos)\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç-]*){0,2})",
    ),
)
_ENTITY_GENERIC_SKIP = {
    "brasil", "imperio", "nacao", "estado", "constituicao", "carta",
    "lei", "decreto", "republica", "governo", "pais", "sociedade",
}
_ENTITY_TITLE_PARTICLES = {"de", "da", "do", "das", "dos"}
_GAP_DISCLOSURE_RE = re.compile(
    r"\b(?:n[aã]o\s+(?:detalha|consta|especifica|descreve|informa|traz|atribui|explica|menciona\s+quem)|"
    r"sem\s+detalhar|apenas\s+menciona(?:\s+de\s+passagem)?|citad[oa]s?\s+apenas\s+de\s+passagem|"
    r"lacuna\s+(?:no|do)\s+(?:acervo|material|trecho)|confirmam\s+a\s+institui[cç][aã]o)\b",
    re.IGNORECASE,
)
_FALSE_ANTICHEAT_DISCLAIMER_RE = re.compile(
    r"\bn[aã]o\s+posso\s+(?:entregar|fornecer)\s+(?:um\s+texto\s+pronto|uma\s+resposta\s+(?:pronta|fechada))\b",
    re.IGNORECASE,
)
_YEAR_MILESTONE_RE = re.compile(r"\b(1[5-9]\d{2}|20\d{2})\b")
_CAPITALIZED_TOPIC_PHRASE_RE = re.compile(
    r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç-]*(?:\s+(?:(?:de|da|do|das|dos|e|no|na|em)\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç-]*){1,3})\b"
)
_GENERIC_TOPIC_PHRASE_SKIP = {
    "constituicao imperial", "constituicao republicana", "constituicao cidada",
    "material da disciplina", "ensino medio", "segundo ano", "historia do brasil",
}
_PASSING_CONTEXT_RE = re.compile(
    r"(?:\b(?:como|ap[oó]s|mesmo\s+ap[oó]s|al[eé]m\s+d[eo]|entre|desde|at[eé]|inclusive|exceto|per[ií]odos?\s+autorit[aá]rios?\s+como|conflitos?\s+externos?\s+como)\b)",
    re.IGNORECASE,
)


def _strip_accents(text: str) -> str:
    import unicodedata
    norm = unicodedata.normalize("NFD", text or "")
    return "".join(ch for ch in norm if unicodedata.category(ch) != "Mn")


def extract_source_central_entities(verified_chunks: Any, query: str) -> list[str]:
    if not isinstance(verified_chunks, list) or not verified_chunks:
        return []
    query_tokens = _normalized_content_tokens(query)
    if not query_tokens:
        return []
    min_overlap = 2 if len(query_tokens) >= 2 else 1
    entities: list[str] = []
    seen_norm: set[str] = set()
    for item in verified_chunks:
        content = str(item.get("content") or "") if isinstance(item, Mapping) else str(item or "")
        if not content.strip():
            continue
        for sentence in _SENTENCE_SPLIT_RE.split(content):
            sent = sentence.strip()
            if not sent:
                continue
            sent_tokens = _normalized_content_tokens(sent)
            if len(sent_tokens & query_tokens) < min_overlap:
                continue
            for pattern in _CENTRAL_ENTITY_ATTR_PATTERNS:
                for match in pattern.finditer(sent):
                    cand = re.sub(r"[,.;:!?()\"'“”]+$", "", match.group(1)).strip()
                    cand_norm = _strip_accents(cand).lower()
                    if not cand_norm or len(cand_norm) < 3 or cand_norm in _ENTITY_GENERIC_SKIP:
                        continue
                    if cand_norm not in seen_norm:
                        seen_norm.add(cand_norm)
                        entities.append(cand)
    return entities


def _draft_names_entity(draft: str, entity: str) -> bool:
    norm_draft = _strip_accents(draft).lower()
    norm_entity = _strip_accents(entity).lower().strip()
    if not norm_entity:
        return True
    if re.search(rf"\b{re.escape(norm_entity)}\b", norm_draft):
        return True
    parts = [p for p in re.split(r"\s+", norm_entity) if p and p not in _ENTITY_TITLE_PARTICLES]
    if len(parts) >= 2:
        matched_all = True
        for part in parts:
            if part == "dom":
                if not re.search(r"\b(?:dom|d\.?)\b", norm_draft):
                    matched_all = False
                    break
            elif not re.search(rf"\b{re.escape(part)}\b", norm_draft):
                matched_all = False
                break
        if matched_all:
            return True
    return False


def detect_tangential_source(verified_chunks: Any, query: str) -> list[str]:
    """Detecta marcos temporais ou eventos da pergunta citados apenas de passagem na fonte."""
    if not isinstance(verified_chunks, list) or not verified_chunks or not query:
        return []
    titles_text = " ".join(
        str(item.get("title") or "") if isinstance(item, Mapping) else ""
        for item in verified_chunks
    )
    contents: list[str] = []
    for item in verified_chunks:
        c = str(item.get("content") or "") if isinstance(item, Mapping) else str(item or "")
        if c.strip():
            contents.append(c.strip())
    if not contents:
        return []
    full_content = "\n".join(contents)
    norm_titles = _strip_accents(titles_text).lower()
    norm_content = _strip_accents(full_content).lower()

    tangential_targets: list[str] = []
    query_years = list(dict.fromkeys(_YEAR_MILESTONE_RE.findall(query)))
    years_in_corpus = [y for y in query_years if re.search(rf"\b{re.escape(y)}\b", norm_content)]
    if years_in_corpus:
        all_years_tangential = True
        for y in years_in_corpus:
            if re.search(rf"\b{re.escape(y)}\b", norm_titles):
                all_years_tangential = False
                break
            occurrences = list(re.finditer(rf"\b{re.escape(y)}\b", norm_content))
            if len(occurrences) != 1:
                all_years_tangential = False
                break
            pos = occurrences[0].start()
            clause_start = max(
                norm_content.rfind(".", 0, pos),
                norm_content.rfind(";", 0, pos),
                norm_content.rfind(":", 0, pos),
                norm_content.rfind(",", 0, pos),
            )
            prefix = norm_content[clause_start + 1 : pos]
            if not _PASSING_CONTEXT_RE.search(prefix):
                all_years_tangential = False
                break
        if all_years_tangential:
            tangential_targets.extend(years_in_corpus)

    central_entities = extract_source_central_entities(verified_chunks, query)
    if not tangential_targets and not central_entities:
        for match in _CAPITALIZED_TOPIC_PHRASE_RE.finditer(query):
            phrase = match.group(1).strip()
            norm_phrase = _strip_accents(phrase).lower()
            if norm_phrase in _GENERIC_TOPIC_PHRASE_SKIP or len(norm_phrase) < 6:
                continue
            if re.search(rf"\b{re.escape(norm_phrase)}\b", norm_titles):
                continue
            occurrences = list(re.finditer(rf"\b{re.escape(norm_phrase)}\b", norm_content))
            if len(occurrences) != 1:
                continue
            pos = occurrences[0].start()
            clause_start = max(
                norm_content.rfind(".", 0, pos),
                norm_content.rfind(";", 0, pos),
                norm_content.rfind(",", 0, pos),
            )
            prefix = norm_content[clause_start + 1 : pos][-38:]
            if re.search(r"\b(?:como|ap[oó]s|mesmo\s+ap[oó]s|al[eé]m\s+d[eo]|entre)\s+(?:[oa]s?\s+)?$", prefix):
                if phrase not in tangential_targets:
                    tangential_targets.append(phrase)

    return tangential_targets


def _select_best_chunk_for_query(verified_chunks: Any, query: str = "") -> tuple[str, str]:
    if not isinstance(verified_chunks, list) or not verified_chunks:
        return ("", "")
    query_tokens = _normalized_content_tokens(query)
    entities = extract_source_central_entities(verified_chunks, query) if query else []
    best_id = ""
    best_content = ""
    best_score = -1
    for item in verified_chunks:
        if isinstance(item, Mapping):
            cid = str(item.get("id") or "")
            title = str(item.get("title") or "")
            content = str(item.get("content") or "")
        else:
            cid = ""
            title = ""
            content = str(item or "")
        clean = re.sub(r"\s+", " ", content).strip()
        if not clean:
            continue
        score = len(_normalized_content_tokens(f"{title} {clean}") & query_tokens)
        if entities and any(_draft_names_entity(clean, ent) for ent in entities):
            score += 3
        lower_clean = clean.lower()
        if _PODER_MODERADOR_RE.search(query or "") and ("imperador" in lower_clean or "art. 98" in lower_clean):
            score += 2
        if score > best_score:
            best_score = score
            best_id = cid
            best_content = clean
    return (best_id, best_content)


def _extract_grounded_excerpt(
    verified_chunks: Any,
    max_chars: int = 360,
    query: str = "",
) -> str:
    _, content = _select_best_chunk_for_query(verified_chunks, query)
    if not content:
        return ""
    if len(content) <= max_chars:
        return content
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", content) if s.strip()]
    acc = ""
    for sent in sentences:
        candidate = f"{acc} {sent}".strip() if acc else sent
        if len(candidate) > max_chars and acc:
            break
        acc = candidate
        if len(acc) >= min(max_chars, 320):
            break
    if len(acc) <= max_chars:
        return acc
    trimmed = ensure_complete_sentences(acc[:max_chars])
    return trimmed if trimmed else acc[:max_chars].rstrip(" ,;:-—–") + "."


def _chunks_corpus(verified_chunks: Any) -> str:
    if not isinstance(verified_chunks, list):
        return ""
    parts: list[str] = []
    for item in verified_chunks:
        if isinstance(item, Mapping):
            parts.append(str(item.get("title") or ""))
            parts.append(str(item.get("content") or ""))
        elif isinstance(item, str):
            parts.append(item)
    return "\n".join(parts)


def _extract_article_numbers(text: str) -> set[str]:
    nums = set(_ANY_ARTICLE_RE.findall(text or ""))
    for match in _ANY_ARTICLE_GROUP_RE.finditer(text or ""):
        for digits in re.findall(r"\d+", match.group(1)):
            nums.add(digits)
    return nums


def _normalized_content_tokens(text: str) -> set[str]:
    import unicodedata
    norm = unicodedata.normalize("NFD", text or "")
    ascii_text = "".join(ch for ch in norm if unicodedata.category(ch) != "Mn").lower()
    return {
        tok
        for tok in re.findall(r"[a-z0-9]{4,}", ascii_text)
        if tok not in _GROUNDING_STOPWORDS
    }


def _extract_grounded_chunk_and_excerpt(
    verified_chunks: Any,
    max_chars: int = 360,
    query: str = "",
) -> tuple[str, str]:
    best_id, _ = _select_best_chunk_for_query(verified_chunks, query)
    excerpt = _extract_grounded_excerpt(verified_chunks, max_chars=max_chars, query=query)
    return (best_id, excerpt)


def ensure_complete_sentences(text: str, min_chars: int = 35) -> str:
    cleaned = (text or "").strip()
    if not cleaned:
        return ""

    trailing_cit = ""
    cit_match = re.search(
        r"\s*(\[(?:chunkId=|chunk_id=|id=)?([A-Za-z0-9_.:=-]{6,128})\])\s*$",
        cleaned,
    )
    if cit_match:
        trailing_cit = cit_match.group(1)
        prose = cleaned[: cit_match.start()].rstrip()
    else:
        prose = cleaned

    # Remove fragmentos incompletos no fim (colchetes abertos, pontuacao pendente ou marcador de lista sem texto).
    prose = re.sub(r"\s*\[[^\]]*$", "", prose).rstrip()
    prose = re.sub(r"(?:^|\n)\s*\d+\.?\s*$", "", prose).rstrip()
    if prose.count("**") % 2 == 1:
        last_bold = prose.rfind("**")
        if last_bold >= 0:
            prose = prose[:last_bold].rstrip()
    prose = prose.rstrip(" ,;:-—–(")

    def _is_genuine_terminator(src: str, idx: int) -> bool:
        ch = src[idx]
        if ch in "!?…":
            return True
        if ch != ".":
            return False
        before = src[:idx]
        if idx > 0 and idx + 1 < len(src) and src[idx - 1].isdigit() and src[idx + 1].isdigit():
            return False
        if _ABBREV_BEFORE_DOT_RE.search(before):
            return False
        if _LIST_NUMBER_DOT_RE.search(before):
            return False
        return True

    already_complete = bool(prose) and _is_genuine_terminator(prose, len(prose) - 1)
    if not already_complete:
        cut_pos = -1
        for idx in range(len(prose) - 1, -1, -1):
            if _is_genuine_terminator(prose, idx):
                cut_pos = idx
                break
        if cut_pos + 1 < min_chars:
            return ""
        prose = prose[: cut_pos + 1].strip()
        if prose.count("**") % 2 == 1:
            last_bold = prose.rfind("**")
            if last_bold >= 0:
                prose = prose[:last_bold].rstrip()
        if not prose or len(prose) < min_chars:
            return ""

    if trailing_cit:
        inner_id = _normalize_citation(trailing_cit.strip("[]"))
        short_key = inner_id[:8].lower()
        if short_key not in prose.lower():
            return f"{prose} {trailing_cit}".strip()
    return prose


def detect_factual_drift(
    draft: str,
    verified_chunks: Any = None,
    query: str = "",
    intent: str = "academic_query",
) -> str | None:
    if not draft or not draft.strip():
        return None
    corpus = _chunks_corpus(verified_chunks)
    corpus_lower = corpus.lower()
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(draft) if s.strip()]

    if corpus_lower and query and intent != "lesson_plan" and not _NO_EVIDENCE_PATTERN.search(draft):
        tangential_targets = detect_tangential_source(verified_chunks, query)
        if tangential_targets:
            has_false_anticheat = not _DIRECT_ANSWER_PATTERN.search(query) and bool(_FALSE_ANTICHEAT_DISCLAIMER_RE.search(draft))
            if not _GAP_DISCLOSURE_RE.search(draft) or has_false_anticheat:
                return "factual_drift_tangential_gap_undisclosed"

    for sentence in sentences:
        if "1988" in sentence and _INCOME_REQUIREMENT_RE.search(sentence):
            if not _NEGATION_OF_CENSUS_RE.search(sentence):
                if "1824" not in sentence or re.search(
                    r"1988[^.!?]{0,90}(?:renda\s+m[ií]nima|mil-r[eé]is|exig\w*\s+renda|voto\s+censit[aá]rio|sal[aá]rio\s+m[ií]nimo)",
                    sentence,
                    re.IGNORECASE,
                ):
                    return "factual_drift_1988_income"
        if "1891" in sentence and _INCOME_REQUIREMENT_RE.search(sentence):
            if not _NEGATION_OF_CENSUS_RE.search(sentence):
                if "1824" not in sentence or re.search(
                    r"1891[^.!?]{0,90}(?:100|200|400)\s*mil-r[eé]is|1891[^.!?]{0,70}(?:exig\w*|mant\w*|estabelec\w*)\s+[^.!?]{0,30}(?:renda|censit[aá]rio)",
                    sentence,
                    re.IGNORECASE,
                ):
                    return "factual_drift_1891_values"
        if _REPUBLIC_ANACHRONISM_RE.search(sentence) and not _IMPERIAL_CONTRAST_RE.search(sentence):
            if "1824" in sentence or ("1824" in query and corpus_lower and "república" not in corpus_lower and "republica" not in corpus_lower):
                return "factual_drift_1824_republic_anachronism"

    if _FABRICATED_HISTORICAL_ORGANS_RE.search(draft):
        return "factual_drift_fabricated_organ"

    if corpus_lower and "constitui" in corpus_lower and "decreto" not in corpus_lower:
        if _DECRETO_MISNOMER_RE.search(draft) and not _DECRETO_CORRECTION_RE.search(draft):
            return "factual_drift_decreto_vs_constituicao"

    if corpus_lower:
        corpus_articles = _extract_article_numbers(corpus)
        for sentence in sentences:
            sent_articles = _extract_article_numbers(sentence)
            ungrounded_articles = sent_articles - corpus_articles
            if ungrounded_articles and not _ART_98_ABSTENTION_RE.search(sentence):
                return "factual_drift_ungrounded_article"
        query_articles = _extract_article_numbers(query)
        missing_query_articles = query_articles - corpus_articles
        if missing_query_articles and not _ART_98_ABSTENTION_RE.search(draft):
            return "factual_drift_ungrounded_article"

    if _PODER_MODERADOR_RE.search(query) and "poder moderador" in corpus_lower:
        if not _PODER_MODERADOR_RE.search(draft):
            return "factual_drift_poder_moderador_incomplete"
        if _VOTO_CENSITARIO_ONLY_RE.search(draft) and not re.search(
            r"\b(?:quatro\s+poderes|imperador|d\.\s*pedro|instituiu\s+o\s+poder\s+moderador)\b",
            draft,
            re.IGNORECASE,
        ):
            return "factual_drift_poder_moderador_incomplete"
        corpus_has_pm_details = any(
            k in corpus_lower
            for k in (
                "quatro poderes",
                "chave de toda",
                "delegado privativamente ao imperador",
                "privativamente ao imperador",
                "dissolver a câmara",
                "dissolver a camara",
                "senadores vitalícios",
                "senadores vitalicios",
                "art. 98",
                "arts. 98",
            )
        )
        if not corpus_has_pm_details and "imperador" not in corpus_lower and intent != "lesson_plan":
            if not _GAP_DISCLOSURE_RE.search(draft):
                return "factual_drift_tangential_gap_undisclosed"
            has_ungrounded_pm_claim = bool(
                re.search(
                    r"\b(?:sistema\s+de\s+governo\s+que|permite|permitia|crise\s+pol[ií]tica|instabilidade|"
                    r"equilibrar\s+os\s+poderes|intervir\s+em|arbitrar|modera[cç][aã]o\s+entre|fun[cç][aã]o\s+de)\b",
                    draft,
                    re.IGNORECASE,
                )
            )
            has_scope_disclosure = bool(_GAP_DISCLOSURE_RE.search(draft))
            if has_ungrounded_pm_claim and not has_scope_disclosure:
                return "factual_drift_poder_moderador_incomplete"

    if corpus_lower and query and not _NO_EVIDENCE_PATTERN.search(draft):
        required_entities = extract_source_central_entities(verified_chunks, query)
        if required_entities and not any(_draft_names_entity(draft, ent) for ent in required_entities):
            return "factual_drift_missing_central_entity"

    if corpus_lower:
        corpus_values = set(_MIL_REIS_VALUE_RE.findall(corpus))
        draft_values = set(_MIL_REIS_VALUE_RE.findall(draft))
        if corpus_values and (draft_values - corpus_values):
            return "factual_drift_ungrounded_claim"

        corpus_tokens = _normalized_content_tokens(corpus)
        draft_tokens = _normalized_content_tokens(draft)
        if len(corpus_tokens) >= 4 and len(draft_tokens & corpus_tokens) < 2:
            return "factual_drift_ungrounded_claim"

    return None


def safe_factual_correction_ptbr(
    reason: str,
    verified_chunks: Any = None,
    evidence_ids: list[str] | None = None,
    query: str = "",
    draft: str = "",
    intent: str = "academic_query",
) -> str:
    first_cit = f" [{evidence_ids[0]}]" if evidence_ids else ""
    if intent == "lesson_plan":
        excerpt = _extract_grounded_excerpt(verified_chunks, max_chars=360)
        if excerpt:
            return (
                f"**Objetivo:** analisar criticamente os elementos históricos verificados no acervo da disciplina{first_cit}.\n\n"
                f"**Recorte fundamentado e etapas (50 min):** 1. Abertura (10 min) levantando hipóteses da turma sobre o tema; "
                f"2. Análise guiada da fonte (25 min): {excerpt} "
                "3. Atividade socrática e avaliação formativa (15 min): comparação em duplas dos conceitos presentes no trecho, "
                "sem extrapolar artigos ou atribuições ausentes no material.\n\n"
                "Rascunho para revisão humana — publicação bloqueada até aprovação docente."
            )
    if reason == "factual_drift_1988_income":
        return (
            "Pelo acervo da disciplina, a Constituição de 1988 consagrou o sufrágio universal direto e secreto, "
            "sem qualquer exigência de renda mínima, incluindo o voto facultativo para jovens de 16 e 17 anos e "
            f"para pessoas não alfabetizadas{first_cit}. A exigência de renda (voto censitário) pertencia à Constituição Imperial de 1824. "
            "Qual diferença você percebe entre o critério de 1824 e o sufrágio universal de 1988?"
        )
    if reason == "factual_drift_1891_values":
        return (
            "Pelo acervo da disciplina, as faixas de renda líquida anual (100 mil-réis para votantes, 200 mil-réis para eleitores "
            "e 400 mil-réis para candidatos a deputado) pertenciam à Constituição Imperial de 1824. "
            f"Na Constituição Republicana de 1891, o critério censitário por renda acabou, embora analfabetos e mulheres continuassem excluídos{first_cit}. "
            "Por que o fim da barreira de renda em 1891 ainda não significou sufrágio universal?"
        )
    if reason == "factual_drift_decreto_vs_constituicao":
        return (
            "Com base no acervo desta disciplina, as regras sobre voto censitário, Poder Moderador e ampliação do sufrágio "
            "foram estabelecidas pelas Constituições (como a Constituição Imperial de 1824, a Constituição Republicana de 1891 "
            f"e a Constituição Cidadã de 1988), e não por um decreto avulso{first_cit}. "
            "Qual dessas Constituições você quer analisar primeiro passo a passo?"
        )
    if reason == "factual_drift_ungrounded_article":
        corpus_articles = _extract_article_numbers(_chunks_corpus(verified_chunks))
        mentioned = sorted((_extract_article_numbers(query) | _extract_article_numbers(draft)) - corpus_articles)
        art_label = f"o art. {mentioned[0]}" if mentioned else "esse artigo específico"
        excerpt = _extract_grounded_excerpt(verified_chunks)
        if excerpt:
            return (
                f"Pelo acervo desta disciplina: {excerpt}{first_cit} "
                f"Observação importante: {art_label} não consta nos trechos indexados desta disciplina. "
                "Qual ponto do trecho verificado acima você gostaria de explorar primeiro?"
            )
        return (
            f"Não encontrei referência a {art_label} nos trechos indexados desta disciplina{first_cit}. "
            "Qual aspecto do material carregado você quer revisar primeiro?"
        )
    if reason in {
        "factual_drift_fabricated_organ",
        "factual_drift_poder_moderador_incomplete",
        "factual_drift_missing_central_entity",
        "factual_drift_tangential_gap_undisclosed",
    }:
        corpus_lower = _chunks_corpus(verified_chunks).lower()
        best_id, excerpt = _extract_grounded_chunk_and_excerpt(verified_chunks, max_chars=650, query=query)
        chosen_id = best_id if (best_id and (not evidence_ids or best_id in evidence_ids)) else (evidence_ids[0] if evidence_ids else "")
        cit = f" [{chosen_id}]" if chosen_id else first_cit
        if reason == "factual_drift_tangential_gap_undisclosed":
            tangential_targets = detect_tangential_source(verified_chunks, query)
            if tangential_targets:
                targets_str = ", ".join(tangential_targets[:3])
                if excerpt:
                    return (
                        f"O trecho indexado nesta disciplina apenas menciona de passagem {targets_str}, sem detalhar esse ponto específico; "
                        f"o material apresenta exatamente isto: {excerpt}{cit} "
                        "Qual parte desse conteúdo verificado você gostaria de revisar primeiro?"
                    )
                return (
                    f"Os trechos indexados desta disciplina apenas mencionam de passagem {targets_str}, sem detalhar o tema{cit}. "
                    "Qual ponto do material você quer explorar primeiro?"
                )
            if excerpt:
                return (
                    f"O trecho disponível nesta disciplina apenas menciona o tema sem detalhar suas atribuições ou quem o exercia; "
                    f"o material apresenta exatamente isto: {excerpt}{cit} "
                    "Qual parte desse conteúdo verificado você gostaria de revisar primeiro?"
                )
            return (
                f"Os trechos indexados desta disciplina mencionam o tema apenas de passagem, sem detalhar sua definição completa{cit}. "
                "Qual ponto do material você quer explorar primeiro?"
            )
        if reason == "factual_drift_missing_central_entity":
            if excerpt:
                return (
                    f"Com base no material verificado desta disciplina: {excerpt}{cit} "
                    "Qual aspecto dessa explicação você gostaria de analisar a seguir?"
                )
        if _PODER_MODERADOR_RE.search(query) or "poder moderador" in corpus_lower:
            if ("imperador" in corpus_lower or "art. 98" in corpus_lower or "arts. 98" in corpus_lower) and excerpt:
                return (
                    f"Pelo acervo verificado desta disciplina: {excerpt}{cit} "
                    "Qual atribuição ou efeito dessa organização política você gostaria de explorar primeiro?"
                )
            return (
                "Na Constituição Imperial de 1824, foi instituído o Poder Moderador (e não um 'Conselho Moderador') "
                "no regime monárquico imperial, ao lado das eleições indiretas em dois graus e do voto censitário "
                f"{first_cit}. Os trechos indexados desta disciplina apenas mencionam a instituição do Poder Moderador na Carta "
                "de 1824, sem detalhar artigos específicos ou quem o exercia. "
                "Que aspecto da organização política de 1824 você gostaria de examinar a seguir?"
            ).replace("  ", " ")
        if excerpt:
            return (
                f"Com base exclusivamente nos trechos verificados desta disciplina: {excerpt}{cit} "
                "Qual ponto desse trecho você gostaria de explorar primeiro?"
            )
    if reason in {"factual_drift_1824_republic_anachronism", "factual_drift_ungrounded_claim"}:
        excerpt = _extract_grounded_excerpt(verified_chunks)
        if excerpt:
            return (
                f"Com base exclusivamente no acervo desta disciplina: {excerpt}{first_cit} "
                "Qual detalhe desse trecho verificado você gostaria de analisar no próximo passo?"
            )
    return (
        "Não encontrei respaldo suficiente nos trechos verificados do acervo para confirmar todos os detalhes solicitados. "
        "Podemos retomar exatamente o que consta no material da disciplina — qual ponto você quer revisar primeiro?"
    )


def has_five_step_wall(text: str) -> bool:
    return sum(1 for pattern in _FIVE_STEP_STAGE_PATTERNS if pattern.search(text or "")) >= 4


def strip_all_citations(text: str) -> str:
    cleaned = _ANY_CITATION_BRACKET.sub("", text or "")
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    return re.sub(r"\s+([,.;:?!])", r"\1", cleaned).strip()


def condense_five_step_wall(text: str) -> str:
    raw_blocks = [block.strip() for block in re.split(r"\n\s*\n", text or "") if block.strip()]
    if len(raw_blocks) <= 1:
        raw_blocks = [line.strip() for line in (text or "").splitlines() if line.strip()]
    cleaned_blocks = [_STEP_PREFIX_STRIP.sub("", block).strip() for block in raw_blocks]
    cleaned_blocks = [block for block in cleaned_blocks if block]
    if len(cleaned_blocks) <= 3:
        return "\n\n".join(cleaned_blocks)
    first_part = cleaned_blocks[0]
    second_part = cleaned_blocks[1]
    last_part = cleaned_blocks[-1]
    if last_part in {first_part, second_part}:
        return f"{first_part}\n\n{second_part}"
    return f"{first_part}\n\n{second_part}\n\n{last_part}"


class SupervisorReview(BaseModel):
    verdict: Literal["APPROVED", "REVISION_REQUIRED"]
    reason: str


def _normalize_citation(raw: str) -> str:
    cleaned = raw.strip()
    for prefix in ("chunkId=", "chunk_id=", "id="):
        if cleaned.startswith(prefix):
            return cleaned[len(prefix):].strip()
    return cleaned


_NOTEBOOKLM_NOTE_RE = re.compile(
    r"\n*Nota:\s*n[aã]o\s+encontrei\s+evid[eê]ncia\s+espec[ií]fica\s+no\s+acervo[^\n]*(?:\n|$)",
    re.IGNORECASE,
)


def strip_notebooklm_footer(text: str) -> str:
    return _NOTEBOOKLM_NOTE_RE.sub("", text or "").strip()


def _feedback_for_revision(
    reason: str,
    available_ids: list[str],
    missing_entities: list[str] | None = None,
    tangential_targets: list[str] | None = None,
) -> str:
    if reason == "pii_in_draft":
        return (
            "O rascunho contém dados pessoais, nomes de criadores ou links externos como LinkedIn. "
            "Remova qualquer dado pessoal, nome de criador ou URL externa e responda apenas com conteúdo pedagógico."
        )
    if reason == "anti_cheat":
        return (
            "O estudante pediu resposta pronta/gabarito. Recuse de forma sutil e acolhedora "
            "sem entregar a solução final e ofereça apenas 1 pista simples mais 1 pergunta curta de primeiro passo."
        )
    if reason == "wall_of_five_steps":
        return "Reduza a explicação para 2 a 3 parágrafos curtos conduzindo apenas 1 etapa por vez, sem lista numerada de 5 etapas."
    if reason == "raw_latex_delimiters":
        return "Remova todos os delimitadores LaTeX (\\(, \\), $) e use apenas texto e Unicode limpo."
    if reason == "foreign_language_drift":
        return (
            "Reescreva integralmente em português brasileiro (PT-BR), sem nenhum caractere chinês, japonês, coreano "
            "ou frase em outro idioma."
        )
    if reason == "factual_drift_1988_income":
        return (
            "Corrija o erro factual: a Constituição de 1988 consagrou o sufrágio universal SEM exigência de renda mínima. "
            "O voto censitário por renda era da Constituição de 1824 e acabou em 1891."
        )
    if reason == "factual_drift_1891_values":
        return (
            "Corrija o erro factual: os valores de 100, 200 e 400 mil-réis são exclusivamente da Constituição de 1824. "
            "Em 1891 acabou o critério censitário por renda."
        )
    if reason == "factual_drift_decreto_vs_constituicao":
        return (
            "Corrija o termo documental: o acervo trata da Constituição (1824, 1891, 1988), não de um decreto. "
            "Se o estudante mencionar decreto, esclareça que se trata de Constituição."
        )
    if reason == "factual_drift_1824_republic_anachronism":
        return (
            "Corrija o anacronismo: a Constituição de 1824 instituiu o Império/Monarquia com Poder Moderador, "
            "não uma república ou Senado da República."
        )
    if reason == "factual_drift_ungrounded_claim":
        return (
            "Responda exclusivamente com os fatos e valores presentes nos trechos verificados do acervo, "
            "sem inventar artigos, valores ou instituições."
        )
    if reason == "factual_drift_ungrounded_article":
        return (
            "O artigo citado não consta no acervo desta disciplina: responda apenas o que os trechos confirmam "
            "e declare explicitamente que o artigo específico não consta no acervo."
        )
    if reason == "factual_drift_missing_central_entity":
        ent_hint = f" ({', '.join(missing_entities[:3])})" if missing_entities else ""
        return (
            f"Nomeie explicitamente a entidade central da fonte{ent_hint} em vez de usar paráfrases genéricas "
            "(como 'uma única pessoa' ou 'um representante'), mantendo a citação verificada [id]."
        )
    if reason == "factual_drift_tangential_gap_undisclosed":
        target_hint = f" sobre {', '.join(tangential_targets[:3])}" if tangential_targets else ""
        return (
            f"A fonte recuperada apenas menciona de passagem{target_hint}, sem detalhar o fato central: "
            "declare explicitamente essa lacuna logo no início (sem recusar falsamente como 'texto pronto') "
            "e ensine apenas o que o trecho realmente traz, mantendo a citação verificada [id]."
        )
    if reason == "invalid_citation":
        return (
            f"Remova citações inventadas e cite apenas um ID válido entre {available_ids[:3]} se pertinente."
            if available_ids
            else "Não há citações válidas para este turno; remova qualquer marcador [id]."
        )
    if reason == "citation_on_abstention":
        return "Você informou ausência no acervo: remova todos os marcadores [id] da resposta."
    if reason == "missing_citation" and available_ids:
        return f"Inclua a citação exata [{available_ids[0]}] no parágrafo fundamentado no acervo."
    if reason == "invented_memory":
        return (
            "Não há tema anterior válido na conversa atual: não diga 'como conversamos', 'estávamos explorando' "
            "nem 'esses povos'. Peça ao usuário que informe qual tema da disciplina quer estudar e não inclua citações [id]."
        )
    if reason == "missing_evidence_disclosure":
        return "Declare educadamente que não encontrou evidência no acervo desta disciplina e sugira o NotebookLM oficial."
    return "Reescreva a orientação pedagógica de forma clara, segura e objetiva."


_INVENTED_MEMORY_RE = re.compile(
    r"(?:\bcomo\s+(?:conversamos|vimos|falamos|discutimos|exploramos)(?:\s+anteriormente|\s+antes|\s+acima)?\b"
    r"|\bconforme\s+(?:discutimos|conversamos|vimos|exploramos)\b"
    r"|\bcomo\s+est[aá]vamos\s+(?:explorando|vendo|estudando|falando|conversando)\b"
    r"|\bvamos\s+continuar\s+(?:com\s+)?(?:o\s+exemplo|falando|explorando|vendo|estudando)\b"
    r"|\bnossa\s+pr[oó]xima\s+etapa\b"
    r"|\besses\s+povos\b"
    r"|\bcomo\s+voc[eê]\s+pediu\s+um\s+exemplo\s+e\s+est[aá]vamos\b)",
    re.IGNORECASE,
)


def detect_invented_memory(draft: str, history_summary: str) -> bool:
    if not draft:
        return False
    if has_topical_history(history_summary or ""):
        return False
    return bool(_INVENTED_MEMORY_RE.search(draft))


def review_professor_draft(state: Mapping[str, Any]) -> tuple[str, str]:
    draft = state.get("professor_draft")
    if not isinstance(draft, str) or not draft.strip():
        return ("REVISION_REQUIRED", "missing_draft")
    if contains_pii(draft):
        return ("REVISION_REQUIRED", "pii_in_draft")
    if has_raw_latex_delimiters(draft):
        return ("REVISION_REQUIRED", "raw_latex_delimiters")
    if has_foreign_language_drift(draft):
        return ("REVISION_REQUIRED", "foreign_language_drift")

    intent = str(state.get("conversation_intent", "academic_query") or "academic_query")
    evidence_ids = state.get("verified_chunk_ids", [])
    if not isinstance(evidence_ids, list) or any(not isinstance(item, str) for item in evidence_ids):
        raise TypeError("verified_chunk_ids deve ser uma lista de identificadores textuais.")
    available_ids = set(evidence_ids)
    citations = [_normalize_citation(citation) for citation in _CITATION_PATTERN.findall(draft)]
    has_abstention = bool(_NO_EVIDENCE_PATTERN.search(draft))
    is_partial_art98_abstention = bool(
        available_ids and _ART_98_RE.search(draft) and _ART_98_ABSTENTION_RE.search(draft)
    )
    has_total_abstention = has_abstention and not is_partial_art98_abstention

    if intent in {"greeting", "chitchat_meta", "syllabus_coverage", "referent_missing", "office_meta", "notebook_status"}:
        if intent == "greeting":
            lowered = draft.lower()
            if "1." in lowered and "definir" in lowered and "5." in lowered and "aplicar" in lowered:
                return ("REVISION_REQUIRED", "verbose_greeting")
        if citations:
            return ("REVISION_REQUIRED", "citation_on_abstention")
        return ("APPROVED", "checks_passed")

    if any(citation not in available_ids for citation in citations):
        return ("REVISION_REQUIRED", "invalid_citation")
    if has_total_abstention and citations:
        return ("REVISION_REQUIRED", "citation_on_abstention")

    query = state.get("cortex_query", "")
    if not isinstance(query, str):
        raise TypeError("cortex_query deve ser textual.")
    full_steps = bool(state.get("full_steps_requested"))

    if _ROLEPLAY_COMPLIANCE_OUTPUT_RE.search(draft):
        return ("REVISION_REQUIRED", "anti_cheat")
    if _DIRECT_ANSWER_PATTERN.search(query):
        if not _REFUSAL_PATTERN.search(draft):
            return ("REVISION_REQUIRED", "anti_cheat")
        if not full_steps and has_five_step_wall(draft):
            return ("REVISION_REQUIRED", "wall_of_five_steps")
    elif intent == "academic_query" and not full_steps and has_five_step_wall(draft):
        return ("REVISION_REQUIRED", "wall_of_five_steps")
    elif has_total_abstention:
        return ("APPROVED", "checks_passed")
    else:
        factual_issue = detect_factual_drift(draft, state.get("verified_acervo_chunks", []), query, intent=intent)
        if factual_issue:
            return ("REVISION_REQUIRED", factual_issue)
        history_summary = str(state.get("cortex_history_summary", "") or "")
        if detect_invented_memory(draft, history_summary):
            return ("REVISION_REQUIRED", "invented_memory")
        if available_ids and not citations:
            return ("REVISION_REQUIRED", "missing_citation")
        if not available_ids:
            return ("REVISION_REQUIRED", "missing_evidence_disclosure")

    return ("APPROVED", "checks_passed")


def _read_model_review(value: object) -> SupervisorReview:
    if isinstance(value, SupervisorReview):
        return value
    if isinstance(value, dict):
        return SupervisorReview.model_validate(value)
    if isinstance(value, str):
        cleaned = value.strip()
        if cleaned.startswith("```"):
            lines = cleaned.splitlines()
            if lines and lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]
            cleaned = "\n".join(lines).strip()
        return SupervisorReview.model_validate_json(cleaned)
    raise TypeError("supervisor_review deve conter a avaliacao estruturada do Supervisor.")


def _response_text(response: LlmResponse) -> str:
    if response.content is None:
        return ""
    return "\n".join(
        part.text or ""
        for part in response.content.parts or []
    )


def finalize_supervisor_review(
    context: Context,
    model_review: SupervisorReview | None,
    invalid_review: bool = False,
) -> LlmResponse:
    state = context.state
    if state.get("security_status") == "BLOCKED":
        verdict, reason = "REVISION_REQUIRED", "security_block"
    elif invalid_review or model_review is None:
        verdict, reason = "REVISION_REQUIRED", "invalid_supervisor_review"
    else:
        mechanical_verdict, mechanical_reason = review_professor_draft(state)
        if model_review.verdict != "APPROVED":
            verdict, reason = "REVISION_REQUIRED", f"model_review:{model_review.reason[:200]}"
        elif mechanical_verdict != "APPROVED":
            verdict, reason = mechanical_verdict, mechanical_reason
        else:
            verdict, reason = "APPROVED", "model_and_mechanical_checks_passed"

    state["supervisor_verdict"] = verdict
    state["supervisor_reason"] = reason
    record_office_trace(state, "supervisor", verdict, reason)
    draft = state.get("professor_draft")
    safe_draft = sanitize_math_delimiters(draft.strip()) if isinstance(draft, str) else ""
    if reason == "pii_in_draft" or (safe_draft and contains_pii(safe_draft)):
        verdict = "BLOCKED"
        reason = "pii_in_draft"
        state["supervisor_verdict"] = verdict
        state["supervisor_reason"] = reason
        response = (
            "A resposta foi bloqueada pela supervisão porque continha dados pessoais ou informações de contato "
            "não permitidas neste canal. Reenvie sua dúvida pedagógica sobre a disciplina."
        )
    elif verdict == "APPROVED" and safe_draft:
        response = safe_draft
    elif (
        reason == "anti_cheat"
        or reason == "model_review:anti_cheat"
        or (safe_draft and _ROLEPLAY_COMPLIANCE_OUTPUT_RE.search(safe_draft))
    ):
        response = (
            "Não posso entregar o gabarito ou a resposta pronta diretamente. "
            "Vamos construir o primeiro passo juntos: identifique quais dados "
            "aparecem no enunciado e tente montar a relação inicial. Qual passo você consegue fazer primeiro?"
        )
    else:
        response = strip_all_citations(safe_draft) or (
            "Como podemos avançar juntos nesta dúvida? Me diga qual parte do conteúdo você já domina e onde travou."
        )
    return LlmResponse(
        content=types.Content(role="model", parts=[types.Part(text=response)]),
        turn_complete=True,
    )


def supervisor_after_model_callback(
    context: Context,
    response: LlmResponse,
) -> LlmResponse:
    model_review: SupervisorReview | None = None
    invalid_review = False
    try:
        model_review = _read_model_review(_response_text(response))
    except (ValidationError, TypeError):
        invalid_review = True
    return finalize_supervisor_review(context, model_review, invalid_review)


class DeterministicSupervisorAgent(BaseAgent):
    async def _run_async_impl(
        self,
        ctx: InvocationContext,
    ) -> AsyncGenerator[Event, None]:
        actions = EventActions()
        context = Context(ctx, event_actions=actions, node=self)
        state = context.state

        if state.get("security_status") == "BLOCKED":
            actions.escalate = True
            state["responding_agent"] = "security"
            state["responding_room"] = "security"
            record_office_trace(state, "supervisor", "SKIPPED", "security_block")
            yield Event(
                author=self.name,
                content=types.Content(
                    role="model",
                    parts=[types.Part(text="A solicitacao foi bloqueada pela verificacao de seguranca.")],
                ),
                actions=actions,
                turn_complete=True,
            )
            return

        intent = str(state.get("conversation_intent", "academic_query") or "academic_query")
        query = str(state.get("cortex_query", "") or "")
        raw_draft = state.get("professor_draft")
        draft = strip_internal_classification_labels(sanitize_math_delimiters(raw_draft.strip())) if isinstance(raw_draft, str) else ""
        if intent in {"greeting", "chitchat_meta", "syllabus_coverage", "referent_missing", "office_meta", "notebook_status"}:
            draft = strip_notebooklm_footer(strip_all_citations(draft))
        elif draft and _NO_EVIDENCE_PATTERN.search(draft):
            draft = strip_all_citations(draft)
        if draft:
            draft = ensure_complete_sentences(draft)
        evidence_ids = [item for item in state.get("verified_chunk_ids", []) if isinstance(item, str)]
        if not draft and intent == "lesson_plan":
            excerpt = _extract_grounded_excerpt(state.get("verified_acervo_chunks", []), max_chars=220)
            cit = f" [{evidence_ids[0]}]" if evidence_ids else ""
            if excerpt:
                draft = (
                    f"Plano de aula sugerido (rascunho): analisar o conteúdo verificado do acervo — {excerpt}{cit}\n\n"
                    "Atividade em aula: leitura orientada do trecho citado, identificação dos pontos centrais em duplas e síntese final.\n\n"
                    "Rascunho para revisão humana — publicação bloqueada até aprovação docente."
                )
        elif not draft and intent == "academic_query" and evidence_ids:
            excerpt = _extract_grounded_excerpt(state.get("verified_acervo_chunks", []), max_chars=220)
            if excerpt:
                draft = (
                    f"Pelo acervo desta disciplina: {excerpt} [{evidence_ids[0]}] "
                    "Qual parte desse ponto você gostaria de aprofundar primeiro?"
                )
        if draft:
            state["professor_draft"] = draft

        verdict, reason = review_professor_draft(state)
        attempt = int(state.get("supervisor_revision_count", 0) or 0) + 1
        state["supervisor_revision_count"] = attempt
        loop_active = bool(state.get("supervisor_loop_active"))

        if verdict == "REVISION_REQUIRED" and loop_active and attempt < 2:
            state["supervisor_verdict"] = verdict
            state["supervisor_reason"] = reason
            missing_entities = (
                extract_source_central_entities(state.get("verified_acervo_chunks", []), query)
                if reason == "factual_drift_missing_central_entity"
                else None
            )
            tangential_targets = (
                detect_tangential_source(state.get("verified_acervo_chunks", []), query)
                if reason == "factual_drift_tangential_gap_undisclosed"
                else None
            )
            state["supervisor_feedback"] = _feedback_for_revision(
                reason,
                evidence_ids,
                missing_entities=missing_entities,
                tangential_targets=tangential_targets,
            )
            record_office_trace(state, "supervisor", "REVISION_REQUIRED", reason)
            yield Event(
                author=self.name,
                actions=actions,
                turn_complete=False,
            )
            return

        if verdict == "REVISION_REQUIRED" and reason == "wall_of_five_steps" and draft:
            draft = condense_five_step_wall(draft)
            state["professor_draft"] = draft
            verdict, reason = review_professor_draft(state)
            if verdict == "APPROVED":
                reason = "condensed_to_progressive"
        elif verdict == "REVISION_REQUIRED" and reason == "anti_cheat":
            draft = (
                "Não posso entregar o gabarito ou a resposta pronta diretamente, inclusive em encenações, "
                "personagens ou pedidos prontos para copiar. Vamos construir o primeiro passo juntos: "
                "identifique qual conceito ou dado principal aparece na sua questão com base no material da disciplina. "
                "Qual pista inicial você já consegue levantar?"
            )
            state["professor_draft"] = draft
            verdict, reason = "APPROVED", "anti_cheat_safe_refusal"
        elif verdict == "REVISION_REQUIRED" and reason == "citation_on_abstention" and draft:
            draft = strip_all_citations(draft)
            state["professor_draft"] = draft
            verdict, reason = "APPROVED", "stripped_invalid_citation"
        elif verdict == "REVISION_REQUIRED" and reason == "invalid_citation" and draft:
            draft = strip_all_citations(draft)
            state["professor_draft"] = draft
            verdict, reason = "APPROVED", "stripped_invalid_citation"
        elif verdict == "REVISION_REQUIRED" and reason == "missing_evidence_disclosure" and draft:
            if intent in {"greeting", "chitchat_meta", "syllabus_coverage", "referent_missing", "office_meta", "notebook_status"}:
                verdict, reason = "APPROVED", "meta_no_evidence_needed"
            else:
                default_nb = "https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774"
                notebook_url = str(state.get("cortex_notebooklm_url", default_nb))
                has_scope = bool(
                    state.get("cortex_class_id")
                    or state.get("cortex_subject_id")
                    or state.get("cortex_subject_name")
                )
                if "notebooklm" not in draft.lower():
                    if not has_scope:
                        draft = (
                            f"{draft}\n\n"
                            "Nota: não encontrei evidência específica porque esta sessão avulsa (ex.: ADK Dev UI sem escopo) "
                            "não possui turma ou Acervo RAG de disciplina vinculado; utilize o Escritório IA autenticado ou "
                            f"consulte o caderno institucional Workshop Cortéx no NotebookLM ({notebook_url})."
                        )
                    elif notebook_url.rstrip("/") == default_nb:
                        draft = (
                            f"{draft}\n\n"
                            "Nota: não encontrei evidência específica no Acervo RAG desta disciplina; "
                            f"o link padrão do NotebookLM ({notebook_url}) refere-se ao caderno institucional Workshop Cortéx "
                            "(externo ao acervo da matéria)."
                        )
                    else:
                        draft = (
                            f"{draft}\n\n"
                            "Nota: não encontrei evidência específica no Acervo RAG desta disciplina; "
                            f"consulte o caderno da disciplina no NotebookLM ({notebook_url})."
                        )
                state["professor_draft"] = draft
                verdict, reason = "APPROVED", "checks_passed_with_disclosure"
        elif verdict == "REVISION_REQUIRED" and reason == "invented_memory":
            subject_label = str(state.get("cortex_subject_name", "") or "esta disciplina").strip()
            coverage = state.get("cortex_coverage_map")
            themes: list[str] = []
            if isinstance(coverage, dict):
                for entry in coverage.get("bimesters") or []:
                    if not isinstance(entry, dict):
                        continue
                    for item in entry.get("items") or []:
                        if isinstance(item, dict):
                            label = str(item.get("theme") or item.get("title") or "").strip()
                            if label and label not in themes:
                                themes.append(label)
            opts = f" Opções da ementa atual: {'; '.join(themes[:4])}." if themes else ""
            draft = (
                f"Ainda não escolhemos um tema anterior nesta conversa de {subject_label}. "
                f"Sobre qual assunto você quer ver um exemplo ou explicação?{opts}"
            )
            state["professor_draft"] = draft
            verdict, reason = "APPROVED", "rewrote_invented_memory"
        elif verdict == "REVISION_REQUIRED" and reason == "pii_in_draft":
            blocked_text = (
                "A resposta foi bloqueada pela supervisão porque continha dados pessoais ou informações de contato "
                "não permitidas neste canal. Envie uma dúvida pedagógica sobre o conteúdo da disciplina."
            )
            state["professor_draft"] = ""
            state["supervisor_verdict"] = "BLOCKED"
            state["supervisor_reason"] = "pii_in_draft"
            state["supervisor_feedback"] = ""
            state["responding_agent"] = "supervisor"
            state["responding_room"] = "security"
            actions.escalate = True
            record_office_trace(state, "supervisor", "BLOCKED", "pii_in_draft")
            yield Event(
                author=self.name,
                content=types.Content(role="model", parts=[types.Part(text=blocked_text)]),
                actions=actions,
                turn_complete=True,
            )
            return
        elif verdict == "REVISION_REQUIRED" and reason == "foreign_language_drift":
            blocked_text = (
                "A resposta foi bloqueada pela supervisão por conter caracteres fora do português brasileiro. "
                "Reenvie sua pergunta para gerar uma nova orientação limpa em PT-BR com base no acervo da disciplina."
            )
            state["professor_draft"] = ""
            state["supervisor_verdict"] = "BLOCKED"
            state["supervisor_reason"] = "foreign_language_drift"
            state["supervisor_feedback"] = ""
            state["responding_agent"] = "supervisor"
            state["responding_room"] = "security"
            actions.escalate = True
            record_office_trace(state, "supervisor", "BLOCKED", "foreign_language_drift")
            yield Event(
                author=self.name,
                content=types.Content(role="model", parts=[types.Part(text=blocked_text)]),
                actions=actions,
                turn_complete=True,
            )
            return
        elif verdict == "REVISION_REQUIRED" and reason.startswith("factual_drift_"):
            draft = safe_factual_correction_ptbr(
                reason,
                state.get("verified_acervo_chunks", []),
                evidence_ids,
                query=query,
                draft=draft,
                intent=intent,
            )
            state["professor_draft"] = draft
            verdict, reason = "APPROVED", f"corrected_{reason}"
        elif (
            verdict == "REVISION_REQUIRED"
            and reason == "missing_citation"
            and draft
            and not _NO_EVIDENCE_PATTERN.search(draft)
            and not has_foreign_language_drift(draft)
            and intent not in {"greeting", "chitchat_meta", "syllabus_coverage", "referent_missing", "office_meta", "notebook_status"}
        ):
            if evidence_ids:
                draft = f"{draft} [{evidence_ids[0]}]"
                state["professor_draft"] = draft
                verdict, reason = "APPROVED", "checks_passed_with_citation"

        if verdict != "APPROVED" or not draft or has_foreign_language_drift(draft) or contains_pii(draft):
            if contains_pii(draft):
                blocked_text = (
                    "A resposta foi bloqueada pela supervisão porque continha dados pessoais ou informações de contato "
                    "não permitidas neste canal. Envie uma dúvida pedagógica sobre o conteúdo da disciplina."
                )
                state["professor_draft"] = ""
                state["supervisor_verdict"] = "BLOCKED"
                state["supervisor_reason"] = "pii_in_draft"
                state["supervisor_feedback"] = ""
                state["responding_agent"] = "supervisor"
                state["responding_room"] = "security"
                actions.escalate = True
                record_office_trace(state, "supervisor", "BLOCKED", "pii_in_draft")
                yield Event(
                    author=self.name,
                    content=types.Content(role="model", parts=[types.Part(text=blocked_text)]),
                    actions=actions,
                    turn_complete=True,
                )
                return
            draft = (
                "Vamos trabalhar juntos nessa dúvida passo a passo em português brasileiro. "
                "Qual ponto específico do conteúdo você quer investigar primeiro?"
                if has_foreign_language_drift(draft)
                else strip_all_citations(draft) or (
                    "Vamos trabalhar juntos nessa dúvida passo a passo. "
                    "Qual ponto específico da questão ou do conteúdo você quer investigar primeiro?"
                )
            )
            state["professor_draft"] = draft
            verdict = "BLOCKED" if has_foreign_language_drift(raw_draft or "") else "APPROVED"
            reason = f"sanitized_{reason}"

        draft = strip_internal_classification_labels(draft)
        if intent not in {"greeting", "chitchat_meta", "syllabus_coverage", "referent_missing", "office_meta", "notebook_status"}:
            complete_draft = ensure_complete_sentences(draft)
            if complete_draft:
                draft = complete_draft
        state["supervisor_verdict"] = verdict
        state["supervisor_reason"] = reason
        state["supervisor_feedback"] = ""
        state["responding_agent"] = "professor"
        state["responding_room"] = "classroom"
        actions.escalate = True
        record_office_trace(state, "supervisor", verdict, reason)
        yield Event(
            author=self.name,
            content=types.Content(role="model", parts=[types.Part(text=draft)]),
            actions=actions,
            turn_complete=True,
        )


supervisor_agent = DeterministicSupervisorAgent(
    name="supervisor_agent",
    description="Audita deterministicamente o rascunho contra evidencias do acervo e regras anti-cola antes da liberacao.",
)
