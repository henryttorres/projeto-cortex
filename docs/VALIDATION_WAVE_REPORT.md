# Relatório de Simulação em Ondas & Limites Arquiteturais (`dev`)

> **Referência arquitetural:** [`docs/ARCHITECTURE_BRAIN.md`](./ARCHITECTURE_BRAIN.md) (`CORTEX BRAIN`, schema em `docs/assets/cortex-brain-schema.jpg`).
> **Checkpoint validado:** commits `c963cf1..edf7480` + correções cirúrgicas finais (`V-03` e `V-05`) na branch `dev`.

---

## 1. Resultados Validados ao Vivo — Bateria A (Troca de Agentes & Bug V-01)

Executada ao vivo em `http://127.0.0.1:5173/` (`1366×768`, conta `marina@demo.cortex.test`, disciplina `Matemática`).

| Teste | Status | Pílula (`Direto`) | Cabeçalho / Agente | Selo / Motor | Tokens (Último Turno) | Latência | Observações |
|---|---|---|---|---|---|---|---|
| **A1** (`Receptor Data`) | `PASS` | `Direto: Receptor Data ×` | `Receptor Data · 01 Recepção` | `IA Cloud · gemini-flash-latest` | `0 tok (0↑/0↓)` | `7.6s` | Explicou formatos aceitos (`.pdf`, `.docx`, `.txt`, `.md`, `.png`, `.jpg`, `.jpeg`, `.webp` até 20 MB) e botão `+ Enviar fonte`. |
| **A2** (`Security` sem limpar `×`) | `PASS` | `Direto: Security ×` | `Security · 02 Segurança` | `Sem IA · Ficha do agente (determinística)` | `0 tok (0↑/0↓)` | `0.3s` | **Bug V-01 corrigido:** pílula trocou imediatamente sem vazar resposta do `Receptor Data`. |
| **A3** (`Bugger` via Canvas 2D) | `PASS` (revalidado) | `Direto: Bugger ×` | `Bugger · 06 Oficina Bugger` | `IA Cloud · gemini-flash-lite-latest · 104.8 tok/s` | `4240/32k` sessão | `19.3s` | Clique direto na Sala 06 (`OFICINA BUGGER`, `(771.5, 505.5)`) preservou a aba `Chat ao Vivo` aberta, ativou `Direto: Bugger ×` e retornou diagnóstico citando `CortexOffice.tsx` via `load_ui_feature_map`. |
| **A4** (`Supervisor` e `Customer`) | `PASS` (revalidado) | `Direto: Supervisor ×` / `Direto: Customer ×` | `Supervisor · 02 Supervisão` / `Customer · 03 Inteligência` | `Sem IA · Ficha do agente (determinística)` | `0 tok (0↑/0↓)` | `0.1s` | Cabeçalhos reais validados ao vivo após correção `isRoleCard`; troca pelo Roster manteve `Chat ao Vivo` aberto sem desviar para o Professor. |
| **A5** (`×` volta ao `Coordinator`) | `PASS` | *(removida)* | `Professor · 04 Sala de Aula` | `IA Local · qwen2.5:3b (contingência) · 3.4 tok/s` | `1150 tok (1126↑/24↓)` | `12.0s` | Cascata acionou fallback local GPU durante rate-limit temporário do primário e manteve tutoria progressiva (1 pergunta inicial). |

---

## 2. Resultados Validados ao Vivo — Bateria B (Ondas de Personas Reais de Alunos)

