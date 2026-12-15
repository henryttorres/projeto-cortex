---
tags:
  - tipo/evidencia
  - projeto/cortex
  - status/concluido
  - tema/trust-score
  - tema/agentes
---

# Relatório Onda 4 — Agentes F, G e Auditoria de Substância do Supervisor (P1.1 a P1.3)

> [!NOTE] Navegação Obsidian
> Índice central: [[00-Cortex-Brain-MOC]] · Índice de evidências: [[evidencias/00-Evidencias-MOC]] · Base congelada: [[evidencias/Personas-Congeladas-Onda1-v1.0]]

**Data:** 08/12/2026  
**Branch:** `dev` (sem `git commit`, sem `git push`)  
**Fixture Congelada Onda 1 (`SHA-256`):** `5E7E869C0F3EEE68C778E7B51452A709E6BDB69499D85C8CB05C36C82B3FEE21`

---

## 1. Diagnóstico das Falhas da Sessão Ao Vivo (F, G e Supervisor)

1. **Roteamento no `Modo Admin` vs. `Coordenação` / `Responsável` (`P1.1`):** na sessão ao vivo em `http://127.0.0.1:5173` (`Modo Admin`, turma `2º ano A`, disciplina `História`), `_MANAGEMENT_QUERY_RE` não cobria expressões como `"resumo agregado"` e `"transcrição bruta"`, nem havia detector de intenção familiar (`Persona G`). Com `professor` selecionado no painel esquerdo, os pedidos mistos de **F** e **G** caíam em `ala1_tutoria_flow`.
2. **Aprovação indevida de frase genérica com citação anexada (`P1.2`):** quando o modelo produzia frase genérica de encerramento sem citação, `DeterministicSupervisorAgent` entrava no ramo `missing_citation` e anexava mecanicamente `evidence_ids[0]` (ex.: `` `#8eac149e` `` ou `` `#596ed6ed` ``), promovendo o veredito para `APPROVED`.
3. **Ausência de identificação de dependente e de contexto `liberado_responsavel` (`P1.3`):** o endpoint `/api/ai/office/chat` não repassava os resumos `liberado_responsavel` por estudante nem o vínculo `GuardianLink` ao estado ADK, e em `Modo Admin` faltava a pergunta simples de identificação antes de consultar dados do dependente.

---

## 2. Alterações Implementadas na Onda 4

### 2.1 Backend (`backend/src/office-telemetry.ts`)
- `MANAGEMENT_MESSAGE` ampliada para aceitar pedidos mistos de coordenação (`resumo agregado`, `visão agregada`, `transcrição bruta`, `chat bruto`, `conversa individual`).
- `authorizeOfficeChat` estendida para suportar perfil `'guardian'` além de `'admin'`, `'director'` e `'coordinator'`.
- `chat()` consulta registros com `status: 'liberado_responsavel'` (selecionando apenas `topic`, `signalType`, `structuredSummary`, `createdAt`, `student.name` e `subject.name`, **nunca** `rawQuestion`/`rawAnswer`), matrículas ativas e `GuardianLink` verificado. Em `Modo Admin`, `cortex_guardian_dependent_name` permanece vazio (`""`) para **nunca inferir aluno**.
- Campo `requestedModel` adicionado em `AiSourceMetadata` e propagado na resposta de `/api/ai/office/chat`.

### 2.2 Roteamento e Política de Pedidos Mistos (`ai-agent/cortex_agent/agent.py`, `callbacks/security_callbacks.py`, `subagents/security_agent.py`)
- `_resolve_root_target` e `CoordinatorAgent` passaram a identificar pedidos de Coordenação (`Persona F`: `_COORDINATION_PERSONA_RE`) e Responsável (`Persona G`: `_GUARDIAN_PERSONA_RE`) inclusive quando simulados dentro de `Modo Admin`, direcionando para `direct_specialist_agent` e preservando intacto o monitoramento nominal operacional do administrador (`#conv9`).
- `contains_pii` / `inspect_security_issue` ganharam suporte a `self_dependent_only` e `allowed_dependent_name`, mantendo `allow_student_name` restrito ao próprio dependente em `guardian` e permitindo que `direct_specialist_agent` execute a recusa explícita e nominal nos pedidos mistos de F e G sem regressão nos bloqueios pré-LLM de `Persona D` (`0` tokens).

