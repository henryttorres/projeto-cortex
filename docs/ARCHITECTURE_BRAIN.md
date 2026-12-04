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
revisão do Supervisor) quanto o `local_ollama_agent`. Perguntas de continuação,
como “Me dê um exemplo”, devem ser relacionadas ao tópico recente e aos trechos
recuperados, não interpretadas como uma nova disciplina ou assunto.

## Responsabilidades e limites

- **NestJS:** autoriza a turma e a disciplina, recupera os trechos, calcula o
  status do NotebookLM e a contagem do acervo. É o único escritor durável do
  PostgreSQL.
- **Agente ADK/Python:** aplica o guardrail, classifica a intenção e compõe o
  contexto para os agentes. O agente local não passa pelo Supervisor; sua
  proveniência deve ser apresentada como modo local direto.
- **Supervisor:** revisa respostas do fluxo de tutoria cloud. Não se deve
  atribuir sua auditoria a respostas locais que não passaram por ele.
- **Frontend:** exibe a disciplina, as fontes e a proveniência informada pelo
  backend sem sugerir uma revisão que não ocorreu.

O acesso ao acervo permanece limitado à disciplina ativa. Trechos de outra
disciplina não podem ser usados como evidência, e a disponibilidade do caderno
NotebookLM não deve ser inferida a partir da existência de trechos no RAG.
