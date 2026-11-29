---
name: cortex-conversational-tuning
description: Guia de engenharia conversacional por agente no Projeto Cortéx (matriz Fine-Tuning Advisor, classificação de intenção, controle adaptativo de comprimento, sanitização matemática sem LaTeX cru, grounding com NotebookLM, evals cegos e preparo SFT/DPO para LoRA/QLoRA).
---

# Engenharia Conversacional por Agente — Projeto Cortéx

Esta skill orienta a calibração conversacional da árvore multiagente (`ai-agent/cortex_agent/`), garantindo respostas naturais, objetivas, seguras e auditáveis antes de qualquer treinamento de pesos.

## 1. Matriz de Decisão (`LLM Fine-Tuning Advisor`)

| Camada | Estratégia | Quando Aplicar no Cortéx |
|---|---|---|
| **1. Produção Imediata (Zero Treino)** | Classificação de intenção + Prompt/Few-Shot adaptativo + RAG `[chunkId]` + Guardrails determinísticos + Evals | **Sempre primeiro.** Resolve saudação verbosa, tom acolhedor, abstenção e limpeza matemática sem risco de esquecimento catastrófico e sem custo de GPU. |
| **2. Evals Contínuos (`personas_agent`)** | Cenários cegos determinísticos (`run_seed_evals.py`, `conversational_evals.py`) | **Antes e depois de cada ajuste** de instrução, callback ou schema, evitando regressões em segurança, anti-cola e citações. |
| **3. Destilação Futura (`LoRA / QLoRA`)** | SFT (`sft_chat.jsonl`) + DPO (`dpo_preferences.jsonl`) via Unsloth/TRL sobre `qwen2.5:1.5b` | **Somente quando houver volume suficiente de logs auditados** pelo `supervisor_agent` e necessidade de destilar estilo conciso/pedagógico no modelo local de contingência (8 GB RAM: treino fora da máquina dev, inferência quantizada 4-bit local). |

## 2. Distribuição Conversacional por Sala / Agente

1. **Sala 01 — `cloud_coordinator` (`agent.py`):**
   - Classifica a intenção da entrada (`greeting`, `office_meta`, `lesson_plan`, `academic_query`) com `classify_conversation_intent` e registra `office_trace` (`reception`).
   - Evita acionar roteiro didático de 5 etapas para um simples `"oi"` ou pergunta sobre o funcionamento do escritório.
2. **Sala 02 — `security_agent` & `supervisor_agent`:**
   - `security_agent`: bloqueia prompt injection e PII antes de qualquer chamada ao LLM; quando `PASSED`, não injeta ruído textual no histórico.
   - `supervisor_agent`: audita o rascunho contra `verified_chunk_ids`, regras anti-cola, concisão em saudações (`verbose_greeting`) e rejeita delimitadores LaTeX crus (`\(`, `\)`, `\[`, `\]`, `$`) via `has_raw_latex_delimiters`.
3. **Sala 03 — `customer_agent`:**
   - Mantém contexto multiturno (`turn_count`, `greeting_already_sent`) e injeta perfil minimizado + `LearningGap`s sem repetir saudações robóticas nem reconsultar o NestJS desnecessariamente na mesma sessão.
4. **Sala 04 — `professor_agent`:**
   - **Controle adaptativo de comprimento:** 1–2 frases naturais para `greeting`; explicação concisa das salas para `office_meta`; **5 etapas do Método Cortéx** (*Definir → Selecionar → Criar → Conferir → Aplicar*) reservadas para dúvidas acadêmicas e exercícios.
   - **Grounding e Abstenção:** cita exclusivamente `[chunkId]` recuperados; fora do acervo, abstém-se com transparência e indica o caderno oficial do NotebookLM da disciplina.
   - **Matemática Limpa:** escreve expressões em texto/Unicode (`f(x) = ax + b`, `x²`, `Δ`) com pós-processamento `sanitize_math_delimiters`.
5. **Sala 05 — `personas_agent` + Evals & Dataset SFT/DPO:**
   - Executa `conversational_evals.py` (5 cenários conversacionais obrigatórios) e `run_seed_evals.py` (`#teste1`..`#teste5`).
   - Exporta turnos auditados e limpos de PII via `dataset_prep.py` para `sft_chat.jsonl` e `dpo_preferences.jsonl`.
6. **Sala 06 — `bugger_agent`:**
   - Isolado para investigação de falhas em worktrees com base no mapa de UI (`docs/ui-feature-map.md`).

## 3. Regras de Ouro na Janela de Contexto

- Nunca copie blocos extensos de logs para prompts de treino ou sistema.
- Redija e valide PII (`email`, `CPF`, `telefone`, nomes declarados) no `dataset_prep.py` antes de gravar qualquer arquivo `.jsonl`.
- Rode `python -m compileall -q cortex_agent tests`, `unittest` e `conversational_evals` a cada alteração nos agentes.
