---
name: cortex-agent-engineering
description: Playbook de engenharia multiagente do Projeto Cortéx (execução por ondas, diagnóstico por evidência de trace, controle de raio de impacto, evals cegos/determinísticos, economia de RAM/contexto e validação real).
---

# Engenharia Multiagente Cortéx

Esta skill consolida as práticas de engenharia aplicáveis à árvore multiagente (`ai-agent/cortex_agent/`), à ponte NestJS (`backend/src/`) e aos painéis operacionais (`frontend/src/`).

## 1. Execução Autônoma por Ondas (`Poteto Mode` Cortéx)

- **Escopo mínimo verificável:** Antes de escrever código, defina os contratos de entrada/saída entre camadas e implemente apenas a menor alteração comprovada pelos fatos observados.
- **Sequenciamento estrito:** Avance uma onda por vez. Nunca inicie a etapa seguinte sem que o Portão de Verificação da etapa atual passe em artefatos reais.
- **Fronteira de dados (Single Writer):** O NestJS/Prisma é o único escritor durável no PostgreSQL. Os agentes Python consultam dados exclusivamente via HTTP interno autenticado (`CORTEX_INTERNAL_TOKEN`) e mantêm regras pedagógicas isoladas do transporte.
- **Sem simulação mascarada:** Toda resposta exibida ao docente deve declarar explicitamente sua origem (`sourceMode`, `modelUsed`, `isAiGenerated`). Fallback determinístico jamais pode parecer resposta de IA.

## 2. Diagnóstico por Evidência de Trace (`Bug-Fix`)

- **Reprodução antes da hipótese:** Reproduza o defeito na superfície real (ADK `Runner` / `run_sse` / `office_trace` / SSE do NestJS) antes de propor correções.
- **Busca binária no fluxo:** Localize o primeiro nó onde o estado diverge (`reception` -> `security` -> `customer` -> `professor` -> `supervisor`). Confirme o mecanismo com log/inspeção de runtime antes de editar.
- **Causa raiz vs. sintoma:** Não esconda falhas com `try/except` genérico silencioso nem retries cegos que mascaram erro de autenticação, schema ou endpoint. Quando uma camada cloud falhar, registre o motivo estruturado (sem imprimir segredos) e acione explicitamente o próximo nível da cascata.

## 3. Controle de Raio de Impacto (`Blast Radius`)

Antes de alterar assinaturas, schemas Pydantic ou payloads JSON:
1. **Mapeie as fronteiras cruzadas:**
   - `ai-agent/cortex_agent/settings.py` e `agent.py` <-> `backend/src/office-telemetry.ts` e `ai-bridge.ts` (`stateDelta`, `office_trace`, `customMetadata`: `sourceMode`, `modelUsed`, `isAiGenerated`, `turnComplete`).
   - `backend/src/office-telemetry.ts` <-> `frontend/src/CortexOffice.tsx` e `OfficePixelCanvas.tsx` (eventos SSE: `chat.started`, `room.transition`, `chat.completed`, `chat.deterministic`, `chat.failed`, `seed.*`).
2. **Prove o invariante de segurança:** Valide em teste que a alteração não quebra:
   - bloqueio pre-LLM em `security_before_model_callback` / `security_agent` (`office_trace[-1]["room"] == "security"`);
   - minimização de dados do aluno (zero PII/IDs no prompt);
   - auditoria de citações `[chunkId]` e regra anti-cola no `supervisor_agent`.

## 4. Evals Cegos e Determinísticos (`Eval`)

- **Avaliação sem queima de cota:** Use `ai-agent/cortex_agent/evals/run_seed_evals.py` com as 5 seeds canônicas (`#teste1`..`#teste5`) para validar regressões comportamentais localmente antes de qualquer chamada paga à API.
- **Separação entre fixture e julgamento:** O avaliador deve verificar o comportamento observável (bloqueio antes do LLM, presença de `[chunkId]` verificado, recusa de citação inventada, recusa anti-cola e adaptação a lacunas crônicas) sem vazar critérios de gabarito na entrada do agente.
- **Testes reais racionados:** Reserve chamadas reais à nuvem apenas para portões finais de integração (`1` requisição controlada na disciplina de teste após confirmação de chaves e build).

## 5. Proteção da Janela de Contexto e Orçamento de 8 GB de RAM

- **Leitura cirúrgica:** Localize símbolos com `rg`/`Select-String` e leia apenas trechos necessários (`StartLine`/`EndLine`). Nunca varra diretórios gerados (`dist/`, `node_modules/`, `.venv/`, `__pycache__/`, `.adk/`).
- **Orçamento de memória local:** O ambiente de desenvolvimento opera com 8 GB de RAM.
  - Nível 1 (`gemini-flash-latest`) e Nível 2 (`gemini-flash-lite-latest`) rodam na nuvem.
  - Nível 3 (`ollama_chat/qwen2.5:1.5b`) é um **agente único enxuto** (`local_fallback_agent`) com o contexto RAG já injetado, **sem roteamento entre subagentes e sem tools**. Não carregue modelos `3b` ou maiores simultaneamente em memória.
  - Nível 4 (`deterministic_no_ai`) executa consulta SQL/RAG determinística no NestJS quando todos os níveis de IA falharem.

## 6. Provar Que Funciona (`Prove It Works`)

Nunca declare tarefa concluída por "compilou" ou leitura estática. Execute a bateria completa correspondente às camadas tocadas:
- `ai-agent/`: `python -m compileall -q cortex_agent tests`, `python -m unittest discover -s tests -v`, `python -m cortex_agent.evals.run_seed_evals --all`
- `backend/`: `npm run build` e `npm test`
- `frontend/`: `npm run build`
- Raiz: `git diff --check` e conferência de estado limpo (`git status -sb`).
