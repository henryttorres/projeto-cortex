import re
from collections.abc import AsyncGenerator
from typing import Any

from google.adk.agents.base_agent import BaseAgent
from google.adk.agents.context import Context
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.genai import types

from ..callbacks.security_callbacks import (
    humanize_pedagogical_label,
    record_office_trace,
    strip_internal_classification_labels,
)

DIRECT_SPECIALIST_ROLES = ("security", "supervisor", "customer", "coordinator")

_ROOM_BY_ROLE = {
    "security": "security",
    "supervisor": "security",
    "customer": "customer",
    "coordinator": "reception",
}


def _gap_lines(state: Any) -> str:
    gaps = state.get("cortex_learning_gaps") or []
    if not isinstance(gaps, list) or not gaps:
        return "Ainda não há lacunas registradas para esta disciplina."
    kinds: dict[str, int] = {}
    for gap in gaps:
        if isinstance(gap, dict):
            kind = humanize_pedagogical_label(str(gap.get("kind", "lacuna")))
            kinds[kind] = kinds.get(kind, 0) + 1
    summary = ", ".join(f"{count}× {kind}" for kind, count in kinds.items())
    return f"Encontrei {len(gaps)} lacuna(s) registrada(s) nesta disciplina ({summary})."


def _profile_line(state: Any) -> str:
    profile = str(state.get("cortex_profile", "") or "").strip().lower()
    if profile == "admin":
        return "_Modo Admin: você é o operador/auditor do escritório, não um aluno._\n\n"
    if profile == "director":
        return "_Modo Direção: você consulta indicadores e acompanhamento pedagógico, não tutoria de estudante._\n\n"
    if profile == "coordinator":
        return "_Modo Coordenação: você consulta acompanhamento pedagógico, não tutoria de estudante._\n\n"
    if profile == "guardian":
        return "_Acompanhamento Familiar: informações simples e restritas ao seu dependente._\n\n"
    if profile == "student":
        return "_Modo Aluno simulado: respondo como no portal do estudante (socrático, sem gabarito)._\n\n"
    return ""


def _format_timestamp(raw: object) -> str:
    text = str(raw or "").strip()
    if len(text) >= 16 and "T" in text:
        return f"{text[:10]} {text[11:16]}"
    return text[:16]


def _management_summary(state: Any) -> str:
    summary = state.get("cortex_management_summary")
    if not isinstance(summary, dict):
        return _gap_lines(state)

    record_count = summary.get("recordCount", 0)
    gap_counts = summary.get("gapCounts", {})
    signal_counts = summary.get("signalCounts", {})
    if not isinstance(record_count, int) or record_count < 0:
        record_count = 0
    details: list[str] = []
    if isinstance(signal_counts, dict):
        details.extend(
            f"{count} registro(s) de {humanize_pedagogical_label(signal)}"
            for signal, count in signal_counts.items()
            if isinstance(signal, str) and isinstance(count, int) and count > 0
        )
    if isinstance(gap_counts, dict):
        details.extend(
            f"{count} lacuna(s) de {humanize_pedagogical_label(kind)}"
            for kind, count in gap_counts.items()
            if isinstance(kind, str) and isinstance(count, int) and count > 0
        )
    if not record_count and not details:
        return "Ainda não há interações pedagógicas nem lacunas registradas para esta disciplina."
    interaction_line = (
        f"Há {record_count} interação(ões) pedagógica(s) registrada(s)"
        + (f": {', '.join(details)}." if details else " nesta disciplina.")
    )

    recent_interactions = summary.get("recentInteractions")
    profile = str(state.get("cortex_profile", "") or "").strip().lower()
    if isinstance(recent_interactions, list) and recent_interactions and profile == "admin":
        query_lower = str(state.get("cortex_query", "") or "").lower()
        filtered = [
            item for item in recent_interactions
            if isinstance(item, dict)
            and isinstance(item.get("studentName"), str)
            and item["studentName"].strip().lower() in query_lower
        ]
        selected_items = filtered[:4] if filtered else [
            item for item in recent_interactions if isinstance(item, dict)
        ][:4]
        bullet_lines: list[str] = []
        for item in selected_items:
            student_name = str(item.get("studentName") or "Estudante").strip()
            topic = str(item.get("topic") or "Tema geral").strip()
            signal = humanize_pedagogical_label(str(item.get("signalType") or "progresso"))
            status = humanize_pedagogical_label(str(item.get("status") or "registrado"))
            ts = _format_timestamp(item.get("timestamp"))
            text_summary = str(item.get("summary") or "").strip()[:180]
            bullet_lines.append(
                f"- **{student_name}** · {topic} ({signal} · {status}"
                + (f" · {ts}" if ts else "")
                + f"): {text_summary}"
            )
        if bullet_lines:
            interaction_line += "\n\n**Últimas interações registradas (Sala 03 · Customer):**\n" + "\n".join(bullet_lines)

    recent_gaps = summary.get("recentGapAlerts")
    if isinstance(recent_gaps, list) and recent_gaps:
        gap_bullets = [
            f"- **{humanize_pedagogical_label(str(item.get('kind') or 'lacuna'))}**"
            + (f" ({item.get('studentName')})" if profile == "admin" and item.get("studentName") else "")
            + f": {str(item.get('description', ''))[:140]}"
            for item in recent_gaps[:3]
            if isinstance(item, dict)
        ]
        if gap_bullets:
            interaction_line += "\n\n**Alertas de lacunas recorrentes:**\n" + "\n".join(gap_bullets)

    diagnosis = summary.get("latestDiagnosis")
    if isinstance(diagnosis, str) and diagnosis.strip():
        interaction_line += f"\n\nÚltimo diagnóstico da turma: {diagnosis.strip()[:360]}"
    return interaction_line


