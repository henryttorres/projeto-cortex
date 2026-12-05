---
data: "2026-11-23"
autor: "Henry Torres"
projeto: "Projeto Cortéx"
origem: "NotebookLM — Workshop Cortéx"
status: "referencia"
tags:
  - cortex/arquitetura
  - cortex/voz
  - tipo/especificacao
---

# Arquitetura e Especificação: Agente de Voz (Pitch & Tutoria Cortéx)

Project: [[00-Cortex-Brain-MOC]]
Related: [[ARCHITECTURE_BRAIN]] | [[Negocio/Workshop-Identidade-Visual-V4]] | [[Referencias/00-Indice-Exportacao-NotebookLM]]
Tags: #cortex/arquitetura #cortex/voz #tipo/especificacao

## 1. Visão Geral e Evolução
- **V1.0 (Treinador de Pitch e Sabatina Cética por Voz):** Conduz qualquer usuário na estruturação, lapidação e defesa executiva de um pitch com postura firme.
- **V2.0+ (Tutor Pedagógico Conversacional Cortéx):** Reaproveita a máquina de estados por etapas cognitivas e auditoria sem bajulação para tutoria falada ancorada em RAG.

## 2. Lições Aprendidas em Tempo Real (Voz)
1. **Trade-off Latência x Raciocínio:** Modelos de voz rápidos tendem a bajular e pular etapas sem regras curtas e estados rígidos.
2. **Proibição de "Criticar e Avançar":** Nunca apontar erro e já lançar a próxima etapa na mesma fala. O avanço depende de aprovação ou pedido explícito.
3. **Elogio Falso em Hesitação:** Encerramentos inseguros ("sei lá", "acho que é isso") devem ser acolhidos, mas corrigidos com formulação firme.
4. **Estado no Backend, Fala na IA:** Controle de etapa, tentativas e aprovação reside no backend; o modelo de voz recebe apenas o contexto da etapa ativa.

## 3. Máquina de Estados (Passo 0 + 5 Etapas)
- **Passo 0 (Gatekeeper):** Confirma nome e tema/cenário antes de iniciar cobranças técnicas.
- **Passo 1 (Briefing):** Define o interlocutor/banca e apresenta o mapa das 5 etapas.
  1. **Etapa 1/5 — Dor e Impacto Real:** Problema crítico e prejuízo; proibido antecipar a solução.
  2. **Etapa 2/5 — Mecanismo da Solução:** Como a arquitetura/método resolve a causa raiz.
  3. **Etapa 3/5 — Prova e Métrica Verificável:** Indicadores concretos (antes/depois, latência, retenção).
  4. **Etapa 4/5 — Fecho Acionável:** Próximo passo claro e executivo sem hesitação.
  5. **Etapa 5/5 — Pitch Corrido (1 min) + Sabatina Cética:** Fala contínua + objeção específica de banca.

## 4. Protocolo de Auditoria (Portão Triplo)
1. Postura e Vocabulário (elimina gírias e hesitações finais).
2. Aderência e Coerência (barra promessas inviáveis como "100% garantido").
3. Disciplina de Fronteira (impede misturar etapas).

## 5. Pilares para o Tutor Pedagógico por Voz (V2+)
1. Interface conversacional zero-atrito.
2. Ancoragem em RAG validado (`consultar_acervo_professor`).
3. Guardrails socráticos anti-fraude.
4. Telemetria automática de `LearningGap` e diagnóstico docente a cada ciclo de retry.
