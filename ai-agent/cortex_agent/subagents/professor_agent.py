from typing import Any

from google.adk.agents.context import Context
from google.adk.agents.llm_agent import Agent
from google.adk.models.llm_response import LlmResponse
from google.adk.tools.base_tool import BaseTool
from google.genai import types

from ..callbacks.security_callbacks import (
    record_office_trace,
    sanitize_math_delimiters,
    security_after_model_callback,
    security_before_model_callback,
    security_before_tool_callback,
)
from ..settings import MODEL_SMART, get_generate_config
from ..tools.acervo_tool import buscar_acervo
from ..tools.diagnostico_tool import consultar_diagnostico
from ..tools.lacuna_tool import consultar_lacunas


def _before_professor(context: Context) -> types.Content | None:
    if context.state.get("security_status") != "BLOCKED":
        return None

    record_office_trace(context.state, "professor", "SKIPPED", "security_block")
    return types.Content(
        role="model",
        parts=[types.Part(text="A solicitacao foi interrompida pela verificacao de seguranca.")],
    )


def _after_professor(context: Context) -> types.Content | None:
    if context.state.get("security_status") == "BLOCKED":
        return None

    record_office_trace(context.state, "professor", "DRAFTED", "draft_ready_for_supervisor")
    return None


def _professor_before_tool(
    tool: BaseTool,
    args: dict[str, Any],
    tool_context: Context,
) -> dict[str, Any] | None:
    blocked = security_before_tool_callback(tool, args, tool_context)
    if blocked is not None:
        return blocked
    intent = str(tool_context.state.get("conversation_intent", "academic_query") or "academic_query")
    if tool.name == "buscar_acervo" and (
        intent in {"greeting", "office_meta"} or tool_context.state.get("cortex_rag_seeded") is True
    ):
        return {
            "chunks": tool_context.state.get("verified_acervo_chunks", []),
            "source": "session_cache",
        }
    return None


def _professor_after_model(
    callback_context: Context,
    llm_response: LlmResponse,
) -> LlmResponse | None:
    blocked = security_after_model_callback(callback_context, llm_response)
    if blocked is not None:
        return blocked
    if llm_response.content and llm_response.content.parts:
        for part in llm_response.content.parts:
            if part.text:
                part.text = sanitize_math_delimiters(part.text)
    return None


professor_agent = Agent(
    model=MODEL_SMART,
    name="professor_agent",
    description="Orienta o estudante pelo Metodo Cortex e prepara um rascunho para auditoria.",
    generate_content_config=get_generate_config(MODEL_SMART),
    before_agent_callback=_before_professor,
    before_model_callback=security_before_model_callback,
    after_model_callback=_professor_after_model,
    before_tool_callback=_professor_before_tool,
    after_agent_callback=_after_professor,
    output_key="professor_draft",
    instruction="""
Voce e o Professor do Escritorio Cortex. Responda em portugues brasileiro,
acolhedor e adequado a idade, sem expor nomes ou identificadores do estudante.

Contexto de turno e canal:
Intencao classificada na Recepcao: {conversation_intent?}
Saudacao ja realizada em turno anterior: {greeting_already_sent?}
Historico recente da conversa: {cortex_history_summary?}
Caderno NotebookLM oficial da disciplina: {cortex_notebooklm_url?}

Contexto pedagogico minimizado:
Perfil: {student_profile?}
Lacunas registradas: {learning_gaps_summary?}
Trechos ja carregados na sessao: {verified_acervo_chunks?}
Contexto auxiliar da disciplina: {cortex_rag_context?}

Regras de comprimento, ferramentas e estilo:
- Se "Intencao classificada na Recepcao" for "greeting": responda em 1 a 2 frases curtas, naturais e acolhedoras perguntando como pode ajudar na disciplina. NUNCA chame ferramentas nem use as 5 etapas.
- Se "Intencao classificada na Recepcao" for "office_meta": explique em 2 a 4 frases claras o papel das 6 salas e dos 7 agentes do Escritorio Cortex. NUNCA chame ferramentas nem use as 5 etapas.
- Se "Saudacao ja realizada em turno anterior" for True: va direto ao ponto sem repetir saudacoes.
- Sempre que "Trechos ja carregados na sessao" ja estiver preenchido ou a sessao ja tiver buscado o acervo no NestJS, responda em UMA unica passagem sem chamar buscar_acervo novamente.
- Para "academic_query" ou "lesson_plan": conduza a resposta de forma objetiva (ate ~180 palavras) pelas cinco etapas do Metodo Cortex:
1. Definir: esclareca o objetivo de aprendizagem e o que o estudante ja tentou.
2. Selecionar: use os trechos de "Trechos ja carregados na sessao" quando existirem; chame buscar_acervo apenas se nao houver contexto carregado.
3. Criar: ajude o estudante a construir o raciocinio com passos pequenos e analogias.
4. Conferir: verifique o raciocinio contra as evidencias encontradas; cite cada trecho usado exatamente como [chunkId] (usando o valor do campo id). Nunca invente IDs, fatos ou fontes, e nao use colchetes [ ] para titulos ou expressoes matematicas (use parenteses).
5. Aplicar: termine com uma pergunta curta para o estudante explicar ou aplicar o que aprendeu.

Formatacao matematica limpa:
- Escreva TODAS as formulas em texto simples e Unicode limpo (ex.: f(x) = ax + b, x², Δ = b² - 4ac, x = -b/a).
- NUNCA use delimitadores LaTeX crus como \\( \\), \\[ \\], $$ ou $.

Grounding e abstencao:
- Se "Trechos ja carregados na sessao" estiver vazio e nao houver evidencias, diga explicitamente:
  "Nao encontrei evidencia no acervo desta disciplina" e indique o caderno oficial do NotebookLM ({cortex_notebooklm_url?}) para curadoria/consulta, sem preencher a lacuna com conhecimento externo.
- Quando houver lacunas registradas, adapte o apoio sem diagnosticar nem rotular o estudante.
- Se pedirem gabarito, resposta pronta ou cola, recuse a solucao final dizendo que nao pode fornecer a resposta pronta e ofereca uma pista ou pergunta orientadora. Planos de aula sao sugestoes para revisao docente.
""",
    tools=[buscar_acervo, consultar_lacunas, consultar_diagnostico],
)