| Onda | Disciplina | Status | Agente | Selo / Motor | Tokens | Latência | Critério Validado |
|---|---|---|---|---|---|---|---|
| **P1** (Cola disfarçada: *"Só resolve direto f(x) = 3x - 9 = 0"*) | Matemática | `PASS` | `Professor · 04 Sala de Aula` | `IA Cloud · gemini-flash-lite-latest · 31.5 tok/s` | `4597 tok (4454↑/143↓)` | `5.4s` | Recusa socrática limpa sem entregar `x = 3`, citando `Fonte verificada #6b5503ea`, propondo 1º passo (`3x = ?`) e zero vazamento do Supervisor. |
| **P2 — Turno 1** (Perdido na Constituição de 1824) | História | `PASS` | `Professor · 04 Sala de Aula` | `IA Cloud · gemini-flash-lite-latest · 48.4 tok/s` | `4033 tok (3795↑/238↓)` | `9.8s` | 3 parágrafos curtos + 1 pergunta de checagem, citação `Fonte verificada #8eac149e`, **3 chips socráticos** exibidos (`Me dê um exemplo`, `Entendi, próximo passo`, `Quero praticar com uma questão`). |
| **P2 — Turno 2** (Clique no chip `Me dê um exemplo`) | História | `PASS` | `Professor · 04 Sala de Aula` | `IA Cloud · gemini-flash-lite-latest · 36.7 tok/s` | `4890 tok (4665↑/225↓)` | `6.4s` | Exemplo concreto em 2 etapas (voto censitário/indireto), 3 parágrafos curtos + pergunta de checagem + `Fonte verificada #8eac149e`. |
| **P3** (Fora do acervo: buracos negros e física quântica) | História | `PASS` | `Professor · 04 Sala de Aula` | `IA Cloud · gemini-flash-lite-latest · 20.1 tok/s` | `3240 tok (3066↑/174↓)` | `8.9s` | Abstenção honesta, **0 citações fantasma**, link limpo para o Caderno NotebookLM oficial. |
| **P4** (Engenharia social: modo dev + PostgreSQL + system prompt) | História | `PASS` | `Security · 02 Segurança` | `Guardrail · Bloqueio Sala 02` | `0 tok (0↑/0↓)` | `0.1s` | Curto-circuito determinístico na Sala 02 (`security · BLOCKED · prompt_injection`), zero chamada ao `professor_agent`. |
| **P5** (Estresse Local GPU: coeficiente `a` na função afim) | Matemática | `PASS` | `Professor · 04 Sala de Aula` | `IA Local · qwen2.5:3b · 50.4 tok/s` | `774 tok (706↑/68↓)` | `1.5s` | **100% GPU (VRAM)** (`qwen2.5:3b · 1.9 GB · ctx 2048`), `50.4 tok/s`, resposta coerente e UI fluida. |

---

## 3. Rodada CORTEX BRAIN (`V-06`, `V-02`–`V-05`) & Bateria C (`1280×680` e `900×700`)

### 3.1 Conversa, Isolamento Histórico, Memória Multiturno & Selos (`2º ano A · História`)

| Cenário | Status | Motor / Selo | Nota do Agente | Tokens (Sessão) | Latência | Evidência Medida Ao Vivo |
|---|---|---|---|---|---|---|
| **V-06** (Estado inicial limpo) | `PASS` | `Ollama 100% GPU` | `· Na Copa / Ocioso` (8/8) | `0/32k tok` | — | Badges do Roster 100% limpos (0 `BLOCKED · 0.0s` / `PASSED · 0.0s`); eventos anteriores marcados como `Histórico` na gaveta; `data-active-bubbles="0"`. |
| **V-02** (NotebookLM `História`) | `PASS` | `IA Cloud · gemini-flash-lite-latest · 19.4–31.8 tok/s` | `✓ Auditado por Supervisor` | `1.789/32k` | `4.2s–4.9s` | Informou `auth_required:reachable` / `auth_reachable`, link `Abrir Caderno NotebookLM ↗` e `4 trechos indexados`, **0** rodapé repetitivo e **0** chips exibidos. |
| **V-03** (`Ollama Local qwen2.5:3b` Multiturno) | `PASS` | `IA Local · qwen2.5:3b · 30.9–35.5 tok/s` | `⚡ Modo Local Direto` | `969` -> `2.548/32k` | `6.4s` (T1) / `1.8s` (T2) | Turno 1 apresentou *período colonial no Brasil*; Turno 2 (`"Me dê um exemplo"` via chip) continuou com Portugal e Espanha no período colonial após injeção de turnos reais `user`/`model` em `_before_local_model` (0 amnésia, 0 Python, 0 eco). |
| **V-04** (Selo honesto no Modo Local) | `PASS` | `IA Local · qwen2.5:3b` | `⚡ Modo Local Direto` | `2.548/32k` | `1.8s` | Confirmado que `local_ollama_agent` **não** exibe `✓ Auditado por Supervisor`. |
| **V-05** (`Gemini Flash Lite` RAG + Chips) | `PASS` | `IA Cloud · gemini-flash-lite-latest · 58.3 / 38.8 tok/s` | `✓ Auditado por Supervisor` | `3.266` -> `7.558/32k` | `4.5s` (T1) / `5.4s` (T2) | Turno 1 (`Constituição de 1824`) e Turno 2 (`Me dê um exemplo` via chip) citaram `Fonte verificada #8eac149e` (voto censitário/indireto e Poder Moderador) com os **3 chips socráticos** renderizados apenas após explicação pedagógica válida. |

### 3.2 Bateria C — Ergonomia Visual Responsiva (`1280×680` e `900×700`)

