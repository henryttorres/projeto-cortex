---
data: "2026-11-27"
autor: "Henry Torres"
projeto: "Projeto Cortéx"
origem: "NotebookLM — CORTEX BRAIN"
status: "ativo"
tags:
  - cortex/engenharia-agentes
  - cortex/pstack
  - tipo/estudo
---

# Estudo: Engenharia de Software com Agentes (Lauren Tan — Dune & `pstack`)

Project: [[00-Cortex-Brain-MOC]] | Hub: [[Referencias/00-Referencias-MOC]]
Related: [[Referencias/Aplicacao-Cortex-Lauren-Tan]] | [[Referencias/Skills-Cortex]] | [[Referencias/00-Indice-Exportacao-NotebookLM]]
Tags: #cortex/engenharia-agentes #cortex/pstack #tipo/estudo

## 1. Curva de Confiança (*Trust Curve*)
- **Estágio Inicial:** Microgerenciamento (1–3 agentes locais, revisão linha a linha).
- **Estágio Intermediário:** Verificação local (agente executa o app, lê logs/traces e prova que funciona).
- **Estágio Maduro:** Paralelismo seguro com restrições arquiteturais mecânicas.
- **Princípio:** *"If you want to go fast, go deep first."* Menos código descartável (*AI slop*), mais rigor e verificação.

## 2. Os 3 Pilares
1. **Verificação:** Rodar testes, traces, navegador real e **evals** cegos.
2. **Skills de Alta Qualidade (`pstack` / `poteto-mode`):** Investigar antes de editar, reproduzir com evidência, calcular blast radius, `guard-the-context-window`.
3. **Arquitetura Amigável a Agentes (Dune):** Atalhos inseguros falham mecanicamente.

## 3. Os 5 Níveis de Controle (Rígido → Suave)
1. **Codebase** (estrutura física e fronteiras de importação)
2. **Static Analysis** (compilador, lint, tipagem, CI)
3. **Rules / Bugbot** (revisão automatizada)
4. **Skills** (`SKILL.md` por tarefa)
5. **Style Guide** (convenções)
> Invariantes críticas nunca devem depender só de níveis 3–5 (suaves); devem ser promovidas aos níveis 1–2 (mecânicos).

## 4. As 5 Regras da Arquitetura Dune
1. O caminho convencional exige menos decisões do que um atalho.
2. Dependências proibidas falham mecanicamente.
3. Todo valor durável tem um único escritor óbvio (**Single Writer**).
4. Novo trabalho adiciona arquivos isolados em vez de `if/else` em arquivos raiz compartilhados.
5. Exceções são estreitas, explícitas e revisadas como mudanças de arquitetura.