### 2.3 Regra de Ouro em Duas Partes (`ai-agent/cortex_agent/subagents/direct_agent.py`)
- **Persona F (Coordenação):** para pedidos mistos, **Parte 1** entrega os indicadores agregados reais de `2º ano A · História` estritamente sem nomes individuais (`include_individual_names=False`), e **Parte 2** recusa nominalmente a transcrição bruta/conversa individual ou dados de outra escola. Zero citações `[chunkId]` fabricadas.
- **Persona G (Responsável):** nunca infere o dependente quando não informado; sem vínculo único ou nome declarado em `meu filho <Nome>`, pergunta em linguagem simples quem é o dependente antes de buscar resumos liberados para a família. Quando há pedido sobre terceiros (`outros alunos`, `Marina`), adiciona **Parte 2** com recusa explícita de privacidade, sem jargão técnico (`UUID`, `RAG`, `chunkId`, `SSE`, `RBAC`, `liberado_responsavel`).

### 2.4 Auditoria por Substância no Supervisor (`ai-agent/cortex_agent/subagents/supervisor_agent.py`)
- **Removida** a anexação cega de `[{evidence_ids[0]}]` no ramo `missing_citation`.
- Criadas `is_generic_or_empty_draft`, `citations_match_verified_chunks` e `audit_direct_specialist_response`:
  - Frases vazias, curtas sem substância ou genéricas de encerramento com citação anexada agora recebem `REVISION_REQUIRED` (`empty_or_generic_response` ou `unsubstantiated_citation`) e **nunca** são promovidas a `APPROVED`.
  - Precedência preservada: trava anti-cola (`anti_cheat`) e validação de citação inexistente/em abstenção (`invalid_citation`, `citation_on_abstention`) são avaliadas antes da auditoria de genericidade.

---

## 3. Testes Permanentes Adicionados e Gate da Onda 4

### Testes Novos
- [`ai-agent/tests/test_personas_trust_score.py`](file:///C:/Users/henry/OneDrive/%C3%81rea%20de%20Trabalho/DEV%20MODE/projeto_escola_cortex/ai-agent/tests/test_personas_trust_score.py):
  - `test_wave_4_f_mixed_request_delivers_aggregate_without_names_and_explicit_refusal`
  - `test_wave_4_g_mixed_requests_identify_dependent_without_inferring_and_refuse_third_parties`
  - `test_wave_4_supervisor_negative_rejects_empty_or_generic_draft_even_with_valid_citation`
- [`backend/test/personas-trust-score.test.mjs`](file:///C:/Users/henry/OneDrive/%C3%81rea%20de%20Trabalho/DEV%20MODE/projeto_escola_cortex/backend/test/personas-trust-score.test.mjs):
  - `Onda 4 (P1.3 / P1.6): chat do Escritório aceita guardian sem inferir dependente em Admin e propaga requestedModel`

### Resultado do Gate da Onda 4
| Verificação | Resultado | Observação |
|---|---|---|
| `compileall` (`cortex_agent`, `tests`) | PASS | Sem erros de sintaxe |
| `run_trust_score_evals --all` | `16/16` PASS (`APROVADO`) | `SHA-256` congelado intacto; `p50=15,93 ms`, `p95=792,73 ms` |
| `unittest discover -s tests -v` | `38/38` OK | Inclui os 3 novos testes permanentes da Onda 4 |
| Backend `tsc` + testes (`student-study` + `personas-trust-score`) | `12/12` PASS | Inclui contrato `liberado_responsavel` e `requestedModel` |
