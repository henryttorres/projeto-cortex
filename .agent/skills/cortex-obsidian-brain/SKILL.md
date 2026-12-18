---
name: cortex-obsidian-brain
description: "Protocolo obrigatório do Cérebro Obsidian do Projeto Cortéx (leitura inicial Read-First do Vault em docs/, registro final Write-Back, sincronização automática e higiene de YAML, tags e cores hexadecimais)."
---

# Protocolo Obrigatório do Cérebro Obsidian (`docs/`)

O Obsidian Vault em `docs/` (ancorado em `docs/00-Cortex-Brain-MOC.md`) é a **fonte primária de contexto e memória viva** do Projeto Cortéx. Consulte antes de agir e sincronize ao encerrar ondas ou reparos.

## 1. Regra de Abertura de Sessão (`Read-First`)

Antes de planejar ondas, construir features, refatorar módulos ou depurar bugs em qualquer chat novo, consulte obrigatoriamente:

1. `docs/00-Cortex-Brain-MOC.md` — índice neural, invariantes e atalhos para todo o Vault.
2. `docs/ARCHITECTURE_BRAIN.md` — contrato do hub `security_guardrail` → `context_memory_hub` → `ala1_tutoria_flow` / `local_ollama_agent`.
3. `docs/OFFICE_PROGRESS.md` — estado consolidado das etapas, métricas reais (`p50`/`p95`) e portões já validados.
4. `docs/ui-feature-map.md` — mapa de rotas, telas, perfis RBAC e fluxos PWA/Desktop (antes de qualquer alteração de UI).
5. `docs/Referencias/Skills-Cortex.md` — catálogo atualizado das skills oficiais em `.agent/skills/`.
6. Notas específicas em `docs/Arquitetura/` ou `docs/Negocio/` quando a tarefa envolver RBAC, RAG, voz, SaaS ou identidade visual.

Objetivo: herdar decisões arquiteturais consolidadas e evitar retrabalho ou redescobertas.

## 2. Regra de Fechamento de Sessão (`Write-Back`)

Ao concluir qualquer onda, reparo estrutural, entrega de feature ou decisão arquitetural:

1. **Progresso:** registre o delta objetivo (arquivos alterados, causa raiz corrigida e portões executados com resultados reais) em `docs/OFFICE_PROGRESS.md`.
2. **Contratos / Interface:** atualize `docs/ui-feature-map.md` se houve mudança de UI, rotas ou fluxos por perfil, e atualize `docs/ARCHITECTURE_BRAIN.md` se houve mudança de fluxo entre camadas ou contratos.
3. **Evidências:** quando houver bateria de validação, piloto ou log relevante, crie nota em `docs/evidencias/` usando `docs/Templates/Basico-Cortex.md` (ou `docs/Templates/Acervo-Docente.md` para curadoria RAG).
4. **Sincronização do Vault:** execute obrigatoriamente:
   ```powershell
   node scripts/sync-obsidian-vault.mjs
   ```
   para regenerar `docs/Referencias/Skills-Cortex.md`, os espelhos de READMEs/regras, `docs/Referencias/00-Referencias-MOC.md`, `docs/evidencias/00-Evidencias-MOC.md` e o bloco `AUTO-SYNC` de `docs/00-Cortex-Brain-MOC.md`.

## 3. Higiene Obrigatória do Vault

- **Frontmatter YAML válido:** delimitado por `---`, valores textuais entre aspas e **zero `#` dentro do bloco YAML** (em `tags:`, use `cortex/arquitetura` e nunca `#cortex/arquitetura`).
- **Subtags hierárquicas no corpo:** utilize `#cortex/...`, `#rbac/...`, `#evidencias/...`, `#status/dev` para organização no Obsidian.
- **Cores hexadecimais protegidas:** todo código hex (`#0A192F`, `#00F0FF`, `#FFFFFF`, `#102B3F`, etc.) deve estar envolvido em crases (`` `#0A192F` ``) fora de blocos de código cercados, impedindo a criação de tags fantasmas no Graph View.
- **Zero notas órfãs:** toda nota nova em `docs/` deve conter `[[00-Cortex-Brain-MOC]]` e estar linkada no MOC principal ou em `docs/Referencias/00-Referencias-MOC.md` / `docs/evidencias/00-Evidencias-MOC.md`.
- **Higiene Git do Obsidian:** nunca adicione ao stage `docs/.obsidian/plugins/`, `docs/.obsidian/workspace*.json`, `docs/.obsidian/cache/`, `docs/.obsidian/graph.json` ou rascunhos `Sem título*`.