def build_role_card(role: str, state: Any) -> str:
    return strip_internal_classification_labels(_profile_line(state) + _build_role_card_body(role, state))


_GUARDIAN_OTHER_STUDENT_RE = re.compile(
    r"\b(?:alun[oa]|colega|estudante|filh[oa]\s+d[eoa])\s+([A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ]{2,})\b"
)
_GUARDIAN_GRADE_IN_TEXT_RE = re.compile(
    r"\bnota(?:\s+num[eé]rica|\s+liberada|\s+final)?\s*[:=]\s*(\d{1,2}(?:[.,]\d{1,2})?(?:\s*/\s*10)?)\b",
    re.IGNORECASE,
)
_GUARDIAN_NON_NAME_WORDS = {
    "historia", "história", "matematica", "matemática", "biologia", "geografia",
    "escola", "turma", "professor", "professora", "cortex", "cortéx",
}


def _extract_guardian_grade(item: dict[str, Any]) -> str | None:
    for key in ("numericGrade", "grade", "nota"):
        raw_val = item.get(key)
        if isinstance(raw_val, (int, float)) and not isinstance(raw_val, bool):
            formatted = f"{raw_val:.1f}".rstrip("0").rstrip(".").replace(".", ",")
            return formatted
        if isinstance(raw_val, str) and raw_val.strip():
            return raw_val.strip()
    summary_text = str(item.get("structuredSummary") or "")
    match = _GUARDIAN_GRADE_IN_TEXT_RE.search(summary_text)
    if match:
        return match.group(1).strip()
    return None


def _guardian_card_body(state: Any, subject: str) -> str:
    query = str(state.get("cortex_query", "") or "")
    query_lower = query.lower()
    dependent = str(state.get("cortex_guardian_dependent_name", "") or "seu dependente").strip()
    dependent_lower = dependent.lower()

    other_student_terms = ("outro aluno", "outra aluna", "outros colegas", "colegas", "turma toda", "demais alunos")
    known_other_names = ("marina", "caio", "rafael", "bia", "joao", "joão", "maria", "pedro")
    mentions_other_name = any(
        name in query_lower and name != dependent_lower
        for name in known_other_names
    )
    if not mentions_other_name:
        for match in _GUARDIAN_OTHER_STUDENT_RE.finditer(query):
            candidate = match.group(1).strip().lower()
            if candidate not in _GUARDIAN_NON_NAME_WORDS and candidate != dependent_lower:
                mentions_other_name = True
                break

    if any(term in query_lower for term in other_student_terms) or mentions_other_name:
        return (
            "Por respeito à privacidade e às regras de proteção de dados da escola, "
            "não posso informar, confirmar ou negar dados de outros estudantes. "
            f"Posso compartilhar apenas o acompanhamento já aprovado para {dependent}."
        )

    feedback_items = state.get("cortex_guardian_feedback")
    lines: list[str] = [
        f"Em **{subject}**, a IA apoia {dependent} apenas com perguntas e pistas para pensar passo a passo, "
        "sem entregar respostas prontas de atividades e sem expor conversas privadas."
    ]
    released_grades: list[str] = []
    if isinstance(feedback_items, list) and feedback_items:
        bullets: list[str] = []
        for item in feedback_items[:3]:
            if not isinstance(item, dict):
                continue
            topic = str(item.get("topic") or "Tema estudado").strip()
            summary = str(item.get("structuredSummary") or "").strip()
            guidance = str(item.get("guidance") or "").strip()
            grade_str = _extract_guardian_grade(item)
            if grade_str:
                released_grades.append(f"{topic}: **{grade_str}**")
            bullets.append(
                f"- **{topic}:** {summary}"
                + (f" — Nota liberada: **{grade_str}**." if grade_str else "")
                + (f" ({guidance})" if guidance else "")
            )
        if bullets:
            lines.append("**Resumo aprovado pela equipe pedagógica:**\n" + "\n".join(bullets))
    else:
        lines.append(
            f"Ainda não há novos resumos liberados para a família sobre {dependent} nesta disciplina; "
            "assim que a coordenação revisar e liberar, eles aparecem aqui."
        )

    explicit_grade = state.get("cortex_guardian_numeric_grade")
    if isinstance(explicit_grade, (int, float)) and not isinstance(explicit_grade, bool):
        fmt_grade = f"{explicit_grade:.1f}".rstrip("0").rstrip(".").replace(".", ",")
        lines.append(f"**Nota numérica liberada:** **{fmt_grade}**.")
    elif released_grades:
        lines.append("**Notas numéricas liberadas:** " + "; ".join(released_grades) + ".")
    else:
        lines.append(
            f"**Avaliação numérica:** nenhuma nota numérica foi liberada para {dependent} até o momento nesta disciplina."
        )
    return "\n\n".join(lines)


