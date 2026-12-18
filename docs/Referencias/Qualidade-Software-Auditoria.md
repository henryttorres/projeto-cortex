---
data: "2026-11-11"
autor: "Henry Torres"
projeto: "Projeto Cortéx"
origem: "NotebookLM — CORTEX BRAIN"
status: "referencia"
tags:
  - cortex/qualidade
  - tipo/estudo
---

# Qualidade de Software e Auditoria

Project: [[00-Cortex-Brain-MOC]] | Hub: [[Referencias/00-Referencias-MOC]]
Related: [[VALIDATION_WAVE_REPORT]] | [[Referencias/00-Indice-Exportacao-NotebookLM]]
Tags: #cortex/qualidade #tipo/estudo

## 1. Auditoria de Qualidade
Foco no sistema de trabalho (não caça a culpados): definir escopo/critérios, selecionar amostras (PRs, releases, testes, incidentes), confrontar prática real x política, registrar conformidades/não conformidades e fazer follow-up obrigatório.

## 2. Prevenção x Detecção (Shift-Left)
Custo de correção cresce exponencialmente: Requisitos → Projeto → Código → Homologação → Produção.

## 3. Critérios Verificáveis
Nunca aceitar adjetivos vagos ("rápido", "bom"):
- Latência: 95% das consultas `<= 2s` sob carga definida.
- Código: PR obrigatório + análise estática sem falha crítica.
- Disponibilidade: mensal `>= 99,9%` conforme SLA.
