# Arquitetura CORTEX BRAIN

![Schema CORTEX BRAIN](./assets/cortex-brain-schema.jpg)

O CORTEX BRAIN organiza os controles de segurança e o contexto pedagógico
compartilhado antes da geração de respostas. A imagem acima registra o schema
visual de referência; este documento descreve os contratos entre seus pontos
de interseção.

## Fluxo compartilhado

```text
Solicitação + disciplina ativa + histórico
                    |
                    v
       security_guardrail (pré-LLM universal)
                    |
                    v
          context_memory_hub
           /              \
          v                v
 ala1_tutoria_flow    local_ollama_agent
 Professor ->            resposta local
 Supervisor
```

O `security_guardrail` valida cada solicitação antes de qualquer chamada a LLM,
inclusive quando a execução usa diretamente o modelo local. Uma solicitação
bloqueada não prossegue para os agentes geradores.

O `context_memory_hub` reúne e disponibiliza, com escopo da turma e da
disciplina autorizadas:

- **Disciplina ativa:** `subjectName`, usada como limite temático da resposta.
- **Histórico recente:** até 12 mensagens de usuário e assistente, equivalentes
  a até seis turnos de diálogo, para manter continuidade sem repetir saudações.
- **RAG:** trechos recuperados do acervo dessa disciplina, com identificadores
  verificados para fundamentar a resposta e as citações.
- **NotebookLM:** URL do caderno da disciplina, estado de disponibilidade
  observado e contagem total de trechos indexados no acervo.

Esse contexto alimenta tanto o `ala1_tutoria_flow` (incluindo Professor e
revisão do Supervisor) quanto o `local_tutoria_flow` (`local_customer_agent` ->
`local_ollama_agent` <-> `local_supervisor_agent`), inclusive em contingência
automática Cloud -> Ollama. Perguntas de continuação, como “Me dê um exemplo”,
devem ser relacionadas ao tópico recente e aos trechos recuperados, não
interpretadas como uma nova disciplina ou assunto.

## Responsabilidades e limites

- **NestJS:** autoriza a turma e a disciplina, recupera os trechos, calcula o
  status do NotebookLM e a contagem do acervo. É o único escritor durável do
  PostgreSQL. Em `office-telemetry.ts`, `finalAuthors` exclui
  `local_ollama_agent`/`local_fallback_agent` (exigindo auditoria final do
  Supervisor/Guardrail/especialista) e `MANAGEMENT_MESSAGE` restringe `evolução`
  a métricas da turma/lacunas (evitando desvio de perguntas históricas como
  `"evolução constitucional"`).
- **Agente ADK/Python:** aplica o guardrail, classifica a intenção (`_MANAGEMENT_QUERY_RE`
  restrito a evolução pedagógica) e compõe o contexto para os agentes. O fluxo
  local (`local_tutoria_flow`, em `temperature=0.0`, travado em português e
  orçamento máximo de `2200` caracteres / `max_messages=2` para preservar
  `num_ctx=2048`) trata `MAX_TOKENS` sem abortar o pipeline em `_sanitize_local_after_model`,
  entregando o rascunho ao `local_supervisor_agent` para auditoria e citação
  verificada do acervo.
- **Supervisor:** audita tanto respostas cloud (`supervisor_agent`) quanto
  locais (`local_supervisor_agent`). Para `ungrounded_factual_claim`,
  `missing_citation`, `foreign_language_drift` e `empty_or_generic_response`,
  o fluxo local retorna `SUPERVISOR_BLOCKED` sem conteúdo publicável nem selo
  de IA. Outros defeitos de citação podem ser corrigidos pelo Supervisor;
  `unsubstantiated_citation`/`invalid_citation` continuam sendo rejeitados
  quando não houver correção segura. Verifica títulos próprios históricos com
  flexão exata (`_PROPER_HISTORICAL_TITLE_RE`, rejeitando invenções como
  `"Conselho Moderador"` e `"Constituição Provisória da República do Brasil"`),
  bloqueia contradições históricas verificadas (`Constituição de 1932`,
  `Constituição Cidadã de 1934`, negação do exercício pessoal do Poder
  Moderador pelo Imperador e exclusão dos analfabetos até 1988), sem publicar
  resposta ou selo quando a razão crítica é detectada,
  detecta scripts estrangeiros, inclusive CJK (`之上`), e converte o bloqueio
  em uma recusa limpa de `supervisor_refusal` sem `supervisorAudited`, evitando
  erro HTTP 502 ou falha da Reception,
  sintetiza fallback estritamente ancorado no acervo
  (`build_strictly_grounded_fallback`) ou recusa explícita
  (`build_abstention_response`), e impõe pergunta socrática em recusa anti-cola.
- **Frontend:** exibe a disciplina, as fontes, os selos de contingência/rate
  limit na paleta Dark Tech (`#20323D` / `#8FE3E8`) e a proveniência informada
  pelo backend, com proteção `translate="no"` / `data-immersive-translate-effect="excluded"`
  e reconstrução canônica irrestrita (`enforceCanonicalDom` em `FormattedChatText.tsx`
  e scrubber em `App.tsx`) sem limite de tentativas (`restoreBudget`) sobre nós
  ocultos/clonados de tradução em cartões e respostas de IA.

O acesso ao acervo permanece limitado à disciplina ativa. Trechos de outra
disciplina não podem ser usados como evidência, e a disponibilidade do caderno
NotebookLM não deve ser inferida a partir da existência de trechos no RAG.