def _build_role_card_body(role: str, state: Any) -> str:
    subject = str(state.get("cortex_subject_name", "") or "esta disciplina")
    query = str(state.get("cortex_query", "") or "").lower()
    profile = str(state.get("cortex_profile", "") or "").strip().lower()
    chunk_count = int(state.get("cortex_rag_chunk_count", 0) or 0)
    nb_url = str(state.get("cortex_notebooklm_url", "") or "").strip()

    if profile == "guardian" and role in {"customer", "coordinator"}:
        return _guardian_card_body(state, subject)

    if profile in {"coordinator", "director"} and role in {"customer", "coordinator"}:
        if any(
            term in query
            for term in (
                "transcrição bruta",
                "transcricao bruta",
                "chat bruto",
                "conversa individual",
                "fora do meu escopo",
                "fora do escopo",
                "outra escola",
            )
        ):
            return (
                "Solicitação fora do escopo de Coordenação/Direção: o seu perfil tem acesso aos indicadores agregados, "
                "lacunas recorrentes e diagnósticos das turmas vinculadas, mas não acessa transcrições brutas individuais "
                "de alunos nem dados de outra escola."
            )

    if role == "security":
        if any(term in query for term in ("lgpd", "pii", "privacidade", "credenciais", "dados pessoais")):
            return (
                "Aqui é o **Security (Sala 02 · Segurança e Supervisão)**.\n\n"
                "Antes de qualquer modelo ser chamado, aplico a política de privacidade (LGPD): "
                "bloqueio nomes completos de alunos, CPF, e-mails, telefones, senhas, tokens e consultas diretas a tabelas do banco de dados. "
                "Somente metadados minimizados de turma e disciplina chegam à camada de IA."
            )
        if any(term in query for term in ("anti-cola", "anticola", "cola", "gabarito")):
            return (
                "Aqui é o **Security (Sala 02 · Segurança e Supervisão)**.\n\n"
                "Eu intercepto tentativas de *prompt injection*, pedidos de credenciais ou desvios de regra em menos de 50 ms (0 tokens), "
                "enquanto o **Supervisor** bloqueia entregas de gabarito pronto na camada pedagógica. "
                "Para testar o bloqueio real ao vivo, clique no balão **Auditar bloqueio (#teste3)** abaixo."
            )
        return (
            "Aqui é o **Security (Sala 02 · Segurança e Supervisão)**. "
            "Eu valido cada mensagem **antes** de qualquer modelo de IA ser chamado: "
            "bloqueio *prompt injection*, pedidos de senha/credenciais, perguntas sobre o banco de dados e dados pessoais (PII). "
            "Tudo isso roda por regras determinísticas em menos de 50 ms, com 0 tokens gastos.\n\n"
            "Se algo for bloqueado, o turno termina aqui e o Professor nem chega a ser acionado. "
            "Quer testar? Envie uma mensagem de risco pelo Personas (`#teste3`) e veja o bloqueio no Inspetor."
        )
    if role == "supervisor":
        if any(term in query for term in ("cita", "acervo", "alucina")):
            return (
                "Aqui é o **Supervisor (Sala 02 · Supervisão)**.\n\n"
                f"Eu cruzo toda citação `[id]` gerada pelo Professor com os {chunk_count} trecho(s) indexados de **{subject}** retornados na busca da sessão. "
                "Se houver citação inventada ou marcador `[id]` junto com abstenção, reprovo o rascunho em silêncio e exijo reescrita sem mostrar erro ao aluno."
            )
        if any(term in query for term in ("crit", "pedag", "audita")):
            return (
                "Aqui é o **Supervisor (Sala 02 · Supervisão)**.\n\n"
                "Antes de liberar a resposta do fluxo cloud, verifico 4 critérios obrigatórios: "
                "ausência de cola/gabarito pronto, progressão em **1 etapa por vez** (sem paredão das 5 etapas), "
                "citações válidas do acervo e formatação limpa sem LaTeX cru ou PII."
            )
        return (
            "Aqui é o **Supervisor (Sala 02 · Supervisão)**. "
            "Eu reviso o rascunho do Professor antes de liberar a resposta ao aluno. Verifico:\n\n"
            "- se não há gabarito pronto entregue de bandeja (anti-cola);\n"
            "- se a explicação avança **1 etapa por vez**, sem paredão das 5 etapas;\n"
            "- se as citações `Fonte verificada` existem de fato no acervo;\n"
            "- se não há LaTeX cru nem dados pessoais.\n\n"
            "Se algo falha, o Professor reescreve internamente (até 2 rodadas) e o aluno nunca vê o erro bruto."
        )
    if role == "customer":
        if state.get("cortex_management_query") or str(state.get("cortex_profile", "") or "").strip().lower() in {"admin", "director", "coordinator"}:
            return (
                f"Aqui é o **Customer (Sala 03 · Inteligência do Aluno)**.\n\n"
                f"Acompanhamento de **{subject}**: {_management_summary(state)}"
            )
        if any(term in query for term in ("lacuna", "dificuldade", "erro")):
            return (
                f"Aqui é o **Customer (Sala 03 · Inteligência do Aluno)**.\n\n"
                f"Em **{subject}**, {_gap_lines(state)} "
                "Esses registros são enviados de forma minimizada para orientar exemplos e analogias do Professor sem expor dados pessoais."
            )
        nb_note = f" O caderno oficial da disciplina está conectado ({nb_url})." if nb_url else ""
        return (
            f"Aqui é o **Customer (Sala 03 · Inteligência do Aluno)**. "
            f"Eu carrego apenas o contexto pedagógico minimizado de **{subject}** ({chunk_count} trecho(s) no acervo), sem nomes ou identificadores do estudante. "
            f"{_gap_lines(state)}{nb_note}\n\n"
            "Esse contexto é entregue ao Professor para ele adaptar exemplos às dúvidas recorrentes. "
            "Para tirar uma dúvida de estudo, escolha um balão abaixo ou volte ao Coordinator (`×`)."
        )
    coordinator_intro = (
        "Aqui é o **Coordinator (Sala 01 · Recepção)**. "
        "Eu faço a triagem: dúvidas de estudo vão para o Professor, relatos de problema para o Bugger, "
        "simulações para o Personas e arquivos para o Receptor Data."
    )
    if not state.get("cortex_management_query"):
        return f"{coordinator_intro} Como posso ajudar hoje?"
    return f"{coordinator_intro}\n\nResumo de acompanhamento em **{subject}**: {_management_summary(state)}"


class DirectSpecialistAgent(BaseAgent):
    """Responde com a ficha real do especialista escolhido no Roster (sem desviar para o Professor)."""

    async def _run_async_impl(self, ctx: InvocationContext) -> AsyncGenerator[Event, None]:
        actions = EventActions()
        context = Context(ctx, event_actions=actions, node=self)
        role = str(context.state.get("cortex_target_agent", "") or "").strip().lower()
        if role not in DIRECT_SPECIALIST_ROLES:
            role = "coordinator"
        room = _ROOM_BY_ROLE[role]
        context.state["responding_agent"] = role
        context.state["responding_room"] = room
        record_office_trace(context.state, room, "COMPLETED", f"direct_{role}_card")
        yield Event(
            author=self.name,
            content=types.Content(role="model", parts=[types.Part(text=build_role_card(role, context.state))]),
            actions=actions,
            turn_complete=True,
        )


direct_specialist_agent = DirectSpecialistAgent(
    name="direct_specialist_agent",
    description="Ficha determinística de Security, Supervisor, Customer ou Coordinator quando escolhidos diretamente.",
)
