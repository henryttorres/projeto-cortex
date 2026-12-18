---
name: cortex-delivery-architect
description: Conduz a implementação cirúrgica, auditoria de estado GitHub/branches (dev -> prod -> main), cascata de modelos IA e regras de transparência no Projeto Córtex.
---

# Skill: Engenharia de Entrega e Governança Git (Projeto Córtex)

## 1. Economia de Contexto e Cirurgia de Código
- **Leitura restrita:** Leia apenas os arquivos estritamente necessários para a tarefa atual. Nunca varra pastas inteiras ou leia arquivos gerados (`dist/`, `node_modules/`, `.venv/`, `__pycache__/`).
- **Retomada incremental:** Antes de editar, inspecione `git status` e `git diff` para aproveitar alterações válidas já presentes no worktree em vez de reescrever arquivos do zero.
- **Proteção de cota:** Nunca dispare chamadas externas de teste à API Gemini durante etapas de build/refatoração estrutural.

## 2. Arquitetura Obrigatória de IA (Cascata em 4 Níveis)
Toda integração de IA em `ai-agent/cortex_agent/` e `backend/src/` deve respeitar a resiliência em 4 níveis:
1. **Nível 1 — Cloud Primário (`gemini-2.5-flash`):** Executa a árvore multiagente completa (`root_agent` -> especialistas + ferramentas) via Google AI Studio (`GOOGLE_GENAI_USE_VERTEXAI=0`).
2. **Nível 2 — Cloud Backup (`gemini-2.5-flash-lite`):** Assume automaticamente na mesma requisição se o Nível 1 retornar `429` (cota) ou `503` (indisponibilidade).
3. **Nível 3 — Contingência Offline Local (`ollama_chat/qwen2.5:1.5b` via `LiteLlm`):** Configurado via `OLLAMA_API_BASE=http://localhost:11434` e `OLLAMA_FALLBACK_MODEL=ollama_chat/qwen2.5:1.5b`. Ao cair no Nível 3, **não** execute roteamento entre múltiplos subagentes; acione um agente único enxuto com os trechos do acervo já injetados no contexto.
4. **Nível 4 — Contingência Determinística Sem IA:** Último recurso no NestJS (consulta SQL/RAG léxica) apenas quando os 3 níveis anteriores falharem.

## 3. Regra Rígida de Transparência (Zero Simulação Mascarada)
- É **proibido** retornar textos fixos, templates pré-prontos ou mocks como se fossem respostas de IA em qualquer tela ou endpoint (`CortexOffice.tsx`, `AiPanel.tsx`, planos de aula ou diagnósticos).
- Todo retorno de IA da API (`office-telemetry.ts` e `ai-bridge.ts`) deve expor:
  - `sourceMode`: `"gemini" | "gemini_lite" | "ollama_local" | "deterministic_no_ai"`
  - `modelUsed`: nome exato do modelo utilizado ou `"none"`
  - `isAiGenerated`: `boolean` (`false` obrigatoriamente no Nível 4)
- Toda resposta exibida no frontend deve renderizar o selo correspondente:
  - Nível 1: `IA Cloud · gemini-2.5-flash`
  - Nível 2: `IA Cloud · gemini-2.5-flash-lite`
  - Nível 3: `IA Local · qwen2.5:1.5b (contingência)`
  - Nível 4: `Sem IA · Consulta determinística do acervo (modelos indisponíveis)`

## 4. Governança de Branches e Commits (`dev` -> `prod` -> `main`)
- **Fluxo único de promoção:** `feat/*` (opcional) -> `dev` (desenvolvimento e build local) -> `prod` (homologação e validação integrada) -> `main` (versão estável de apresentação/produção).
- **Higiene absoluta:** Nunca versionar `.env`, `.venv/`, `__pycache__/`, `.adk/`, `.worktrees/` ou `.local-data/`.
- **Commits atômicos:** Separar commits por camada (`feat(ai-agent): ...`, `feat(backend): ...`, `feat(frontend): ...`, `docs: ...`).
- **Trava de promoção:** Nunca fazer merge ou push direto em `prod` ou `main` sem passar pelos portões de build e pedir confirmação explícita do usuário.

## 5. Portões Obrigatórios de Validação
Antes de qualquer commit:
- `ai-agent/`: `python -m compileall -q cortex_agent`
- `backend/`: `npm run build`
- `frontend/`: `npm run build`
- Raiz: `git diff --check`
