---
data: "2026-11-13"
autor: "Henry Torres"
projeto: "Projeto Cortéx"
origem: "NotebookLM — CORTEX BRAIN"
status: "ativo"
tags:
  - cortex/negocio
  - cortex/precificacao
  - cortex/sla
  - tipo/estrategia
---

# Mentoria AKCIT — Escalonamento Humano (SLA) e Precificação B2B SaaS

Project: [[00-Cortex-Brain-MOC]]
Related: [[Negocio/Plano-Estrategico-Cortex-SaaS]] | [[Arquitetura/Arquitetura-Hierarquias-RBAC-Governanca]] | [[gestao-metricas-atendimento]] | [[Referencias/00-Indice-Exportacao-NotebookLM]]
Tags: #cortex/negocio #cortex/precificacao #cortex/sla #tipo/estrategia

## 1. Fluxo de Suporte, Escalonamento e SLA
- **Regra:** Se o agente não encontrar evidência no acervo validado pelo professor, ou se a dúvida for administrativa/complexa/recorrente, o usuário não fica sem saída.
- **Ferramenta (`escalonar_duvida_docente`):** Abre chamado estruturado com contexto, disciplina e histórico do aluno, exibindo SLA explícito (ex.: *"Prazo estimado de resposta: até 24h úteis"*), mantendo o professor como autoridade máxima.

## 2. Estratégia Comercial ("Bônus na Matrícula")
A escola contrata por aluno ativo/mês e oferece o Cortéx como diferencial comercial na captação e retenção de matrículas (*"Matricule seu filho e ganhe acesso ao Tutor de IA oficial da escola com Método Cortéx"*).

## 3. Tabela de Planos B2B
| Plano | Público-Alvo | Recursos | Referência de Preço |
| --- | --- | --- | --- |
| **Basic** | Piloto / Entrada | Agente Consultor por turma, trava anti-cola, painel básico docente. | R$ 9,90/aluno/mês (ou pacote até 100 alunos: R$ 890/mês) |
| **Plus** | Escolas de Médio Porte | Tudo do Basic + Estúdio de Aprendizado, Suporte/SLA e Radar de Lacunas em tempo real. | R$ 14,90/aluno/mês (volume > 200 alunos) |
| **Pro** | Redes & ENEM Intensivo | Tudo do Plus + API/ERP escolar, relatórios preditivos ENEM, suporte prioritário e White-Label. | R$ 21,90/aluno/mês (sob consulta) |