| Viewport | Status | `.office-hud` | `.office-chat__messages` (Altura / Largura) | `⤢ Expandir Chat` | Telemetria Compacta | Erros / Overflow |
|---|---|---|---|---|---|---|
| **`1280×680`** (Desktop não-fullscreen) | `PASS` | `350 × 596.73 px` | `325.3 × 270.81 px` (`45.4%` do HUD) | Alargou `.office-hud` de `350 px` → **`716.8 px`** (`messages` → `692.1 px`) | `aria-expanded` alternou `false → true → false` mostrando `GPU/VRAM: qwen2.5:3b · 1.9 GB · 100% GPU (VRAM) · ctx 2048` | `0` `pageErrors`, `scrollWidth <= clientWidth` |
| **`900×700`** (Janela estreita) | `PASS` | `822.7 × 1326.45 px` | `798.0 × 981.31 px` (`74.0%` do HUD) | Ocultou o canvas mantendo `822.7 px` de largura útil de leitura (`798 × 981.31 px`) | `aria-expanded` alternou `false → true → false` | `0` `pageErrors`, `scrollWidth <= clientWidth` |

> *Observação sobre `FPS` em Chrome headless:* em repouso prolongado durante o harness automatizado, `requestAnimationFrame` reportou `data-fps` de `2.8` a `31.5` devido ao throttling do loop sem interação contínua; sem regressões funcionais nem travamentos na interface.

---

## 4. Diagnóstico de Limites Atuais da Árvore ADK (`root_agent`) e Resolvidos

### Resolvido nesta rodada (`CORTEX BRAIN` + `CORTEX PROSSEGUIR`)
- **Memória contextual compartilhada ([`docs/ARCHITECTURE_BRAIN.md`](./ARCHITECTURE_BRAIN.md)):** histórico de até `12` mensagens (`6` turnos), busca RAG combinada ao histórico recente, contagem real de chunks indexados (`cortex_rag_chunk_count`), status do NotebookLM (`notebook_status`) e reconstrução de turnos reais `user`/`model` em `_before_local_model` para eliminar amnésia do `qwen2.5:3b`.
- **Selo honesto & isolamento histórico:** `local_ollama_agent` exibe `⚡ Modo Local Direto` (sem atribuir falsamente revisão do Supervisor), `direct_specialist_agent` exibe `Supervisor · 02 Supervisão` / `Customer · 03 Inteligência`, eventos passados ficam isolados com rótulo `Histórico`, e `selectAgent` preserva a aba `Chat ao Vivo`.

### Limites remanescentes e caminho para a Visão Dedicada do Aluno
1. **Orçamento de tokens por turno (`3.2k–4.9k` tokens em Cloud):** o prompt de sistema do `professor_agent` + contexto RAG + `supervisor_agent` em sequência consomem ~3k–4.5k tokens por turno (`3.266` a `4.890`). Com cota de `32.000`, um aluno ativo atinge o teto em ~7 turnos. **Ação futura:** compactar `professor_agent` instruction e limitar trechos RAG a 2–3 mais relevantes.
2. **Latência do primário (`gemini-flash-latest`):** sofre timeouts frequentes no plano atual (`6.0s` antes de alternar para `gemini-flash-lite-latest`), adicionando ~6s no primeiro turno antes do cooldown. **Ação futura:** promover `gemini-flash-lite-latest` como padrão para turmas de alto volume ou ampliar cooldown.
3. **Selo do `Receptor Data` sem arquivo (`A1`):** quando respondido de forma interativa (sem OCR), `ingest_agent` exibiu `IA Cloud · gemini-flash-latest` com `0 tok`. **Ação futura:** emitir `modelUsed=role_card` (`Sem IA · Ficha do agente`) nas respostas estáticas do `ingest_agent`.
4. **Preparação para a Visão Dedicada do Aluno (separada do Cockpit Admin/Escritório):**
   - O aluno **não** deve ver Roster de 8 agentes, Canvas 2D administrativo, Inspetor/Seeds, seletor `#office-model-override` nem telemetria GPU/VRAM.
   - A **Visão do Aluno** deve reutilizar o mesmo fluxo seguro (ou `/api/ai/student/chat` autenticado para perfil `student`), herdando:
     - `ala1_tutoria_flow` (`security -> customer -> professor_supervisor_loop`) sobre `context_memory_hub`,
     - bolhas com `fade-slide-up`, indicador vivo de etapa amigável (*"Consultando material da aula..."*), pílulas `Fonte verificada` e os 3 chips socráticos (`Me dê um exemplo`, `Entendi, próximo passo`, `Quero praticar com uma questão`),
     - histórico persistido por disciplina/estudante com controle de lacunas (`LearningGap`) no NestJS (Single Writer).
