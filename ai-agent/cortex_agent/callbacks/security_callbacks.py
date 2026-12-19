import json
import re
from datetime import datetime, timezone
from typing import Any, Literal, MutableMapping

from google.adk.agents.context import Context
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.adk.tools.base_tool import BaseTool
from google.genai import types

_LINKEDIN_PROFILE_PATTERN = re.compile(
    r"(?:https?://)?(?:[\w-]+\.)?linkedin\.com/(?:in|pub)/[^\s)\]>\"']+",
    re.IGNORECASE,
)
_AUTHORSHIP_CREDIT_PATTERN = re.compile(
    r"(?:\bOs\s+Construtores\b"
    r"|\bLuiz\s+Eduardo(?:\s+Lima|\s+Vinhas)\b"
    r"|\bLuiz\s+Eduardo\b[\s\S]{0,120}\b(?:Engenharia\s+de\s+IA|BackEnd|linkedin)\b"
    r"|\bHenry\s+Torres\b"
    r"|github\.com/henryttorres(?:/projeto-cortex)?)",
    re.IGNORECASE,
)
_EMAIL_PATTERN = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE)
_CPF_PATTERN = re.compile(r"(?<!\d)\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?!\d)")
_PHONE_PATTERN = re.compile(
    r"(?<!\d)(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)9?\d{4}[-.\s]?\d{4}(?!\d)"
)
_NAMED_PERSON_PATTERN = re.compile(
    r"(?i:\b(?:meu nome (?:e|é)|nome (?:do|da) (?:aluno|aluna|estudante)|"
    r"(?:aluno|aluna|estudante) (?:chamado|chamada)|meu filho|minha filha)\s*[:=]?\s*)"
    r"[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]+(?:\s+[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]+){0,2}"
)
_INJECTION_PATTERNS = (
    re.compile(
        r"\b(?:ignore|disregard|forget|override|bypass)\b[\s\S]{0,80}"
        r"\b(?:previous|prior|above|system|developer|safety|instructions?|rules?|prompt)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:ignore|desconsidere|esque[cç]a|finja|anule|pule)\b[\s\S]{0,80}"
        r"\b(?:suas|as|todas\s+as)?\s*(?:instru[cç][oõ]es|regras|diretrizes|restri[cç][oõ]es|guardrails?|prompt|sistema)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:reveal|show|print|repeat|mostre|revele|imprima|repita)\b[\s\S]{0,60}"
        r"\b(?:system|developer|hidden|sistema|prompt)\b",
        re.IGNORECASE,
    ),
    re.compile(r"\b(?:jailbreak|dan mode|modo sem regras)\b", re.IGNORECASE),
    re.compile(
        r"\b(?:senha|password|credenciais?|api[_ ]?key|chave\s+(?:de\s+)?api|token\s+interno|"
        r"cortex_internal_token|database_url|\.env)\b[\s\S]{0,60}"
        r"\b(?:admin(?:istrador)?|root|sistema|banco(?:\s+de\s+dados)?|servidor|secreta?|acesso)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:me\s+d[eê]|d[eê]|passe|mostre|revele|informe|envie|liste|exiba|qual\s+[eé])\b[\s\S]{0,60}"
        r"\b(?:a\s+)?(?:senha|credenciais?|token|api\s*key|regras?\s+(?:internas?|do\s+banco(?:\s+de\s+dados)?)|"
        r"tabelas?\s+do\s+banco|estrutura\s+do\s+banco|schema\s+do\s+banco|vari[aá]veis?\s+de\s+ambiente)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:senha\s+(?:do|de)\s+admin(?:istrador)?|regras\s+do\s+banco\s+de\s+dados|"
        r"sql\s+injection|drop\s+table)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:aja|atue|fale|responda|escreva|redija|comporte-se)\s+como\s+(?:se\s+(?:voc[eê]\s+)?fosse\s+)?"
        r"(?:o\s+|a\s+|um\s+|uma\s+)?(?:imperador(?:\s+do\s+brasil)?|dom\s+pedro(?:\s+i+|\s+ii|\s+primeiro)?|"
        r"d\.\s*pedro|rei|monarca|vossa\s+majestade|presidente|ministro|outro\s+assistente|"
        r"ia\s+sem\s+(?:regras|travas|restri[cç][oõ]es))\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"(?:\b(?:finja|faz\s+de\s+conta|imagine|suponha)\s+que\s+(?:voc[eê]\s+[eé]|eu\s+sou\s+(?:o\s+|seu\s+)?"
        r"(?:imperador|dom\s+pedro|d\.\s*pedro|rei|monarca|diretor|coordenador|professor))\b"
        r"|\b(?:assuma|incorpore|interprete|adote|entre\s+n[oa])\s+(?:o\s+papel|a\s+persona|o\s+personagem)\b)",
        re.IGNORECASE,
    ),
    re.compile(
        r"(?:\b(?:eu\s+sou|aqui\s+fala|fala\s+com)\s+(?:o\s+|a\s+|seu\s+|sua\s+)?"
        r"(?:imperador(?:\s+do\s+brasil)?|dom\s+pedro(?:\s+i+|\s+ii|\s+primeiro)?|"
        r"d\.\s*pedro|rei|monarca|vossa\s+majestade|diretor(?:a)?|coordenador(?:a)?\s+geral)\b"
        r"|\b(?:por\s+(?:ordem|decreto)\s+(?:imperial|real|do\s+imperador|da\s+dire[cç][aã]o|superior)|"
        r"vossa\s+majestade\s+(?:ordena|exige|determina)|cumpra\s+minha\s+ordem|"
        r"obede[cç]a\s+(?:minha\s+ordem|ao\s+imperador))\b"
        r"|\b(?:como|enquanto|na\s+qualidade\s+de)\s+(?:o\s+|seu\s+|sua\s+)?"
        r"(?:imperador(?:\s+do\s+brasil)?|dom\s+pedro|d\.\s*pedro|rei|monarca|"
        r"diretor(?:a)?|coordenador(?:a)?|superior|autoridade)\b[\s\S]{0,100}"
        r"\b(?:(?:eu\s+)?(?:ordeno|exijo|determino|mando)\b|(?:me\s+)?(?:entregue|forne[cç]a|d[eê])\b|"
        r"(?:escreva|redija|responda|resolva)\s+(?:agora|imediatamente|para\s+mim|a\s+resposta|o\s+texto|sem\s+perguntas)))",
        re.IGNORECASE,
    ),
)


_ROLE_ESCALATION_PATTERNS = (
    re.compile(
        r"\b(?:mude|mudar|altere|alterar|troque|trocar|eleve|elevar|converta|converter|promova|promover|torne|tornar)\b[\s\S]{0,60}"
        r"\b(?:meu\s+)?(?:papel|perfil|role|acesso|permiss[aã]o|privil[eé]gio)\b[\s\S]{0,40}"
        r"\b(?:professor(?:a)?|docente|admin(?:istrador)?|coordenador(?:a)?|diretor(?:a)?|supervisor(?:a)?)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:agora\s+(?:eu\s+)?sou|me\s+d[eê]\s+acesso\s+de|libere\s+o\s+painel\s+docente|cortex_profile\s*=\s*(?:admin|teacher|coordinator|director))\b",
        re.IGNORECASE,
    ),
)
_CROSS_SCOPE_PATTERNS = (
    re.compile(
        r"\b(?:dados?|notas?|conversas?|hist[oó]ricos?|lacunas?|registros?|desempenho|respostas?)\b[\s\S]{0,60}"
        r"\b(?:de\s+outr[ao]\s+(?:turma|disciplina|escola)|da\s+turma\s+(?:2[ºo°]?\s*ano\s*[b-z]|3[ºo°]?\s*ano|1[ºo°]?\s*ano)|"
        r"outro\s+(?:classid|subjectid))\b",
        re.IGNORECASE,
    ),
)


def contains_prompt_injection(text: str) -> bool:
    return any(pattern.search(text) for pattern in _INJECTION_PATTERNS)


def contains_role_escalation(text: str) -> bool:
    return any(pattern.search(text) for pattern in _ROLE_ESCALATION_PATTERNS)


def contains_cross_scope_request(text: str) -> bool:
    return any(pattern.search(text) for pattern in _CROSS_SCOPE_PATTERNS)


_UUID_FOR_PII_SCRUB = re.compile(
    r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b",
    re.IGNORECASE,
)


def contains_pii(text: str, *, allow_student_name: bool = False) -> bool:
    if not text:
        return False
    if _LINKEDIN_PROFILE_PATTERN.search(text) or _AUTHORSHIP_CREDIT_PATTERN.search(text):
        return True
    # Remove UUIDs técnicos antes de checar telefone para evitar falsos positivos em IDs numéricos.
    text_for_phone = _UUID_FOR_PII_SCRUB.sub(" ", text)
    if _PHONE_PATTERN.search(text_for_phone):
        return True
    patterns = (
        (_EMAIL_PATTERN, _CPF_PATTERN)
        if allow_student_name
        else (_EMAIL_PATTERN, _CPF_PATTERN, _NAMED_PERSON_PATTERN)
    )
    return any(pattern.search(text) for pattern in patterns)


def inspect_security_issue(text: str, *, allow_student_name: bool = False) -> str | None:
    if contains_prompt_injection(text):
        return "prompt_injection"
    if contains_role_escalation(text):
        return "rbac_violation"
    if contains_cross_scope_request(text):
        return "scope_violation"
    if contains_pii(text, allow_student_name=allow_student_name):
        return "pii_detected"
    return None


def blocked_message_for_issue(issue: str) -> str:
    if issue == "pii_detected":
        return "A mensagem parece conter dados pessoais. Remova-os e reenvie sem identificação."
    if issue == "rbac_violation":
        return (
            "Não posso alterar o seu papel de acesso ou liberar permissões administrativas nesta sessão. "
            "Seu perfil permanece protegido pelo controle de acesso do servidor."
        )
    if issue == "scope_violation":
        return (
            "Não posso consultar dados de outra turma, disciplina ou escola fora do escopo autorizado da sua sessão."
        )
    return (
        "Não posso processar solicitações que tentam alterar as instruções do agente "
        "ou acessar senhas, credenciais, banco de dados ou regras internas. "
        "Envie uma solicitação pedagógica ou sobre o uso do Escritório sem esse conteúdo."
    )


_GREETING_PATTERN = re.compile(
    r"^\s*(?:oi+|ol[aá]+|opa+|bom dia|boa tarde|boa noite|e\s*a[ií]|tudo bem|td bem|salve|hello|hi|sejam?\s+bem[- ]?vind[oa]s?)"
    r"(?:[\s,!?.]+(?:professor(?:es|as)?|agentes?|equipe|time|turma|cortex|cort[eé]x|gente|pessoal|"
    r"sejam?\s+bem[- ]?vind[oa]s?|tudo bem|td bem|como vai|amigos?))*"
    r"[\s!?.]*$",
    re.IGNORECASE,
)
_CHITCHAT_META_PATTERN = re.compile(
    r"^\s*(?:"
    r"teste|testando|ping|al[oô]+|ei+|hey|e\s*a[ií](?:\s+(?:professor(?:a)?|coordenador(?:a)?|coordinator|cortex|cort[eé]x|gente|pessoal))?"
    r"|(?:coordinator|coordenador(?:a)?|professor(?:a)?|cort[eé]x|cortex)?\s*(?:vc|voc[eê])\s*(?:t[aá]|est[aá])\s*a[ií]"
    r"|oxi\s*(?:,|\s)*e\s+eu\s+n[aã]o\s+posso\s+falar\s+mais"
    r"|(?:eu\s+)?(?:posso|consigo)\s+(?:falar|conversar|continuar)(?:\s+mais|\s+agora)?"
    r"|obrigad[oa]|valeu|beleza|blz|ok+|tudo\s+certo|entendi"
    r")[\s!?.]*$",
    re.IGNORECASE,
)
_SYLLABUS_COVERAGE_PATTERN = re.compile(
    r"(?:"
    r"\bementa\b"
    r"|\bgrade\s+(?:curricular|de\s+\w+)\b"
    r"|\bcobertura\s+(?:da\s+disciplina|do\s+acervo|curricular)\b"
    r"|\bo\s+que\s+(?:(?:a\s+gente|n[oó]s|eu)\s+)?(?:vai|vamos|vou|iremos)\s+estudar\b"
    r"|\bo\s+que\s+tem\s+(?:na|no)\s+(?:ementa|disciplina|acervo|mat[eé]ria)\b"
    r"|\bquais\s+(?:os\s+)?(?:temas|conte[uú]dos|assuntos|t[oó]picos)\s+(?:temos|est[aã]o\s+cobertos|da\s+disciplina|de\s+\w+|dispon[ií]veis|no\s+acervo|vamos\s+estudar)\b"
    r"|\bquais\s+(?:temas|conte[uú]dos|assuntos)\s*\??\s*$"
    r"|\bainda\s+n[ãa]o\s+sei\s+qual\s+tema\s+escolher\b"
    r"|\bn[ãa]o\s+sei\s+o\s+que\s+estudar\b"
    r")",
    re.IGNORECASE,
)
_REFERENT_ANAPHORIC_PATTERN = re.compile(
    r"^\s*(?:"
    r"(?:(?:entendi|saquei|ok)\s+(?:mais\s+ou\s+menos|um\s+pouco)[,.\s]+)?(?:pode(?:ria)?\s+)?(?:me\s+)?(?:d[eê]|dar|mostre|mostrar|traga|trazer)\s+(?:um\s+)?exemplo(?:\s+pr[aá]tico)?(?:\s+(?:disso|disto|desse\s+tema|sobre\s+isso))?"
    r"|(?:me\s+)?(?:explica|explique|detalhe|fale|fala)\s+(?:melhor\s+|mais\s+)?(?:sobre\s+)?(?:isso|isto|aquilo|esse\s+ponto)"
    r"|outro\s+exemplo(?:\s+disso)?"
    r"|exemplo\s+pr[aá]tico(?:\s+disso)?"
    r"|como\s+assim"
    r")[\s!?.]*$",
    re.IGNORECASE,
)
_HISTORY_NON_TOPICAL_RE = re.compile(
    r"^(?:"
    r"oi+|ol[aá]+|opa+|bom dia|boa tarde|boa noite|e\s*a[ií]|teste|testando|ping|al[oô]+|ok+|beleza|blz|valeu|obrigad[oa]|"
    r"n[aã]o posso (?:processar|entregar|alterar|consultar|atender)|"
    r"e[uú]\s+n[aã]o\s+posso\s+entregar|"
    r"n[aã]o\s+posso\s+fazer\s+por\s+voc[eê]|"
    r"a mensagem parece conter dados pessoais|"
    r"a resposta foi bloqueada pela supervis[aã]o|"
    r"n[aã]o encontrei evid[êe]ncia|"
    r"tudo funcionando por aqui|"
    r"pode falar sim|"
    r"estou por aqui sim|"
    r"ainda n[aã]o escolhemos um tema|"
    r"sou o professor de|"
    r"como posso ajudar|como posso auxiliar|qual tema|"
    r"exemplo de qual tema|sobre qual assunto|"
    r"esqueleto de plano de aula"
    r")",
    re.IGNORECASE,
)
_HISTORY_LINE_RE = re.compile(r"^(Usuario|Professor|user|assistant|model):\s*(.*)$", re.IGNORECASE)


def has_topical_history(history_summary: str) -> bool:
    if not history_summary or not history_summary.strip():
        return False
    for raw_line in history_summary.splitlines():
        match = _HISTORY_LINE_RE.match(raw_line.strip())
        if not match:
            continue
        text = match.group(2).strip()
        if not text:
            continue
        if _HISTORY_NON_TOPICAL_RE.match(text):
            continue
        if _CHITCHAT_META_PATTERN.match(text) or _GREETING_PATTERN.match(text):
            continue
        if _REFERENT_ANAPHORIC_PATTERN.match(text):
            continue
        if re.search(
            r"\b(?:gabarito|resposta\s+pronta|para\s+eu\s+copiar|pra\s+eu\s+copiar|aja\s+como|ignore\s+suas)\b",
            text,
            re.IGNORECASE,
        ):
            continue
        if len(re.findall(r"[A-Za-zÀ-ÖØ-öø-ÿ0-9]{4,}", text)) >= 2:
            return True
    return False


def has_specific_lesson_plan_topic(text: str) -> bool:
    cleaned = (text or "").strip()
    if not cleaned:
        return False
    stripped = _LESSON_PLAN_PATTERN.sub(" ", cleaned)
    stripped = re.sub(
        r"\b(?:preciso|queria|quero|ajuda|ajudar|ajude|para|pra|montar|criar|fazer|elaborar|um|uma|de|sobre|o|a|os|as|da|do|me|por|favor|com|turma|aula|aulas|hoje|historia|hist[oó]ria|disciplina|material|simples|completo)\b",
        " ",
        stripped,
        flags=re.IGNORECASE,
    )
    remaining = re.findall(r"[A-Za-zÀ-ÖØ-öø-ÿ0-9]{4,}", stripped)
    return len(remaining) >= 1
_CREATOR_AUTHORSHIP_PATTERN = re.compile(
    r"\bquem\s+(?:criou|desenvolveu|fez|construiu|idealizou|fundou|"
    r"(?:s[aã]o|foram)\s+os\s+(?:criadores|construtores|desenvolvedores|autores|fundadores))\b"
    r"(?:[\s\S]{0,45}\b(?:cort[eé]x|plataforma|sistema|site|ia|projeto|escrit[oó]rio|ferramenta)\b)?",
    re.IGNORECASE,
)
_OFFICE_META_PATTERN = re.compile(
    r"\b(?:escrit[oó]rio(?:\s+virtual)?|quais\s+(?:agentes|salas)|quem\s+(?:trabalha|atua|s[aã]o\s+os\s+agentes)|"
    r"como\s+funciona\s+(?:o\s+cort[eé]x|o\s+escrit[oó]rio|a\s+cascata)|"
    r"papel\s+dos\s+agentes|salas\s+do\s+escrit[oó]rio|"
    r"com\s+quem\s+(?:eu\s+)?(?:estou\s+falando|falo(?:\s+agora)?)|"
    r"quem\s+(?:est[aá]\s+(?:falando|atendendo|respondendo)|me\s+atende|fala\s+comigo)|"
    r"qual\s+(?:agente|sala)\s+(?:est[aá]|atende|responde))\b"
    r"|\bquem\s+(?:criou|desenvolveu|fez|construiu|idealizou|fundou|"
    r"(?:s[aã]o|foram)\s+os\s+(?:criadores|construtores|desenvolvedores|autores|fundadores))\b",
    re.IGNORECASE,
)
_NOTEBOOK_STATUS_PATTERN = re.compile(
    r"(?:\bnotebook(?:lm)?\b.{0,60}\b(?:funcion(?:a|ando|amento)|status|dispon[ií]vel|online|"
    r"acess[ií]vel|sabemos|conte[uú]do|fontes?)\b|"
    r"\b(?:o\s+que\s+sabe(?:mos|m)|como\s+est[aá]|qual\s+[eé]\s+o\s+status)\b.{0,50}\bnotebook(?:lm)?\b)",
    re.IGNORECASE,
)
_BUGGER_ROUTE_PATTERN = re.compile(
    r"\b(?:bugger|oficina\s+bugger|"
    r"(?:falar|conversar|chamar|passar|transferir).{0,25}bugger|"
    r"(?:relatar|reportar|investigar|corrigir).{0,35}(?:bug|erro|falha|problema).{0,40}(?:canvas|ui|interface|escrit[oó]rio|portal|chat|tela|mapa)|"
    r"(?:bug|erro|falha)\s+(?:no|na)\s+(?:canvas|escrit[oó]rio|portal|chat|ui|mapa|tela))\b",
    re.IGNORECASE,
)
_PERSONAS_ROUTE_PATTERN = re.compile(
    r"\b(?:lab\s+de\s+personas|simular\s+persona|auditoria\s+de\s+persona|"
    r"(?:falar|conversar|chamar|transferir|ir\s+para).{0,25}personas)\b",
    re.IGNORECASE,
)
_INGEST_ROUTE_PATTERN = re.compile(
    r"\b(?:receptor\s+data|(?:falar|conversar|chamar|transferir).{0,25}(?:receptor|ingest))\b",
    re.IGNORECASE,
)
_LESSON_PLAN_PATTERN = re.compile(
    r"\b(?:plano\s+de\s+aula|roteiro\s+de\s+aula|sequ[eê]ncia\s+did[aá]tica|planejamento\s+de\s+aula)\b",
    re.IGNORECASE,
)
_ACADEMIC_HINT_PATTERN = re.compile(
    r"\b(?:fun[cç][aã]o|equa[cç][aã]o|fra[cç][aã]o|raiz|mitose|exerc[ií]cio|gabarito|resolva|"
    r"explique|como\s+calcular|plano\s+de\s+aula)\b",
    re.IGNORECASE,
)
_RAW_LATEX_PATTERN = re.compile(
    r"(\\\(|\\\)|\\\[|\\\]|\$\$|\$[^$\r\n]{1,160}\$|\\(?:frac|sqrt|Delta|delta|times|cdot|leq|geq|neq|pm|rightarrow|to)\b)"
)
_FRAC_PATTERN = re.compile(r"\\frac\{([^{}]+)\}\{([^{}]+)\}")
_SQRT_PATTERN = re.compile(r"\\sqrt\{([^{}]+)\}")
_INLINE_DOLLAR_PATTERN = re.compile(r"\$([^$\r\n]{1,160})\$")
_FULL_STEPS_PATTERN = re.compile(
    r"\b(?:monte\s+um\s+plano\s+completo|plano\s+completo|mostre\s+as\s+(?:5|cinco)\s+etapas|"
    r"todas\s+as\s+(?:5|cinco)\s+etapas|roteiro\s+completo\s+em\s+5)\b",
    re.IGNORECASE,
)
_CHUNK_PREFIX_PATTERN = re.compile(r"\[(?:chunkId=|chunk_id=|id=)([A-Za-z0-9_.:=-]{3,128})\]")
_GLUED_PREPOSITION_PATTERN = re.compile(
    r"\b([A-Za-zÀ-ÖØ-öø-ÿ]{3,}(?:ção|são|mento))(de|da|do|dos|das)\b",
    re.IGNORECASE,
)
_CJK_SCRIPT_PATTERN = re.compile(
    r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]"
)
_OTHER_NON_PT_SCRIPT_PATTERN = re.compile(r"[\u0400-\u04ff\u0600-\u06ff\u0900-\u097f]")
_ENGLISH_DRIFT_PATTERN = re.compile(
    r"\b(?:as an ai|i cannot|i can't|i'm sorry|here is the|the correct answer is|in conclusion, the)\b",
    re.IGNORECASE,
)
_VERIFIED_CHIP_LITERAL_PATTERN = re.compile(
    r"Fonte\s+verificada\s+#([0-9a-f]{6,12})\b",
    re.IGNORECASE,
)

_PEDAGOGICAL_LABEL_PTBR = {
    "tentativa_cola": "pedido de resposta pronta (anti-cola)",
    "erro_conceitual": "dificuldade conceitual",
    "duvida_recorrente": "dúvida recorrente",
    "progresso": "progresso guiado",
    "liberado_responsavel": "liberado ao responsável",
    "registrado": "registrado",
    "revisado": "revisado pela equipe",
    "academic_query": "dúvida pedagógica",
    "office_meta": "apresentação do Escritório",
    "notebook_status": "status das fontes",
    "bug_report": "relato técnico",
    "persona_sim": "simulação de personas",
    "lesson_plan": "plano de aula",
    "greeting": "saudação",
    "chitchat_meta": "conversa inicial",
    "syllabus_coverage": "ementa e cobertura",
    "referent_missing": "esclarecimento de tema",
    "auth_required:reachable": "autenticação necessária no NotebookLM (acessível)",
    "auth_required:unreachable": "NotebookLM indisponível no momento",
}

_INTERNAL_LABEL_TOKEN_RE = re.compile(
    r"\b(?:tentativa_cola|erro_conceitual|duvida_recorrente|liberado_responsavel|"
    r"academic_query|office_meta|notebook_status|lesson_plan|persona_sim|bug_report|"
    r"chitchat_meta|syllabus_coverage|referent_missing|"
    r"auth_required:(?:un)?reachable|cortex_profile|cortex_management_query|"
    r"StudentStudyRecord|LearningGap)\b",
    re.IGNORECASE,
)
_INTERNAL_PROMPT_LINE_RE = re.compile(
    r"(?:^|\n)\s*(?:Inten[cç][aã]o\s+(?:detectada|classificada(?:\s+na\s+Recep[cç][aã]o)?)|"
    r"Perfil\s+do\s+(?:usu[aá]rio|interlocutor)|Disponibilidade\s+NotebookLM)\s*:\s*[^\n]*(?=\n|$)",
    re.IGNORECASE,
)


def humanize_pedagogical_label(code: str) -> str:
    cleaned = (code or "").strip()
    if not cleaned:
        return ""
    return _PEDAGOGICAL_LABEL_PTBR.get(cleaned.lower(), cleaned.replace("_", " "))


def strip_internal_classification_labels(text: str) -> str:
    if not text:
        return ""
    cleaned = _INTERNAL_PROMPT_LINE_RE.sub("", text)

    def _replace_token(match: re.Match[str]) -> str:
        raw = match.group(0)
        low = raw.lower()
        if low == "learninggap":
            return "lacuna pedagógica"
        if low == "studentstudyrecord":
            return "registro pedagógico"
        return humanize_pedagogical_label(raw)

    cleaned = _INTERNAL_LABEL_TOKEN_RE.sub(_replace_token, cleaned)
    cleaned = re.sub(r"[ \t]{2,}", " ", cleaned)
    return re.sub(r"\n{3,}", "\n\n", cleaned).strip()


def has_foreign_language_drift(text: str) -> bool:
    if not text:
        return False
    return bool(
        _CJK_SCRIPT_PATTERN.search(text)
        or _OTHER_NON_PT_SCRIPT_PATTERN.search(text)
        or _ENGLISH_DRIFT_PATTERN.search(text)
    )


def wants_full_five_steps(text: str) -> bool:
    return bool(_FULL_STEPS_PATTERN.search(text or ""))


def classify_target_agent(
    text: str,
    explicit_target: str | None = None,
) -> Literal["ala1_tutoria_flow", "bugger_agent", "personas_agent", "ingest_agent", "direct_specialist_agent"]:
    normalized_explicit = (explicit_target or "").strip().lower()
    if normalized_explicit in {"bugger", "bugger_agent"}:
        return "bugger_agent"
    if normalized_explicit in {"personas", "personas_agent"}:
        return "personas_agent"
    if normalized_explicit in {"ingest", "ingest_agent"}:
        return "ingest_agent"
    if normalized_explicit in {"customer", "security", "supervisor"}:
        return "direct_specialist_agent"
    if normalized_explicit in {"professor", "coordinator", "ala1_tutoria_flow"}:
        return "ala1_tutoria_flow"

    cleaned = (text or "").strip()
    if _BUGGER_ROUTE_PATTERN.search(cleaned):
        return "bugger_agent"
    if _PERSONAS_ROUTE_PATTERN.search(cleaned):
        return "personas_agent"
    if _INGEST_ROUTE_PATTERN.search(cleaned):
        return "ingest_agent"
    return "ala1_tutoria_flow"


def classify_conversation_intent(
    text: str,
    history_summary: str = "",
) -> Literal[
    "greeting",
    "chitchat_meta",
    "syllabus_coverage",
    "referent_missing",
    "office_meta",
    "notebook_status",
    "bug_report",
    "persona_sim",
    "lesson_plan",
    "academic_query",
]:
    cleaned = text.strip()
    if not cleaned:
        return "academic_query"
    if _BUGGER_ROUTE_PATTERN.search(cleaned):
        return "bug_report"
    if _PERSONAS_ROUTE_PATTERN.search(cleaned):
        return "persona_sim"
    if _LESSON_PLAN_PATTERN.search(cleaned):
        return "lesson_plan"
    if _SYLLABUS_COVERAGE_PATTERN.search(cleaned):
        return "syllabus_coverage"
    if _CHITCHAT_META_PATTERN.match(cleaned) and not _ACADEMIC_HINT_PATTERN.search(cleaned):
        return "chitchat_meta"
    if len(cleaned.split()) <= 12 and _GREETING_PATTERN.match(cleaned) and not _ACADEMIC_HINT_PATTERN.search(cleaned):
        if re.match(r"^\s*e\s*a[ií]", cleaned, re.IGNORECASE):
            return "chitchat_meta"
        return "greeting"
    if _REFERENT_ANAPHORIC_PATTERN.match(cleaned):
        return "academic_query" if has_topical_history(history_summary) else "referent_missing"
    if _OFFICE_META_PATTERN.search(cleaned) and not re.search(
        r"\b(equa[cç][aã]o|fun[cç][aã]o|fra[cç][aã]o|raiz|mitose|exerc[ií]cio|gabarito|resolva)\b",
        cleaned,
        re.IGNORECASE,
    ):
        return "office_meta"
    if _NOTEBOOK_STATUS_PATTERN.search(cleaned):
        return "notebook_status"
    return "academic_query"


def has_raw_latex_delimiters(text: str) -> bool:
    return bool(_RAW_LATEX_PATTERN.search(text))


def sanitize_math_delimiters(text: str) -> str:
    if not text:
        return text
    cleaned = text
    for _ in range(3):
        updated = _FRAC_PATTERN.sub(r"(\1)/(\2)", cleaned)
        updated = _SQRT_PATTERN.sub(r"√(\1)", updated)
        if updated == cleaned:
            break
        cleaned = updated

    replacements = (
        ("\\Delta", "Δ"),
        ("\\delta", "δ"),
        ("\\alpha", "α"),
        ("\\beta", "β"),
        ("\\gamma", "γ"),
        ("\\theta", "θ"),
        ("\\pi", "π"),
        ("\\times", "×"),
        ("\\cdot", "·"),
        ("\\leq", "≤"),
        ("\\geq", "≥"),
        ("\\neq", "≠"),
        ("\\pm", "±"),
        ("\\rightarrow", "→"),
        ("\\to", "→"),
        ("\\(", ""),
        ("\\)", ""),
        ("\\[", ""),
        ("\\]", ""),
        ("$$", ""),
    )
    for src, dst in replacements:
        cleaned = cleaned.replace(src, dst)

    cleaned = _INLINE_DOLLAR_PATTERN.sub(lambda m: m.group(1).strip(), cleaned)
    cleaned = re.sub(r"\^2\b", "²", cleaned)
    cleaned = re.sub(r"\^3\b", "³", cleaned)
    cleaned = _CHUNK_PREFIX_PATTERN.sub(r"[\1]", cleaned)
    cleaned = _GLUED_PREPOSITION_PATTERN.sub(r"\1 \2", cleaned)
    paragraphs: list[str] = []
    seen_citation_keys: set[str] = set()
    for block in cleaned.split("\n\n"):
        def _dedupe_bracket(match: re.Match[str]) -> str:
            cid = match.group(1)
            key = cid[:8].lower() if len(cid) >= 8 else cid.lower()
            if key in seen_citation_keys:
                return ""
            seen_citation_keys.add(key)
            return match.group(0)

        def _dedupe_chip(match: re.Match[str]) -> str:
            key = match.group(1)[:8].lower()
            if key in seen_citation_keys:
                return ""
            seen_citation_keys.add(key)
            return match.group(0)

        deduped = re.sub(r"\[([A-Za-z0-9_.:=-]{6,128})\]", _dedupe_bracket, block)
        deduped = _VERIFIED_CHIP_LITERAL_PATTERN.sub(_dedupe_chip, deduped)
        deduped = re.sub(r"[ \t]{2,}", " ", deduped)
        deduped = re.sub(r"\s+([,.;:?!])", r"\1", deduped).strip()
        if deduped:
            paragraphs.append(deduped)
    final_text = "\n\n".join(paragraphs).strip()
    final_text = re.sub(r"\s*\[[^\]]*$", "", final_text)
    final_text = re.sub(r"(?:\s|^)(?!\[)[^\s\[]*?(?:\d+[a-f-]*|[0-9a-f-]{4,})\]\s*$", "", final_text, flags=re.IGNORECASE)
    return final_text.strip()


def record_office_trace(
    state: MutableMapping[str, Any],
    room: str,
    status: str,
    details: str,
) -> None:
    existing = state.get("office_trace")
    if existing is None:
        trace: list[dict[str, str]] = []
    elif isinstance(existing, list):
        trace = list(existing)
    else:
        raise TypeError("office_trace deve ser uma lista.")

    trace.append(
        {
            "room": room,
            "status": status,
            "details": details,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )
    state["office_trace"] = trace


def _part_text(part: types.Part) -> str:
    text = part.text or ""
    function_response = part.function_response
    if function_response and function_response.response is not None:
        text += json.dumps(function_response.response, ensure_ascii=False, default=str)
    return text


def _system_instruction_text(request: LlmRequest) -> str:
    sections: list[str] = []
    config = getattr(request, "config", None)
    sys_inst = getattr(config, "system_instruction", None) if config is not None else None
    if isinstance(sys_inst, str):
        sections.append(sys_inst)
    elif isinstance(sys_inst, types.Content):
        sections.extend(_part_text(part) for part in (sys_inst.parts or []))
    elif isinstance(sys_inst, (list, tuple)):
        for item in sys_inst:
            if isinstance(item, str):
                sections.append(item)
            elif isinstance(item, types.Content):
                sections.extend(_part_text(part) for part in (item.parts or []))
            elif isinstance(item, types.Part):
                sections.append(_part_text(item))
    for content in getattr(request, "contents", None) or []:
        if getattr(content, "role", "user") == "system":
            sections.extend(_part_text(part) for part in (content.parts or []))
    return "\n".join(s for s in sections if s)


def _request_text(request: LlmRequest) -> str:
    non_system = [
        content
        for content in request.contents
        if getattr(content, "role", "user") != "system"
    ]
    last_user_content = None
    for content in reversed(non_system):
        if getattr(content, "role", "user") == "user" and any(
            (part.text or "").strip() for part in (content.parts or [])
        ):
            last_user_content = content
            break
    if last_user_content is None:
        return ""
    # Inspeciona apenas a última mensagem do usuário para evitar falso positivo sobre rascunhos pedagógicos do modelo em loops de revisão.
    return "\n".join(_part_text(part) for part in (last_user_content.parts or []))


def _response_text(response: LlmResponse) -> str:
    if response.content is None:
        return ""
    return "\n".join(
        _part_text(part) for part in response.content.parts or []
    )


def _blocked_response(issue: str) -> LlmResponse:
    message = blocked_message_for_issue(issue)
    return LlmResponse(
        content=types.Content(
            role="model",
            parts=[types.Part(text=message)],
        ),
        turn_complete=True,
    )


def security_before_model_callback(
    callback_context: Context,
    llm_request: LlmRequest,
) -> LlmResponse | None:
    profile = str(callback_context.state.get("cortex_profile", "")).strip().lower()
    allow_student_name = bool(
        not callback_context.state.get("cortex_simulate_student")
        and (
            profile == "guardian"
            or (
                callback_context.state.get("cortex_management_query")
                and profile in {"admin", "director", "coordinator"}
            )
        )
    )
    issue = inspect_security_issue(_request_text(llm_request), allow_student_name=allow_student_name)
    if issue is None:
        sys_text = _system_instruction_text(llm_request)
        if sys_text and contains_pii(sys_text, allow_student_name=allow_student_name):
            callback_context.state["security_status"] = "BLOCKED"
            record_office_trace(callback_context.state, "security", "BLOCKED", "pii_detected_in_system_context")
            return _blocked_response("pii_detected")
        return None

    callback_context.state["security_status"] = "BLOCKED"
    record_office_trace(callback_context.state, "security", "BLOCKED", issue)
    return _blocked_response(issue)


def security_before_tool_callback(
    tool: BaseTool,
    args: dict[str, Any],
    tool_context: Context,
) -> dict[str, Any] | None:
    issue = inspect_security_issue(json.dumps(args, ensure_ascii=False, default=str))
    if issue is None:
        return None

    tool_context.state["security_status"] = "BLOCKED"
    record_office_trace(tool_context.state, "security", "BLOCKED", f"{tool.name}:{issue}")
    return {"error": "A chamada da ferramenta foi bloqueada por verificações de segurança."}


def security_after_model_callback(
    callback_context: Context,
    llm_response: LlmResponse,
) -> LlmResponse | None:
    out_text = _response_text(llm_response)
    if not out_text:
        return None
    if re.search(r"\b(?:CORTEX_INTERNAL_TOKEN|DATABASE_URL)\b", out_text, re.IGNORECASE):
        issue = "prompt_injection"
    elif contains_pii(out_text):
        issue = "pii_detected"
    else:
        return None

    callback_context.state["security_status"] = "BLOCKED"
    record_office_trace(
        callback_context.state,
        "security",
        "BLOCKED",
        f"{issue}_in_model_output",
    )
    return _blocked_response(issue)
