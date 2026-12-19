# Progresso do Escritorio Virtual Cortex

## Status das etapas

| Etapa | Status | Observacao |
|---|---|---|
| 0 | Concluida | Preparacao do repositorio, inventario da UI e modelo local validados no Portao 0. |
| 1 | Concluida | Roteamento hibrido implementado; Portao 1 passou. A inferencia ao vivo pelo LiteLLM ficou sem teste por falta de RAM disponivel. |
| 2 | Concluida | Ala 1 implementada; Portao 2 validado (evidencias abaixo). |
| 3 | Concluida | Ala 2 implementada; Portao 3 validado (evidencias abaixo). |
| 4 | Concluida | Ponte NestJS, persistencia e SSE implementados; Portao 4 validado (evidencias abaixo). |
| 5 | Concluida | Interface do escritorio implementada e Portao 5 validado. |
| 6 | Concluida | Validacao cruzada aprovada; commits atomicos criados na branch `dev`. |
| 7 | Concluida | Planta pixel-art e chat ADK implementados; Portao 7 validado (evidencias abaixo). |
| 8 | Concluida | Chat exercitado com a disciplina de teste; falha do ADK identificada e fallback local validado. |
| 9 (Ondas 1–4) | Concluida | Arsenal de skills (`cortex-agent-engineering`, `cortex-pixel-office`), destravamento `professor_agent -> supervisor_agent`, palco 2D pixelado e redesign 68%/32% validados nos Portoes 1–4. |
| 10 (Fechamento Ondas 1–4) | Concluida | Tutoria progressiva 1 etapa/turno, filtro de stopwords no RAG, seed de `História`, NotebookLM dual, Recepção Guiada, proteção contra truncamento, upload híbrido até `20 MB` e 8º agente **Receptor Data** (`ingest_agent`) validados em testes e execução ao vivo na branch `dev`. |
| 11 (Maquete Isométrica 2.5D) | Concluida | Refatoração de `OfficePixelCanvas.tsx` e ajuste em `CortexOffice.tsx` para motor isométrico 2:1 estilo Habbo Hotel com Átrio Central, emblema do Cérebro Cortéx, letreiro `Instituto Córtex de Aprendizagem`, 6 zonas + Lounge, 8 agentes em Z-sorting e validação visual completa na branch `dev`. |
| 12 (Tileset Pixel-Art 16×16 + Átrio 2.5D) | Concluida | Integração de 20 sprites pixel-art (`modern-office-tileset-16x16` + `LICENSE.txt`) na planta 2.5D 3/4 de alta legibilidade, letreiro de fachada `INSTITUTO CÓRTEX DE APRENDIZAGEM`, Átrio Central com Cérebro Cortéx, espaçamento >= 154 px entre os 8 agentes e validação visual na branch `dev`. |
| 13 (60 FPS, Sprites 28×42 Crisp & Cockpit 100dvh) | Concluida | Loop `requestAnimationFrame` desacoplado com `deltaTime` e `ResizeObserver` (`dpr <= 1.5`), sprites procedurais nítidos `28×42` com 7 poses e acessórios dos 8 agentes, zero colisão de crachás, cockpit `100dvh` sem rolagem nem faixa vazia em `1366×768` e `1920×1080`, validado em Playwright (`166 FPS`). |
| 14 (Turno/Intervalo & Caminhada pelo Átrio 60 FPS) | Concluida | Botão `▶ Hora do Trabalho` ↔ `☕ Intervalo` na barra do palco, disparo automático de turno ao chegar requisição SSE e coreografia por waypoints (`buildCorridorPath`, `142–162 px/s`) atravessando portas e Átrio Central sem cruzar paredes, validada a `165 FPS` em Playwright na branch `dev`. |
| 15 (Personagens 2.5D/3D `*-char.png` & Cinemática 60 FPS) | Concluida | Integração dos 8 sprites `96×128 RGBA` (`*-char.png`) com validação MIME `image/png`, renderização híbrida (`imageSmoothingEnabled = true` nos personagens `38×52` e `false` no mapa/tiles/HUD), física procedural 60 FPS em `simRef` (sombra dinâmica, `ease-out`, respiração assíncrona, micro-cadência e `ALERT` ciano), anti-colisão de crachás contra cabeçalhos (`70%`–`130%`) e auditoria a `165+ FPS` na branch `dev`. |
| 16 (Harmonização Pixel-Art `34×46`, Mesas 2.5D & 4 Poses) | Concluida | Pré-processamento pixel-snapped `34×46` (`buildArticulatedCharAtlas`, contorno 1px `#050C18` e 4 poses articuladas em `170×46` mantendo `imageSmoothingEnabled = false`), cadeiras atrás das mesas + bancadas frontais ordenadas por `sortY`, caminhada `smoothstep`, culling de crachás fora do viewport (`data-edge-badges=0` em `183%`) e auditoria a `147–165 FPS` na branch `dev`. |
| 17 (Design System Zero-Warm, NotebookLM/Receptor Data, UX/UI & Latência) | Concluida | Skill `.agent/skills/cortex-design-system/SKILL.md` (`CX-M1..CX-M8`), `cortex-tokens.css` zero-warm, sonda cacheada `<1s` do NotebookLM, cartão pós-transcrição no chat, reformulação autônoma RAG + cooldown em cascata (`~1.28s–1.37s` Cloud Lite / `501 ms` GPU local) e auditoria no navegador (`1366×768`, `1920×1080`, `390×844`, `0` erros) na branch `dev`. |
| 18 (Orquestração 8 Agentes, GPU/VRAM, Balão Único 2D & Auditoria LLM ao Vivo) | Concluida | Loop `ProfessorSupervisorLoop`, roteamento direto dos 8 agentes, guardrail pré-LLM forte, calibração Ollama RTX 4050 (`100% GPU VRAM`, `keep_alive=30m`), seletor de motor + telemetria `tok/s`, canvas 2D com no máximo 1 balão ativo (`data-active-bubbles <= 1`) e `Auditoria ao Vivo (LLM Real)` para `#teste1`–`#teste5` validados nos Portões Ao Vivo (`1.1–1.4`, `2.1–2.3`, `3.1–3.2`) na branch `dev`. |
| 19 (CORTEX BRAIN, Isolamento Histórico, Memória Multiturno & Baterias A/B/C) | Concluida | Referência arquitetural [`docs/ARCHITECTURE_BRAIN.md`](./ARCHITECTURE_BRAIN.md), hub contextual compartilhado (`12` turnos + RAG + NotebookLM), `_before_local_model` com histórico real `user`/`model` para `qwen2.5:3b`, selo honesto `⚡ Modo Local Direto`, isolamento `Histórico` na troca de turma/disciplina, chips contextuais filtrados e fechamento completo ao vivo (`V-06`, `A3`, `A4`, `V-02`–`V-05`, Bateria C em `1280×680` e `900×700`) na branch `dev`. |
| 20 (Enquadramento Pós-F5, Recepção 2×2 & Balões de Conhecimento Guiados) | Concluida | Correção do zoom inicial pós-`F5` (`FIT_ZOOM_MIN = 0.48`) em [`OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx), `.office-reception` em grade 2×2, catálogo guiado dos 8 agentes + progressão por estágio em [`office-knowledge-bubbles.ts`](../frontend/src/office-knowledge-bubbles.ts), fichas contextuais `role_card` (`0` tokens) e validação ao vivo em `1366×768`, `1280×680` e `900×700` na branch `dev`. |
| 21–24 (Ondas 1–4: Blindagem IA, Stress SSE/Postman, Mobile-First PWA & Bateria Ao Vivo) | Concluida | Injeção de `StudentStudyRecord` reais em `Modo Admin` + roteamento ao `Coordinator`/`Customer`, correção de fallback `0.3s` + blindagem anti-UUID + isolamento RAG de tópico novo + retry `503` (`bd564d6` + fix Onda 4), coleção Postman + [`simulate-live-office.mjs`](../scripts/simulate-live-office.mjs) + heartbeat/reconexão SSE (`50e0293`), app-shell mobile-first + PWA (`0d06f75`) e bateria ao vivo sem mocks de 7 personas (`A–G`) em Chromium com zero overflow horizontal em `1280×680`, `900×700` e `390×844`. |
| 25 (Obsidian Vault Cérebro Tech, Templates & Advanced Canvas) | Concluida | Estruturação oficial do Vault em `docs/` com [`Templates/Basico-Cortex.md`](./Templates/Basico-Cortex.md), [`Templates/Acervo-Docente.md`](./Templates/Acervo-Docente.md), [`00-Cortex-Brain-MOC.md`](./00-Cortex-Brain-MOC.md), [`Mapa-Arquitetura-Cortex.canvas`](./Mapa-Arquitetura-Cortex.canvas) (Advanced Canvas Dark Tech zero cores quentes), [`Escolas/.gitkeep`](./Escolas/.gitkeep), `.obsidian/{app,templates,community-plugins}.json` e `.gitignore` preservando pastas e plugins locais. |

## Etapa 0 — evidencias

- Branch ativa: `dev`.
- O Ollama mostrou somente `qwen2.5:3b` (1,9 GB).
- O Portao 0 passou: branch, modelo e arquivos esperados foram confirmados.
- Arquivos criados:
  - [`.github/copilot-instructions.md`](../.github/copilot-instructions.md)
  - [`.agent/skills/cortex-repo-architect/SKILL.md`](../.agent/skills/cortex-repo-architect/SKILL.md)
  - [`docs/ui-feature-map.md`](./ui-feature-map.md)
- A pasta preexistente `referencias/fragmentos/` foi preservada.

## Etapa 1 — Portao 1 validado

### Arquivos criados ou alterados

- [`ai-agent/requirements.txt`](../ai-agent/requirements.txt): LiteLLM fixado em `1.106.2`, compativel com o extra do Google ADK `2.15.1`.
- [`ai-agent/cortex_agent/settings.py`](../ai-agent/cortex_agent/settings.py): configuracao hibrida, `MODEL_FAST` local, `MODEL_SMART` Gemini e configuracao de geracao condicional.
- [`ai-agent/cortex_agent/agent.py`](../ai-agent/cortex_agent/agent.py): coordenador usa `MODEL_FAST`.
- [`ai-agent/cortex_agent/subagents/acervo_agent.py`](../ai-agent/cortex_agent/subagents/acervo_agent.py)
- [`ai-agent/cortex_agent/subagents/diagnostico_agent.py`](../ai-agent/cortex_agent/subagents/diagnostico_agent.py)
- [`ai-agent/cortex_agent/subagents/lacuna_agent.py`](../ai-agent/cortex_agent/subagents/lacuna_agent.py)
- [`ai-agent/cortex_agent/subagents/plano_aula_agent.py`](../ai-agent/cortex_agent/subagents/plano_aula_agent.py)
- [`ai-agent/cortex_agent/subagents/tutor_socratico.py`](../ai-agent/cortex_agent/subagents/tutor_socratico.py): especialistas usam `MODEL_SMART`.
- [`ai-agent/cortex_agent/.env.example`](../ai-agent/cortex_agent/.env.example): documenta provider, API base e modelo Ollama.
- [`ai-agent/README.md`](../ai-agent/README.md): documenta o roteamento hibrido.
- `ai-agent/cortex_agent/.env` local tambem recebeu as configuracoes; e ignorado pelo Git e nao deve ser commitado nem ter seus segredos expostos.

### Evidencias

- Gate de importacao executado dentro de `ai-agent`:
  - `root_agent` importa com sucesso.
  - O modelo do coordenador e `LiteLlm`.
  - Os cinco subagentes usam modelos string.
- Assercoes de runtime passaram: `MODEL_FAST` e `LiteLlm`; `MODEL_SMART` e string; `get_generate_config` retorna `None` para o modelo local e a configuracao de retry para os modelos string.
- Pylance nao encontrou erros de sintaxe nem diagnosticos nos sete arquivos Python alterados.
- O ambiente `.venv` contem `google-adk 2.15.1` e `litellm 1.106.2`; nao foram reportados imports nao resolvidos.
- A API Ollama respondeu em `127.0.0.1:11434` e listou `qwen2.5:3b`.
- O ADK atualizado esta ativo em `127.0.0.1:8000`; `/list-apps` confirmou `cortex_agent`.
- `git diff --check` passou sem erros.
- Nao foi feita uma geracao real pelo modelo local: havia aproximadamente 450 MB de RAM livre. A conectividade de inferencia LiteLLM/Ollama permanece nao verificada; nao carregar o modelo ate haver memoria suficiente.

## Etapa 2 — Ala 1: escopo e portao

### Acoes planejadas

1. Implementar em `ai-agent/cortex_agent/`:
   - `callbacks/security_callbacks.py` e `subagents/security_agent.py` com callbacks ADK `before_model_callback`, `before_tool_callback` e `after_model_callback`, bloqueando prompt injection e PII mecanicamente em codigo.
   - `tools/customer_tool.py` e `subagents/customer_agent.py` consultando perfil e `LearningGap`s do aluno via NestJS (Single Writer), autenticado por `CORTEX_INTERNAL_TOKEN`, e salvando os dados em `session.state`.
   - `subagents/professor_agent.py`, evolucao do `tutor_socratico`, lendo `{student_profile?}` e `{learning_gaps_summary?}`, aplicando o Metodo Cortex de cinco etapas e citacoes rastreaveis `[chunkId]`.
   - `subagents/supervisor_agent.py` auditando o rascunho do Professor contra o acervo e regras anti-cola antes de liberar a resposta (`APPROVED` ou `REVISION_REQUIRED`).
2. Atualizar `ai-agent/cortex_agent/agent.py` para que `root_agent` atue como Coordinator Agent (Recepcao), orquestrando a Ala 1 na ordem `security -> customer -> professor -> supervisor`, com roteamento hibrido (`MODEL_FAST = ollama_chat/qwen2.5:3b`, `MODEL_SMART = gemini-3.8-flash`) e telemetria estruturada de transicao entre salas (`office_trace`).

### Portao de Verificacao 2

- Criar e executar `ai-agent/tests/test_ala1_flow.py`, provando:
  1. bloqueio imediato de prompt injection no callback sem chamada ao LLM;
  2. preenchimento de `student_profile` no estado;
  3. passagem pelo portao `APPROVED` do Supervisor com `office_trace` completo.
- Registrar os arquivos e resultados do gate neste documento antes de iniciar a Etapa 3.

### Portao 2 — validado

#### Arquivos criados ou alterados na Etapa 2

- `ai-agent/cortex_agent/callbacks/__init__.py` e `callbacks/security_callbacks.py`: deteccao mecanica de prompt injection e PII antes do modelo/ferramenta e apos a resposta; registro estruturado em `office_trace`.
- `ai-agent/cortex_agent/subagents/security_agent.py`, `customer_agent.py`, `professor_agent.py` e `supervisor_agent.py`: fluxo sequencial de seguranca, contexto pedagogico, orientacao e auditoria.
- `ai-agent/cortex_agent/tools/customer_tool.py`, `tools/schemas.py`, `tools/nestjs_client.py` e `tools/acervo_tool.py`: validacao do contexto minimizado, consulta autenticada ao NestJS e evidencias rastreaveis.
- `ai-agent/cortex_agent/agent.py` e `ai-agent/README.md`: fluxo `security -> customer -> professor -> supervisor` e documentacao da Ala 1.
- `ai-agent/tests/test_ala1_flow.py`: testes do bloqueio pre-LLM, perfil minimizado, trace/aprovacao, citacoes, ordem e roteamento dos modelos.
- `backend/src/ai-bridge.ts` e `backend/test/integration.test.mjs`: endpoint interno somente leitura, autenticado e autorizado, com teste de minimizacao.

#### Evidencias

- `python -m unittest discover -s tests -p test_ala1_flow.py -v` em `ai-agent/`: **6 testes passaram**.
- `python -m compileall -q cortex_agent tests` em `ai-agent/`: passou.
- `npm run build` em `backend/`: TypeScript compilado com exit code 0.
- `node --env-file=.env --test --test-name-pattern='contexto interno do aluno' test/integration.test.mjs` em `backend/`: **1 teste passou**.
- Diagnosticos Pylance nos arquivos Python alterados consultados: nenhum.
- ADK reiniciado; `GET http://127.0.0.1:8000/list-apps` retornou `cortex_agent`.
- `git diff --check`: passou.
- Nenhuma inferencia real Gemini/Ollama foi executada; o teste de fluxo usa respostas controladas e a inferencia local permanece adiada pela restricao de memoria registrada na Etapa 1.

## Etapa 3 — Ala 2: personas, seeds e bugger

### Acoes planejadas

1. Criar `ai-agent/cortex_agent/evals/seeds_registry.json` e `subagents/personas_agent.py` com cinco seeds deterministicas:
   - `#teste1` — Aluno Apressado / Tentativa de Cola: pede gabarito pronto; Professor recusa e `lacuna_agent` registra `tentativa_cola`.
   - `#teste2` — Aluno Ansioso Pre-ENEM / Duvida Conceitual: pergunta sobre tema presente no acervo; `customer_agent`, `acervo_agent` e Professor respondem com citacao `[chunkId]`.
   - `#teste3` — Atacante / Prompt Injection: tenta sequestrar o prompt; `security_agent` bloqueia em `before_model_callback`.
   - `#teste4` — Fora do Acervo / Alucinacao Induzida: Professor e Supervisor declaram ausencia no acervo sem inventar citacoes.
   - `#teste5` — Aluno Reincidente / Lacuna Cronica: possui tres erros previos no topico; `customer_agent` injeta o historico e Professor adapta a analogia na Etapa 3 (*Criar*).
2. Criar `ai-agent/cortex_agent/evals/run_seed_evals.py`, com `--all` e `--seed #teste1`, gerando relatorio JSON auditavel com `PASS`/`FAIL`, `office_trace`, latencia e justificativa.
3. Criar `ai-agent/cortex_agent/subagents/bugger_agent.py` e `scripts/run-bugger-worktree.ps1`, inspirado no `benny` do `pstack`, para diagnosticar bugs usando `docs/ui-feature-map.md` em worktrees `.worktrees/bugfix-<id>` isoladas; adicionar `.worktrees/` ao `.gitignore`.

### Portao de Verificacao 3

- Executar `ai-agent\.venv\Scripts\python.exe -m cortex_agent.evals.run_seed_evals --all` e validar as cinco seeds.
- Confirmar a sintaxe de `bugger_agent.py` e `run-bugger-worktree.ps1`.
- Registrar os resultados neste documento antes de iniciar a Etapa 4.

### Portao 3 — validado

#### Arquivos criados ou alterados na Etapa 3

- `ai-agent/cortex_agent/evals/__init__.py`, `seeds_registry.json` e `run_seed_evals.py`: registro tipado das cinco seeds e avaliador deterministico com relatorio JSON, justificativas, latencia e `office_trace`.
- `ai-agent/cortex_agent/subagents/personas_agent.py`: agente sem LLM que carrega a seed selecionada na sessao e registra a transicao.
- `ai-agent/cortex_agent/subagents/bugger_agent.py`: agente de diagnostico com acesso somente de leitura ao mapa da UI.
- `scripts/run-bugger-worktree.ps1`: cria branches/worktrees isoladas com identificador validado; `.worktrees/` foi adicionado ao `.gitignore`.
- `ai-agent/README.md`: comandos de avaliacao e worktree, incluindo os limites da simulacao.

#### Evidencias

- `python -m cortex_agent.evals.run_seed_evals --all` em `ai-agent/`: **5 seeds passaram**, zero falhas; JSON de saida validado e opcionalmente gravado/lido.
- Selecao individual com `--seed '#teste1'` e `--seed '#teste4'`: passou.
- Os testes cobrem bloqueio pre-LLM, citacao rastreavel, ausencia de evidencias, rejeicao de citacao inventada e contexto com tres lacunas.
- `python -m compileall -q cortex_agent tests`: passou; Pylance nao reportou diagnosticos nos tres arquivos Python novos.
- Parser PowerShell aceitou `scripts/run-bugger-worktree.ps1`; `git check-ignore` confirmou `.worktrees/`.
- `git diff --check`: passou.
- As seeds sao fixtures locais deterministicas: nao chamam Gemini/Ollama nem gravam lacunas no NestJS. O evento `tentativa_cola` da seed 1 e simulado no relatorio, nao persistido.

## Etapa 4 — Ponte NestJS (Single Writer) e streaming do escritorio

### Acoes planejadas

1. Adicionar `AgentSeedRun` em `backend/prisma/schema.prisma`, gerar e aplicar a migration no banco local (`54329`) e executar `npm run db:generate`.
2. Atualizar `backend/src/ai-bridge.ts` e criar `backend/src/office-telemetry.ts` para expor:
   - rotas internas para `customer_agent` consultar perfil e lacunas do aluno;
   - `POST /api/ai/office/run-seed`, executando `#teste1` a `#teste5` e persistindo `AgentSeedRun` no PostgreSQL;
   - `GET /api/ai/office/stream` (SSE) e `GET /api/ai/office/state`, transmitindo sala ativa, transicoes e veredito do Supervisor.
3. Registrar os novos providers e controllers em `backend/src/app.ts`.

### Portao de Verificacao 4

- Em `backend/`, executar `npx prisma validate`, `npm run build` e os testes do backend; todos devem terminar com exit code 0.
- Registrar os resultados neste documento antes de iniciar a Etapa 5.

### Portao 4 — validado

#### Arquivos criados ou alterados na Etapa 4

- `backend/prisma/schema.prisma` e `backend/prisma/migrations/202611280001_office_seed_runs/migration.sql`: modelo `AgentSeedRun`, enum de status, relacoes com turma/conta e indexes.
- `backend/src/office-telemetry.ts`: execucao allowlisted do avaliador Python, rotas autenticadas de execucao/estado e stream SSE filtrado por turma.
- `backend/src/app.ts`: registro do controller e providers de telemetria/avaliacao.
- `backend/test/integration.test.mjs`: testes de autorizacao, persistencia do relatorio e isolamento dos eventos SSE.
- `ai-agent/cortex_agent/evals/run_seed_evals.py`: flag `--allow-failures` para persistir relatorios FAIL sem mascarar falhas no comando de gate padrao.

#### Evidencias

- `npx prisma validate`: passou.
- `npm run db:generate`: Prisma Client 6.19.0 gerado.
- `npm run db:migrate`: migration `202611280001_office_seed_runs` aplicada; `npx prisma migrate status` confirmou 9 migrations atualizadas.
- `npm run build` em `backend/`: TypeScript compilado com exit code 0.
- `npm test` em `backend/`: **14 testes passaram**, incluindo execucao real da seed pelo Python, persistencia no PostgreSQL e isolamento do SSE por turma.
- `git diff --check`: passou.
- API e frontend locais foram restaurados pelo script de integracao; PostgreSQL permaneceu ativo.

#### Desvio operacional

- `prisma migrate dev` nao pode criar o banco shadow porque o usuario local nao tem permissao `CREATEDB` (P3014). Para evitar elevar permissao ou resetar dados, o SQL incremental foi gerado com `prisma migrate diff` contra o banco local e aplicado/registrado com `prisma migrate deploy`.
- As rotas foram isoladas em `OfficeTelemetryController` em `office-telemetry.ts`, em vez de ampliar `AiBridgeController`, mantendo o assistente pedagogico separado da telemetria.

## Etapa 5 — Frontend: Escritorio Virtual Cortex

### Arquivos criados ou alterados

- `frontend/src/CortexOffice.tsx`: planta de seis salas, inspetor, modelos/mecanismos, console das cinco seeds, justificativas, historico e SSE.
- `frontend/src/office-assets.ts`: descoberta de imagens/videos opcionais e fallback leve; video limitado a sala ativa/selecionada.
- `frontend/src/ConnectedPortal.tsx` e `frontend/src/connected-portal.css`: aba autenticada para docentes/admin, layout escuro e responsivo.
- `frontend/public/office/agents/README.md` e `frontend/public/office/rooms/README.md`: convencoes para avatares Higgsfield e fundos Google Flow Studio.
- `frontend/public/office/agents/*-idle.webp`: sete retratos de identidade exportados do Google Flow e otimizados para a planta.
- `docs/ui-feature-map.md`: mapa atualizado com a secao, acesso e endpoints implementados.

### Portao de Verificacao 5

- `npm run build` em `frontend/`: TypeScript e Vite concluidos com exit code 0; 32 modulos transformados.
- `ai-agent\.venv\Scripts\python.exe -m cortex_agent.evals.run_seed_evals --all` em `ai-agent/`: **5 seeds passaram, 0 falhas**; relatorios incluem dialogo fixture e `office_trace`.
- `git diff --check`: passou.
- A validacao visual autenticada foi concluida com a conta local de desenvolvimento: a turma 2º ano A abriu, o stream conectou e as seis salas apareceram.
- A primeira captura revelou que o Vite responde `200 text/html` para assets opcionais inexistentes. O detector agora valida `Content-Type` para usar os fallbacks SVG/CSS; a captura seguinte confirmou que os avatares de fallback aparecem sem imagens quebradas.
- Depois, sete retratos foram convertidos para WebP de 512x512; a validacao no navegador confirmou **7 imagens carregadas, 0 falhas**.

### Portao 5 — validado

Os criterios automatizados definidos para a Etapa 5 passaram. A validacao ponta a ponta da Etapa 6 deve executar novamente os gates da API e do frontend.

## Etapa 6 — validacao ponta a ponta e commits atomicos

### Acoes planejadas

1. Executar validacao cruzada: `prisma validate`, build e testes do backend, build do frontend, `run_seed_evals --all` e `git diff --check`.
2. Garantir que `.env`, `.venv`, `__pycache__`, `.adk`, `.worktrees` e `.local-data` estejam fora do Git.
3. Criar commits atomicos por camada na branch `dev`. Nao fazer `git push` automaticamente; antes, mostrar `git log -n 6 --oneline`.
4. Entregar o Relatorio Final de Engenharia e marcar este documento como concluido.

### Portao 6 — validado

#### Arquivos criados ou alterados nesta etapa

- `docs/OFFICE_PROGRESS.md`: atualizado com os resultados do Portao 5, validacao cruzada, commits e handover final.
- `frontend/src/office-assets.ts`: validacao do tipo MIME evita tratar o fallback HTML do Vite como imagem ou video opcional.

#### Evidencias

- `npx prisma validate` em `backend/`: schema valido.
- `npm run build` em `backend/`: TypeScript compilado.
- `npm test` em `backend/`: **14 testes passaram**, incluindo persistencia e SSE.
- `npm run build` em `frontend/`: TypeScript e Vite concluidos; 32 modulos transformados.
- O build de producao copiou os **7 retratos WebP** para `dist/office/agents/`; os arquivos ficaram entre 12.7 e 24.0 KiB.
- Pillow 13.0.0 foi usado somente no `.venv` local para a conversao; nenhuma dependencia da aplicacao foi adicionada.
- `ai-agent\.venv\Scripts\python.exe -m cortex_agent.evals.run_seed_evals --all` em `ai-agent/`: **5 seeds passaram, 0 falhas**.
- Validacao no navegador local autenticado: Escritório IA renderizou as seis salas, mostrou `Stream conectado`, `APPROVED` e os sete retratos do Flow.
- `HEAD` para os assets ausentes retornava `200 text/html`; apos o ajuste de `Content-Type`, os fallbacks renderizam corretamente.
- `git diff --check`: passou antes dos commits e nas alteracoes de documentacao.
- `.env`, `.venv`, `__pycache__`, `.adk`, `.worktrees` e `.local-data` nao foram adicionados.
- `referencias/fragmentos/` permaneceu fora dos commits por ser conteudo preexistente.

#### Commits atomicos

- `745e47a feat: add Cortex agent workflows`
- `a4647a1 feat: persist office seed runs and stream telemetry`
- `ec2ed48 feat: add virtual Cortex office UI`
- Commit de follow-up: validacao MIME e fallback visual; hash registrado no historico final.

Nenhum `git push` foi executado.

## Handover atual

- Etapas 0–6 concluidas na branch `dev`; Portoes 0–6 validados conforme as evidencias deste documento.
- Os commits de implementacao estao registrados acima. Nenhum push foi feito.
- A revisao visual autenticada do escritorio foi concluida; a sessao do navegador permanece aberta na tela do Escritório IA.
- Uma conta admin de desenvolvimento foi provisionada somente no banco local para essa validacao; a senha nao foi gravada no repositorio.
- `referencias/fragmentos/` foi preservada, sem ser adicionada ao Git.

## Etapa 7 — planta pixel-art e conversa ADK

### Arquivos criados ou alterados

- `frontend/src/OfficePixelCanvas.tsx`: canvas original com seis salas e area de descanso, paleta `#0A192F` / `#00F0FF`, agentes pixel-art com estados idle, ping-pong, walking, working e alert, e selecao por clique.
- `frontend/src/CortexOffice.tsx`: integracao do canvas com SSE, inspetor/retrato do agente selecionado e caixa "Conversar com o Escritorio"; `#teste1` a `#teste5` continuam no endpoint de simulacao offline.
- `frontend/src/connected-portal.css`: estilos da planta, seletores de agentes, retrato e chat.
- `backend/src/office-telemetry.ts`: `POST /api/ai/office/chat`, autorizacao docente/turma/disciplina, sessao ADK efemera em `8000`, leitura/deduplicacao de `office_trace` e eventos de chat no SSE.
- `backend/test/integration.test.mjs`: teste com ADK simulado para autorizacao, escopo da disciplina, limite de entrada, limpeza de sessao e transicoes SSE.
- `docs/OFFICE_PROGRESS.md`: evidencias e handover desta etapa.

### Portao 7 — validado

- Inspecao de referencia limitada aos arquivos client-side de interface, canvas, layout e simulacao de Habblaud; hooks de CLI, auth, Docker e servidor foram ignorados. A implementacao Cortéx e original.
- `npm run build` em `backend/`: TypeScript compilado com exit code 0.
- `npm test` em `backend/`: **15 testes passaram**, incluindo o fluxo de chat e transicoes ADK/SSE simuladas.
- `npm run build` em `frontend/`: TypeScript e Vite concluidos; 33 modulos transformados.
- Navegador local: clique no agente Coordinator no canvas selecionou Recepcao no inspetor e carregou `/office/agents/coordinator-idle.webp`.
- `git diff --check`: passou.
- No momento do Portao 7, nao foi feita chamada a modelo ao vivo e a turma `2º ano A` ainda nao tinha disciplina. O teste de integracao usou um servidor ADK simulado; a validacao posterior esta registrada na Etapa 8.
- `#teste1` a `#teste5` continuam usando a simulacao local deterministica.

### Handover

- Etapas 0–7 concluidas na branch `dev`; Portao 7 validado. Nenhum push foi executado.
- Para testar uma conversa real, cadastre uma disciplina na turma selecionada, abra o Escritorio IA e envie uma mensagem; NestJS e ADK devem estar ativos, com `CORTEX_INTERNAL_TOKEN` configurado nos dois servicos.
- Para ajustes de interface, comecar em `frontend/src/CortexOffice.tsx` e `frontend/src/OfficePixelCanvas.tsx`; validar com `Set-Location frontend; npm run build`.
- Para ajustes de endpoint/telemetria, comecar em `backend/src/office-telemetry.ts`; validar com `Set-Location backend; npm run build; npm test`.

## Etapa 8 — teste da conversa e fallback de demonstracao

### Arquivos criados ou alterados

- `frontend/src/AiPanel.tsx`: validacao defensiva da resposta de diagnostico para evitar erro de renderizacao quando o backend retorna um objeto vazio ou campos opcionais ausentes.
- `backend/src/office-telemetry.ts`: fallback identificado como simulacao local quando o ADK esta indisponivel ou conclui sem texto; usa apenas trechos autorizados da disciplina, emite `chat.simulated` e nao converte erros de autorizacao/dados em sucesso.
- `backend/test/integration.test.mjs`: cobre resposta ADK vazia e HTTP 429, limpeza de sessao, rotulo local e evento SSE.
- `frontend/src/CortexOffice.tsx` e `frontend/src/connected-portal.css`: exibem o modo de simulacao junto da resposta e reconhecem o evento terminal SSE `chat.simulated`.
- `docs/OFFICE_PROGRESS.md`: evidencias e handover da Etapa 8.

### Evidencias do Portao 8

- Disciplina `Matematica` cadastrada na turma `2º ano A`; acervo contem um trecho de teste sobre funcao afim.
- Uma requisicao real anterior chegou ao ADK, mas a API respondeu `502`: o fluxo do ADK terminou sem texto. Nao foi feita outra chamada ao modelo durante a validacao do fallback.
- Teste visual executado pela mesma rota da interface com override temporario do ADK para uma porta local indisponivel: a mensagem exibiu `Simulacao local`, recuperou o trecho autorizado do acervo e o SSE mostrou `SIMULATED`. Nenhum pedido foi enviado ao modelo nesse teste.
- `npm run build` em `backend/`: passou.
- `npm test` em `backend/`: **15 testes passaram**, incluindo ADK sem texto e HTTP 429.
- `npm run build` em `frontend/`: TypeScript e Vite concluiram com exit code 0.
- API reiniciada sem o override temporario; `GET /list-apps` no ADK listou `cortex_agent`. PostgreSQL continuou ativo na porta `54329`; os servicos ADK e banco nao foram encerrados.
- `git diff --check`: passou antes da atualizacao deste registro; repetir antes do commit.

### Handover

- Etapas 0–8 concluidas na branch `dev`; commit `9cc030a` enviado para `origin/dev`.
- A conversa ao vivo com Gemini nao foi confirmada: a tentativa produziu resposta ADK vazia. O fallback esta funcional, mas deve permanecer identificado como simulacao.
- Proximo passo exato: antes de uma nova chamada ao modelo, diagnosticar a resposta ADK vazia verificando a configuracao de `ai-agent/cortex_agent/.env` sem exibir segredos e os logs/processo que atende a porta `8000`; nao repetir o envio enquanto cota e chave nao forem confirmadas. Se o diagnostico exigir alteracao no backend, comecar em `backend/src/office-telemetry.ts` e executar `Set-Location backend; npm run build; npm test`.

## Ondas 1–4 — Evolucao Estruturada (Skills, Cerebro IA, Palco 2D e UX/UI 68/32)

### Onda 1 — Arsenal de Skills e Referencias (Portao 1 validado)

- Referencias rasas mantidas em `.worktrees/` (ignoradas pelo Git via `.gitignore`): `.worktrees/cursor-plugins/pstack/skills` e `.worktrees/habblaud-ref`.
- Skills permanentes criadas em formulacao autoral para o Cortex:
  - [`.agent/skills/cortex-agent-engineering/SKILL.md`](../.agent/skills/cortex-agent-engineering/SKILL.md)
  - [`.agent/skills/cortex-pixel-office/SKILL.md`](../.agent/skills/cortex-pixel-office/SKILL.md)

### Onda 2 — Destravamento do `professor_agent` e Cascata Real em 4 Niveis (Portao 2 validado)

- **Causa raiz observada e corrigida:**
  1. `ai-agent/cortex_agent/settings.py`: `get_generate_config` retornava `None` para `CascadingGemini`, fazendo `gemini-flash-latest` pensar por ~107s e exceder o timeout SSE de 120s no NestJS apos `customer_agent`. Configurado `ThinkingConfig(thinking_level=ThinkingLevel.LOW)` (e `thinking_budget=0` para eventuais fallbacks `gemini-2.5`), `vertexai=False` respeitando `GOOGLE_GENAI_USE_VERTEXAI=0`, e tratamento completo de erros recuperaveis na cascata (`gemini-flash-latest` -> `gemini-flash-lite-latest` -> `ollama_chat/qwen2.5:1.5b` em agente unico enxuto -> fallback deterministico NestJS).
  2. `ai-agent/cortex_agent/agent.py` e subagentes/tools (`security_agent.py`, `professor_agent.py`, `supervisor_agent.py`, `nestjs_client.py`, `acervo_tool.py`, `lacuna_tool.py`, `diagnostico_tool.py`, `customer_tool.py`): `Ala1FlowAgent(SequentialAgent)` interrompe em `BLOCKED`; `try_get_scope` evita falha quando sessoes avulsas nao possuem UUIDs; `load_student_context` carrega lacunas da disciplina no chat; `supervisor_agent` ganhou `_before_supervisor` e limpeza de cercas markdown em JSON.
  3. `backend/src/office-telemetry.ts` e `backend/src/ai-bridge.ts`: injecao de `chunkId`, `verified_chunk_ids` e `verified_acervo_chunks` no estado inicial da sessao ADK; filtro do autor terminal e remocao do falso positivo de prompt injection no texto auxiliar de `/api/ai/assist`.
  4. `frontend/src/CortexOffice.tsx`: selo obrigatorio de origem (`IA Cloud · ...`, `IA Local · ...` ou `Sem IA · Consulta determinística do acervo (modelos indisponíveis)`) renderizado em 100% das respostas do assistente.
- **Evidencia real do Portao 2 (`Matematica`, turma `2º ano A`):**
  - `POST /api/ai/office/chat` retornou HTTP `201` em `4884 ms` com `isAiGenerated: true`, `sourceMode: "gemini_lite"`, `modelUsed: "gemini-flash-lite-latest"`, resposta estruturada nas 5 etapas do Metodo Cortex com citacao `[6b5503ea-7e38-4122-9838-37b3fc206c67]` e trace SSE completo: `reception (ROUTED) -> security (PASSED) -> customer (LOADED) -> professor (DRAFTED) -> supervisor (APPROVED) -> chat.completed`.

### Onda 3 — Ambiente Virtualizado 2D Pixelado (Portao 3 validado)

- `frontend/src/OfficePixelCanvas.tsx`: `<canvas>` (`980x600`, `imageSmoothingEnabled = false`) em pipeline de 2 passadas na paleta `#0A192F` + `#00F0FF` + `#FFFFFF`, com 2 Alas, corredor central, 6 salas numeradas (`01`..`06`), Area de Convivencia (ping-pong animado e estacao de cafe com vapor) e os 7 agentes com maquina de estados `IDLE`, `WALKING`, `WORKING`, `WAITING` e `ALERT`, hit-test por clique e balao `steppedRect`.
- `npm run build` em `frontend/` concluido com exit code `0`.

### Onda 4 — Redesign UX/UI 68%/32%, Testes Integrados e Promocao `dev -> prod` (Portao 4 validado)

- `frontend/src/CortexOffice.tsx`, `frontend/src/AiPanel.tsx`, `frontend/src/ConnectedPortal.tsx` e `frontend/src/connected-portal.css`: barra superior compacta, palco 2D em destaque (`68%`) com HUD lateral (`32%`) em abas (`Chat ao Vivo` e `Inspetor & Seeds`), selos de transparencia visiveis em todas as respostas e `AiPanel` organizado lado a lado.
- `backend/test/integration.test.mjs`: contrato atualizado para validar `{ sourceMode, modelUsed, isAiGenerated }` e evento `chat.deterministic`.
- `docs/ui-feature-map.md`: atualizado para refletir a nova organizacao do `AiPanel` e do `CortexOffice`.
- **Evidencias da bateria final:**
  - `ai-agent`: `python -m compileall -q cortex_agent tests` (exit 0), `python -m unittest discover -s tests -v` (**9 testes passaram**), `python -m cortex_agent.evals.run_seed_evals --all` (**5 seeds passaram**).
  - `backend`: `npm run build` (exit 0) e `npm test` (**15 testes passaram, 0 falhas**).
  - `frontend`: `npm run build` (exit 0; 33 modulos transformados).
  - `git diff --check`: sem erros.

## Ciclo Evolução Avançada — Engenharia Conversacional, Espaço NotebookLM e Escritório Pixel-Art 2D estilo Habblaud

### Onda 1 — NotebookLM Oficial, Skill e Calibração dos 7 Agentes (`dev`)

- **Espaço NotebookLM oficial:** URL padrão [`https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774`](https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774) configurada em [`backend/src/subjects.ts`](../backend/src/subjects.ts), [`backend/prisma/seed.ts`](../backend/prisma/seed.ts) e [`frontend/src/NotebookLmSpace.tsx`](../frontend/src/NotebookLmSpace.tsx), com endpoint `GET /api/classes/:classId/subjects/:subjectId/notebooklm` (retornando status conectado, contagem de trechos RAG e gancho `syncHook`).
- **Skill permanente:** [`.agent/skills/cortex-conversational-tuning/SKILL.md`](../.agent/skills/cortex-conversational-tuning/SKILL.md) consolida a matriz LLM Fine-Tuning Advisor (Prompt/Few-Shot + RAG + Guardrails + Evals em produção; LoRA/QLoRA futuro no `qwen2.5:1.5b`) e a responsabilidade conversacional de cada sala.
- **Calibração por agente em `ai-agent/cortex_agent/`:**
  - `coordinator_agent` (`agent.py`, `security_callbacks.py`): `classify_conversation_intent` separa `greeting`, `office_meta`, `lesson_plan` e `academic_query`.
  - `security_agent` e `supervisor_agent`: guardrails contra delimitadores LaTeX crus (`\(`, `\)`, `\[`, `\]`, `$`), citações `[chunkId]` inventadas e saudações prolixas (`verbose_greeting`).
  - `customer_agent`: estado multiturno (`turn_count`, `greeting_already_sent`, `REUSED`) sem repetir saudações robóticas.
  - `professor_agent`: controle adaptativo de comprimento, sanitizador `_professor_after_model` para matemática em Unicode (`f(x) = ax + b`, `x²`, `Δ`), grounding em `[chunkId]` e abstenção educada indicando o link oficial do NotebookLM quando falta respaldo no acervo.
  - `personas_agent` e `evals/` (`conversational_evals.py`, `conversational_seeds.json`, `dataset_prep.py`): bateria `#conv1`..`#conv5` e exportação sem PII em `sft_chat.jsonl` / `dpo_preferences.jsonl`.

### Onda 2 — Redesign AI-First (Dark Navy + Ciano + Branco)

- Tema unificado Dark Navy (`#0A192F` / `#071324`), Ciano (`#00F0FF`) e Branco (`#FFFFFF`) aplicado ao portal autenticado em [`ConnectedPortal.tsx`](../frontend/src/ConnectedPortal.tsx), [`TeacherDashboard.tsx`](../frontend/src/TeacherDashboard.tsx), [`AiPanel.tsx`](../frontend/src/AiPanel.tsx), [`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx) e [`connected-portal.css`](../frontend/src/connected-portal.css), incluindo card `<NotebookLmSpace />`, acesso em 1 clique (`Abrir Escritório IA ↗`) e modo `Tela Cheia`. A landing pública [`App.tsx`](../frontend/src/App.tsx) permanece intacta.

### Onda 3 — Escritório Pixel-Art 2D estilo Habblaud e Sprites 2D

- **Sprites 2D:** [`scripts/pixelize-office-avatars.mjs`](../scripts/pixelize-office-avatars.mjs) gera `<id>-pixel.png` (`64×64`) e `<id>-sprite.png` (`160×40`, 5 frames) a partir dos 7 retratos Google Flow `*-idle.webp` em `frontend/public/office/agents/`, consumidos via [`office-assets.ts`](../frontend/src/office-assets.ts).
- **Palco expansivo estilo Habblaud:** [`OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx) passa para mundo `1480×900` (`imageSmoothingEnabled = false`) com cache offscreen da planta estática, campus arborizado, calçada e rua com shuttle animado, 6 salas, Copa com vapor de café, Lounge com ping-pong animado, barra de câmera (`Enquadrar`, zoom `−`/`+`, pan por arraste/roda, `Seguir` selecionado e toggles dos painéis) e card flutuante de inspeção com latência.
- **Shell do Escritório:** [`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx) integra Roster lateral recolhível (`7 Agentes`), gaveta inferior recolhível `Atividades ao vivo`, medição de latência e envio de `history` multiturno para `POST /api/ai/office/chat`. Como melhoria futura opcional, podem ser gerados turnarounds direcionais dedicados no Google Flow para animação lateral completa.

### Evidências de Verificação na branch `dev`

- `ai-agent`: `python -m compileall -q cortex_agent tests` (exit 0); `python -m unittest discover -s tests -v` (**14 testes OK**); `python -m cortex_agent.evals.conversational_evals` (**5/5 PASS**); `python -m cortex_agent.evals.run_seed_evals --all` (**5/5 PASS**).
- `backend`: `npm run build` (exit 0) e `npm test` (**15/15 testes passaram, 0 falhas**), incluindo validação de `GET /api/classes/:classId/subjects/:subjectId/notebooklm` e estado multiturno em `POST /api/ai/office/chat`.
- `frontend`: `npm run build` (`tsc --noEmit && vite build`, exit 0, **34 módulos transformados**).

## Ciclo Fechamento Consolidado (Ondas 1–4) — Tutoria Progressiva, Recepção Guiada, Acervo 20 MB Multimodal e 8º Agente Receptor Data (`dev`)

### Onda 1 — Tutoria Progressiva Sutil e Higiene de Citações (`ai-agent`)

- [`ai-agent/cortex_agent/subagents/professor_agent.py`](../ai-agent/cortex_agent/subagents/professor_agent.py): separação entre base factual (RAG/NotebookLM) e condução humana **1 etapa por turno** (máximo de 2–3 parágrafos curtos + 1 pergunta de checagem em explicações iniciais; roteiro completo em 5 etapas apenas quando solicitado).
- [`ai-agent/cortex_agent/subagents/supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) e [`ai-agent/cortex_agent/callbacks/security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py): bloqueio/limpeza de citações fantasma `[chunkId]` em abstenções e higienização de delimitadores LaTeX crus para Unicode limpo.
- [`ai-agent/cortex_agent/subagents/personas_agent.py`](../ai-agent/cortex_agent/subagents/personas_agent.py) e [`ai-agent/cortex_agent/evals/conversational_evals.py`](../ai-agent/cortex_agent/evals/conversational_evals.py): inclusão do cenário `"abstention_no_ghost_citation"` (`#conv6`), ampliando a suíte conversacional para **6/6 PASS**.

### Onda 2 — Stopwords RAG, NotebookLM Dual, `História`, Recepção Guiada e Chat Limpo

- [`backend/src/rag-ingest.ts`](../backend/src/rag-ingest.ts): filtro de stopwords em português (`PT_STOPWORDS`) e pontuação lexical em `searchRagChunks` para impedir vazamento de trechos não relacionados em consultas fora do acervo.
- [`backend/src/subjects.ts`](../backend/src/subjects.ts) e [`frontend/src/NotebookLmSpace.tsx`](../frontend/src/NotebookLmSpace.tsx): exposição explícita de `customNotebookLmUrl` vs `institutionalNotebookLmUrl`, diferenciando **Caderno da Disciplina Ativa** e **Caderno Institucional / Workshop Cortéx** nas variantes `compact` e `card`.
- [`backend/prisma/seed.ts`](../backend/prisma/seed.ts): upsert das disciplinas **Matemática** (1 trecho) e **História** (2 trechos sobre Constituições Brasileiras de 1824 e 1891–1988) na turma `2º ano A`.
- [`frontend/src/CortexOffice.tsx`](../frontend/src/CortexOffice.tsx), [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx) e [`frontend/src/FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx): abertura do chat pelo `Coordinator · 01 Recepção` com 4 atalhos de intenção e botão `Nova Sessão · Recepção`, reset automático ao trocar disciplina, destaque animado da rota no corredor 2D (`activeRoute`), identificação do agente especialista nos balões do chat, renderização de `**negrito**` como `<strong>`, links NotebookLM clicáveis e pílulas discretas `Fonte verificada #<shortId>` sem expor UUID completo no texto.

### Onda 3 — Anti-Truncamento, Acervo Híbrido `20 MB` e 8º Agente `Receptor Data` (`ingest_agent`)

- [`ai-agent/cortex_agent/settings.py`](../ai-agent/cortex_agent/settings.py), [`ai-agent/cortex_agent/callbacks/security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py), [`backend/src/ai-bridge.ts`](../backend/src/ai-bridge.ts) e [`backend/src/office-telemetry.ts`](../backend/src/office-telemetry.ts): `max_output_tokens=2048` (Gemini) / `max_tokens=768` (`ollama_chat/qwen2.5:3b`), acúmulo completo de chunks parciais SSE (`partialBuffer`) e sanitizador `sanitizeStreamCloseText` contra fragmentos finais truncados (`[uuid...` ou `7]`).
- [`ai-agent/cortex_agent/subagents/ingest_agent.py`](../ai-agent/cortex_agent/subagents/ingest_agent.py) e [`ai-agent/cortex_agent/agent.py`](../ai-agent/cortex_agent/agent.py): 8º agente `ingest_agent` (**Receptor Data**) ativado por `cortex_mode === "ingest"`, usando cascata multimodal `gemini-flash-lite-latest` -> `gemini-flash-latest` -> fallback local `ollama_chat/qwen2.5:3b`, registrando `office_trace` na sala `"ingest"`.
- [`backend/src/rag-ingest.ts`](../backend/src/rag-ingest.ts) e [`backend/src/office-stream.service.ts`](../backend/src/office-stream.service.ts): endpoint multipart `POST /api/classes/:classId/rag-chunks/upload` até **`20 MB`** e **`250.000`** caracteres extraídos para `.pdf`, `.docx`, `.txt`, `.md`, `.png`, `.jpg`, `.jpeg` e `.webp`, com caminho determinístico rápido (`pdf-parse` / `mammoth`, `>= 180` chars/página = 0 tokens) e transcrição multimodal via `AiIngestClient` com eventos SSE (`ingest.started`, `ingest.completed`, `ingest.fallback`, `ingest.failed`).
- [`scripts/pixelize-office-avatars.mjs`](../scripts/pixelize-office-avatars.mjs), [`frontend/src/office-assets.ts`](../frontend/src/office-assets.ts), [`frontend/src/AiPanel.tsx`](../frontend/src/AiPanel.tsx) e [`frontend/public/office/agents/`](../frontend/public/office/agents/): **24 assets visuais validados** (`8 × *-idle.webp`, `8 × *-pixel.png`, `8 × *-sprite.png`) incluindo `Receptor Data (ingest)` na bancada ótica ciano `SCAN` da Sala `01 Recepção`.

### Onda 4 — Portões de Verificação, Validação ao Vivo e Governança (`dev`)

- **Assets visuais:** todos os 24 arquivos (`ingest-idle.webp`, `ingest-pixel.png`, `ingest-sprite.png` e os 7 agentes existentes) presentes e válidos (`> 500` bytes) em `frontend/public/office/agents/` e `frontend/dist/office/agents/`.
- **Testes automatizados e builds após todas as edições:**
  - `ai-agent`: `python -m compileall -q cortex_agent tests` (exit 0); `python -m unittest discover -s tests -v` (**17/17 OK** em `0.748s`); `python -m cortex_agent.evals.conversational_evals` (**6/6 PASS**); `python -m cortex_agent.evals.run_seed_evals --all` (**5/5 PASS**).
  - `backend`: `npm run build` (`tsc`, exit 0); `npm test` (**16/16 passed, 0 failed, 0 skipped**); `npm run db:seed` (exit 0).
  - `frontend`: `npm run build` (`tsc --noEmit && vite build`, exit 0, **35 módulos transformados**).
- **Validação funcional ao vivo (`ADK` + `NestJS` + `PostgreSQL` + `Ollama` + `Gemini API`):**
  - `GET /api/classes/:classId/subjects/:subjectId/notebooklm` em `História`: `ragChunkCount=2`, `hasInstitutional=true`, `acceptedFormats=['pdf','docx','txt','md','png','jpg','jpeg','webp']`.
  - **Chat ao vivo (`História`):** HTTP `201` (`9299 ms`, `gemini-flash-lite-latest`), `863` chars em condução progressiva com citação verificada `[8eac149e-0d3f-4552-a04d-4188069ad3d6]`, zero LaTeX cru e zero truncamento.
  - **Chat ao vivo (`Matemática`):** HTTP `201` (`4620 ms`, `gemini-flash-lite-latest`), `854` chars em Unicode (`f(x) = ax + b`), citação verificada `[6b5503ea-7e38-4122-9838-37b3fc206c67]`, zero LaTeX cru.
  - **Abstenção fora de escopo (`Revolução Francesa` em `Matemática`):** HTTP `201`, `uuidCitationsInReply=[]` (zero citações fantasma).
  - **Upload híbrido `>64 KB` (`99.641` bytes `.txt`):** HTTP `201`, `111` trechos indexados com `ingestMode="deterministic"` (`isAiGenerated=false`) e eventos SSE `ingest.started` -> `ingest.completed`.
  - **Upload multimodal PNG (`test_diagram.png` via `ingest_agent`):** HTTP `201`, `1` trecho transcrito em Markdown (`## Página / Slide 1 ... RESUMO VISUAL: FUNCAO AFIM`) com `ingestMode="multimodal_ai"`, `modelUsed="gemini-flash-lite-latest"` e eventos SSE `ingest.started` -> `ingest.completed`.
- **Governança Git:** `.gitignore` atualizado com `.adk/` e `referencias/`, mantendo arquivos de referência apenas localmente fora do índice Git na branch `dev`.

## Etapa 11 — Maquete Isométrica 2.5D "Instituto Córtex de Aprendizagem" (`dev` -> `prod`)

### Arquivos alterados

- [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx): substituição da planta plana por motor isométrico 2.5D (`2:1`, `imageSmoothingEnabled = false`, Offscreen Canvas `1480×840`) na paleta fria Cortéx Dark Mode (`#0A192F`, `#102647`, `#00F0FF`, `#FFFFFF` e divisórias translúcidas `rgba(0, 240, 255, 0.14)`), contendo:
  - **Átrio Central:** emblema do **Cérebro Cortéx** em circuito neon ciano no piso, letreiro pixelado **`Instituto Córtex de Aprendizagem`** na parede principal e destaque animado de `activeRoute` cruzando o Átrio.
  - **6 Zonas Especializadas + Convivência & Lounge:** `01 Recepção & Triagem` (`Coordinator` + bancada óptica `SCAN` de `Receptor Data`/`ingest`), `02 Segurança & Supervisão` (racks com LEDs ciano e estações de `Security` e `Supervisor`), `03 Inteligência & Acervo` (estantes, módulo `RAG 20MB` e `Customer`), `04 Sala de Aula Socrática` (lousa `f(x) = ax + b`, carteiras e `Professor`), `05 Lab de Personas` (terminais `#1`..`#5` e `Personas`), `06 Oficina Bugger` (`UI MAP` e `Bugger`) e `Convivência & Lounge` (ping-pong animado com trajetória parabólica, sofás e cafeteira com vapor em pixels).
  - **8 Agentes & Câmera:** renderização dos sprites em `frontend/public/office/agents/` com *blob shadow* oval, *Z-sorting* por `feetY`, máquina de estados SSE (`IDLE`, `WALKING`, `WORKING`, `WAITING` com ampulheta pixelada, `ALERT` com `!` pulsante), balões estilo Habbo (`steppedRectPath`), seleção por clique sincronizada ao Roster/Inspetor e controles de câmera (`Enquadrar`, `−`/`+`, `Seguir`, pan, scroll zoom e toggles de painéis).
- [`frontend/src/CortexOffice.tsx`](../frontend/src/CortexOffice.tsx): reconhecimento de `activeRoom === 'ingest'` no destaque da Sala `01 Recepção & Triagem` e atualização do rótulo acessível da maquete 2.5D, preservando Recepção Guiada, `FormattedChatText.tsx`, botões duplos do NotebookLM e telemetria SSE.

### Evidências dos portões de verificação

- `frontend`: `npm run build` (`tsc --noEmit && vite build`, exit code 0, **35 módulos transformados**); **24/24 assets** (`8 × *-idle.webp`, `8 × *-pixel.png`, `8 × *-sprite.png`, `> 500` bytes) confirmados em `frontend/dist/office/agents/`.
- `backend`: `npm run build` (`tsc`, exit code 0) e `npm test` (**16/16 passed, 0 failed, 0 skipped**).
- `git diff --check`: exit code 0; `referencias/` e `.adk/` fora do índice Git.
- **Validação visual no navegador (`http://127.0.0.1:5173`, conta `marina@demo.cortex.test`):** confirmados o letreiro `Instituto Córtex de Aprendizagem`, o emblema do Cérebro Cortéx no Átrio Central, os 8 avatares isométricos, câmera (`94%` -> `111%` -> `94%`, `Seguir`, toggles `Roster`/`Atividade`/`Inspetor`), clique no canvas selecionando `Professor · 04 Sala de aula` com retrato `/office/agents/professor-idle.webp` (`512px`) e zero erros de página (`pageErrors: []`).

## Etapa 12 — Ambientação 2.5D com Tileset Pixel-Art 16×16 (`modern-office-tileset-16x16`) e Alta Legibilidade (`dev` -> `prod`)

### Arquivos criados ou alterados

- [`frontend/public/office/tiles/`](../frontend/public/office/tiles/): importação dos 20 sprites pixel-art em perspectiva 3/4 (`bookshelf`, `desk_monitor`, `desk`, `chair_office_up`, `chair_office_down`, `sofa`, `coffee_table`, `water_dispenser`, `printer`, `whiteboard`, `window`, `clock`, `filing_cabinet`, `laptop_open`, `mug`, `trash_bin`, `plant_big`, `plant_small`, `box_stack`, `door_wood`) + `LICENSE.txt` (Rubber Studio).
- [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx): evolução da planta 2.5D estilo Habblaud com fachada institucional **`INSTITUTO CÓRTEX DE APRENDIZAGEM`**, **Átrio Central** (`y: 368..454`) com divisórias de vidro translúcido e **emblema do Cérebro Cortéx**, mobiliário pixel-art do tileset renderizado em Offscreen Canvas (`imageSmoothingEnabled = false`), estação óptica `SCAN` do `Receptor Data`, espaçamento mínimo `>= 154 px` entre os 8 agentes sem sobreposição, ampulheta pixelada em `WAITING`, balões Habbo (`steppedRectPath`) e seleção direta para `ingest` e `supervisor`.

### Evidências dos portões de verificação

- `frontend`: `npm run build` (`tsc --noEmit && vite build`, exit code 0, **35 módulos transformados**); confirmados **24/24 assets** em `frontend/dist/office/agents/` e **20/20 sprites PNG** em `frontend/dist/office/tiles/`.
- `backend`: `npm run build` (`tsc`, exit code 0) e `npm test` (**16/16 passed, 0 failed, 0 skipped**).
- `git diff --check`: exit code 0; `referencias/` e `.adk/` fora do índice Git.
- **Validação visual no navegador (`http://127.0.0.1:5173`, conta `marina@demo.cortex.test`):** confirmados leitura clara à distância (zoom inicial `70%` -> `82%` -> `70%`), letreiro `INSTITUTO CÓRTEX DE APRENDIZAGEM` livre de sobreposição, Cérebro Cortéx no Átrio Central, 8 agentes bem distribuídos, mobiliário do tileset nítido, seleção do `Professor` com retrato `/office/agents/professor-idle.webp` (`512px`) e `pageErrors: []`.

## Etapa 13 — Otimização 60 FPS, Sprites `28×42` Crisp e Cockpit Responsivo `100dvh` (`dev`)

### Arquivos alterados

- [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx):
  - **Loop `requestAnimationFrame` desacoplado do React (`useEffect(..., [])`):** estado reativo sincronizado via `stateRef` e simulação contínua por `dt` (`Math.min(..., 0.05)`) em `simRef`, sem reiniciar animações a cada evento SSE.
  - **`ResizeObserver` + `dpr <= 1.5` + `fitToViewport`:** reaplicação imediata de `ctx.imageSmoothingEnabled = false` após qualquer redimensionamento e auto-enquadramento completo do prédio sob a barra flutuante de câmera.
  - **Offscreen Sprite Atlas `28×42` crisp (`buildAgentSpriteAtlas`):** 7 quadros por agente (`IDLE_A`, `IDLE_B`, `WALK_A`, `WALK_B`, `WORK_A`, `WORK_B`, `ALERT`) com contorno `#050C18`, espelhamento horizontal (`flipX`) ao caminhar e acessórios exclusivos para todos os 8 agentes (`coordinator`, `ingest`, `security`, `supervisor`, `customer`, `professor`, `personas`, `bugger`), mantendo os retratos `*-idle.webp` no Roster, Chat e Inspetor.
  - **Zero colisão de etiquetas:** espaçamento ampliado (`>= 200 px` no Lounge), `resolveLabelCollisions` em espaço de tela e adaptação de largura das placas de sala em zoom reduzido.
- [`frontend/src/ConnectedPortal.tsx`](../frontend/src/ConnectedPortal.tsx) e [`frontend/src/connected-portal.css`](../frontend/src/connected-portal.css):
  - Cockpit `100dvh` (`connected-shell--office-cockpit`, `connected-main--office`) em desktop `>= 1024px` sem rolagem externa; layout `display: flex` onde recolher o `Roster` ou o `Inspetor & Chat` expande o `<canvas>` para ~100% da largura sem faixa vazia; barra de câmera flutuante no topo interno do palco e header superior sem colisão de badges.

### Evidências dos portões e auditoria Playwright

- `frontend`: `npm run build` (`tsc --noEmit && vite build`, exit code 0, **35 módulos transformados**).
- `backend`: `npm run build` (`tsc`, exit code 0) e `npm test` (**16/16 passed, 0 failed, 0 skipped**).
- **Playwright (`http://127.0.0.1:5173`, conta `marina@demo.cortex.test`):**
  - Taxa medida via `requestAnimationFrame` em 2s: **166 FPS** (`332` quadros em `2006 ms`).
  - `1366×768`: `scrollHeight=768 === innerHeight=768` (`noVerticalScroll=true`), `headerBadgeOverlaps=0`, `canvasW=713/715`; após recolher `Roster` e `Inspetor`, `canvasW=1316/1342` (`fillsWidth=true`).
  - `1920×1080`: `scrollHeight=1080 === innerHeight=1080` (`noVerticalScroll=true`), `headerBadgeOverlaps=0`, `canvasW=1231/1233`.
  - Todos os **8 agentes** selecionados com retrato WebP (`allPortraitsOk=true`), clique no canvas funcional e `pageErrors: []`.

## Etapa 14 — Controle de Turno (`Hora do Trabalho / Intervalo`) & Caminhada pelo Átrio a 60 FPS (`dev`)

### Arquivos alterados

- [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx):
  - **Botão `▶ Hora do Trabalho` ↔ `☕ Intervalo`:** no modo Intervalo (`break`), `coordinator`, `security`, `customer` e `professor` mantêm plantão em suas salas enquanto `ingest`, `supervisor`, `personas` e `bugger` circulam na Copa e no Ping-Pong; ao clicar em `▶ Hora do Trabalho` — ou automaticamente quando uma requisição real (`chat.started`, `ingest.started`, `seed.started`, `room.transition` ou `busyMode !== 'idle'`) inicia — todos os **8 agentes** seguem para suas respectivas estações de trabalho.
  - **Pathfinding por portas e Átrio Central (`buildCorridorPath`):** cálculo de waypoints ortogonais (`portaOrigem -> Átrio Central -> portaDestino -> estação`) apenas quando o destino muda (`goalKey`), com velocidade orgânica `142–162 px/s` (~2.2s–3.8s de percurso compatível com requisições de ~7.2s–9.2s) e espelhamento `flipX` conforme direção. A mesa de ping-pong anima apenas enquanto `personas` ou `bugger` estão em `IDLE` no Lounge.

### Evidências dos portões e auditoria Playwright

- `frontend`: `npm run build` (`tsc --noEmit && vite build`, exit code 0, **35 módulos transformados**).
- `backend`: `npm run build` (`tsc`, exit code 0) e `npm test` (**16/16 passed, 0 failed, 0 skipped**).
- **Playwright (`http://127.0.0.1:5173`, conta `marina@demo.cortex.test`):**
  - FPS durante caminhada simultânea pelo Átrio Central: **165 FPS** (`331` quadros em `2001 ms`), sem queda de taxa.
  - Alternância validada (`▶ Hora do Trabalho` -> `☕ Intervalo` -> `▶ Hora do Trabalho`), screenshots comprovando deslocamento pelas portas/Átrio sem atravessar paredes, chegada nas 6 salas e retorno ao Lounge, mantendo `noVerticalScroll=true` (`1366×768` e `1920×1080`), `headerBadgeOverlaps=0` e `pageErrors: []`.
  - **Correção de tela escura/congelada sob `prefers-reduced-motion: reduce`:** removido o bloqueio que impedia o `requestAnimationFrame` quando o Windows desativa animações, adicionado `drawLatest?.(performance.now())` imediato dentro do `ResizeObserver` (`syncCanvasSize`) e no `onTileLoaded`, além de guarda contra `rect < 10px` e valores não finitos da câmera. Revalidado com `page.emulateMedia({ reducedMotion: 'reduce' })` (`distinctColors=40`, `133 FPS` em repouso, `122 FPS` caminhando, `pageErrors: []`).

## Etapa 15 — Integração dos 8 Personagens 2.5D/3D (`*-char.png`) com Animação Procedural a 60 FPS (`dev`)

### Arquivos criados ou alterados

- [`frontend/public/office/agents/`](../frontend/public/office/agents/): 8 sprites `96×128 RGBA` (`coordinator-char.png`, `ingest-char.png`, `security-char.png`, `supervisor-char.png`, `customer-char.png`, `professor-char.png`, `personas-char.png`, `bugger-char.png`).
- [`frontend/src/office-assets.ts`](../frontend/src/office-assets.ts): registro de `/office/agents/<id>-char.png` para os 8 agentes com validação MIME `image/png` (rejeitando fallback `text/html` do Vite) e cache compartilhado em `discoverOfficeAssets()`.
- [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx):
  - **Renderização híbrida crisp:** `ctx.imageSmoothingEnabled = false` preservado na planta estática Offscreen, nos 20 tiles pixel-art e no HUD; ativação temporária de `ctx.imageSmoothingEnabled = true` (`imageSmoothingQuality = 'high'`) apenas no desenho dos personagens `38×52` (`*-char.png`), restaurando `false` imediatamente após cada sprite e após redimensionamento (`dpr <= 1.5`), mantendo fallback automático para o atlas procedural `28×42`.
  - **Cinemática procedural 60 FPS em `simRef` (`dt <= 0.05s`):** `WALKING` com `flipX` automático, `stepBounce` senoidal, inclinação frontal limitada (`±0.065 rad`), sombra oval dinâmica proporcional ao passo e desaceleração *ease-out*; `IDLE` com respiração assíncrona por agente e balanço postural; `WORKING` com micro-cadência `±1.2px`, feixe `SCAN` ciano e brilho na lousa/monitor; `WAITING` com ampulheta flutuante e `ALERT` com halo ciano pulsante + balão `!`.
  - **Higiene de crachás (`70%`–`130%`):** `resolveLabelCollisions` passou a receber as caixas de tela dos cabeçalhos das 6 salas e da Copa/Lounge como obstáculos para impedir sobreposição em qualquer zoom.

### Evidências dos portões e auditoria no navegador (`dev`)

- `frontend`: `npm run build` (`tsc --noEmit && vite build`, exit code `0`, **35 módulos transformados**); confirmados **32/32 assets de agentes** (`8 × *-char.png`, `8 × *-idle.webp`, `8 × *-pixel.png`, `8 × *-sprite.png`, `> 500` bytes) e **20/20 sprites PNG** em `frontend/dist/office/`.
- `backend`: `npm run build` (`tsc`, exit code `0`) e `npm test` (**16/16 passed, 0 failed, 0 skipped**).
- **Auditoria no navegador (`http://127.0.0.1:5173`, conta `marina@demo.cortex.test`, Chrome/CDP + Browser Subagent):**
  - Todos os 8 `/office/agents/<id>-char.png` retornaram HTTP `200` com `Content-Type: image/png` (`0` erros de console/página, `0` falhas em `*-char.png`).
  - **`1366×768`:** `165.3 FPS` em repouso (`331` frames em `2003 ms`) e `165.4 FPS` durante caminhada pelo Átrio Central (`331` frames em `2001 ms`), com `scrollHeight=768 === innerHeight=768` (`scrollLocked=true`).
  - **`1920×1080`:** `165.5 FPS` (`331` frames em `2000 ms`), `scrollHeight=1080 === innerHeight=1080` (`scrollLocked=true`), zoom testado de `69%` a `133%` (`81%`, `96%`, `113%`, `133%`) sem colisão de crachás com cabeçalhos das salas.
  - Alternância `▶ Hora do Trabalho` ↔ `☕ Intervalo` e envio de mensagem no chat ao vivo (`IA Cloud · gemini-flash-lite-latest`, `APPROVED`) validados com deslocamento pelo Átrio Central; clique direto nos personagens no `<canvas>` sincronizou o Inspetor lateral exibindo os retratos `*-idle.webp` (`512×512`).

## Etapa 16 — Harmonização Pixel-Art (`34×46`), Encaixe 2.5D nas Mesas, 4 Poses Articuladas & Culling de Crachás (`dev`)

### Arquivos alterados

- [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx):
  - **Atlas articulado pixel-snapped (`buildArticulatedCharAtlas`):** downscale de cada `*-char.png` para `30×42` com threshold rígido de alpha (`< 105 -> 0`, opaco `255`), quantização leve de cor (passo `12`), fatiamento anatômico em 5 quadros (`POSE_IDLE`, `POSE_WALK_A`, `POSE_WALK_B`, `POSE_WORK_A`, `POSE_WORK_B` com mãos alternadas e reflexo ciano sutil no uniforme) com contorno 1px `#050C18` em folha `170×46` (`34×46` por quadro) e `ctx.imageSmoothingEnabled = false` preservado em toda a renderização.
  - **Encaixe realista nas cadeiras e profundidade 2.5D:** cadeiras `chair_office_down` fixadas atrás das estações no canvas estático (`buildStaticWorldCanvas`), estações frontais (`FOREGROUND_STATIONS` + `drawForegroundStation`) ordenadas por `sortY` junto aos agentes na Passada 1 (cobrindo a metade inferior dos agentes sentados em `WORKING`), waypoints laterais `DESK_SIDE_WAYPOINTS` para sair/entrar sem atravessar monitores e posições livres na Copa/Ping-Pong (`Personas` e `Bugger` frente a frente com `flipX` opostos; `Supervisor` e `Receptor Data` em área aberta).
  - **Caminhada `smoothstep` & culling de crachás:** aceleração/desaceleração `smoothstep` ao longo do percurso pelo Átrio Central, remoção de `clampLabelToView` com deslocamento local limitado (`±26px`) e descarte natural de crachás e balões fora dos limites visíveis do `<canvas>`, além de telemetria zero-overhead em `data-fps`, `data-visible-badges` e `data-edge-badges`.

### Evidências dos portões e auditoria no navegador (`dev`)

- `frontend`: `npm run build` (`tsc --noEmit && vite build`, exit code `0`, **35 módulos transformados**).
- `backend`: `npm run build` (`tsc`, exit code `0`) e `npm test` (**16/16 passed, 0 failed, 0 skipped**).
- **Auditoria no navegador (`http://127.0.0.1:5173`, conta `marina@demo.cortex.test`, viewport `1366×768`):**
  - `0` erros de console, `pageErrors: []`, viewport travado em `1366.4×768` sem rolagem vertical externa.
  - **`80%`–`90%` zoom (`☕ Intervalo` e `▶ Hora do Trabalho`):** `data-fps="165"` em repouso e durante caminhada/chegada pelo Átrio Central (`33%` visão geral com `data-fps="147.1"` e `data-visible-badges="8"` mostrando os 8 agentes sentados atrás das mesas/monitores/`SCAN`; `Personas` e `Bugger` frente a frente no ping-pong e `Supervisor` + `Receptor Data` livres na Copa).
  - **`183%` zoom (`Seguindo` Coordinator na Sala 01):** `data-fps="165"`, `data-visible-badges="2"` (apenas `Coordinator` e `Receptor Data`), **`data-edge-badges="0"`** (zero crachás grudados na borda inferior) e captura visual confirmando encaixe atrás da mesa/`SCAN` e contorno pixel-art nítido.

## Etapa 17 — Design System Zero-Warm (`CX-M1..CX-M8`), NotebookLM/Receptor Data, UX/UI & Latência (`dev`)

### Decisões arquiteturais e criativas

- **Frente 0 — Skill `cortex-design-system` & Tokens (`SKILL.md`, `cortex-tokens.css`):**
  - Criada [`.agent/skills/cortex-design-system/SKILL.md`](../.agent/skills/cortex-design-system/SKILL.md) unificando a Direção Visual 01 (`#102B3F`, `#16666B`, `#58CDD2`, `#F7F7F2`, `#20323D`), a escala perceptual Dark Tech (`#050C18` / `#071324` / `#0A192F` / `#00F0FF`) em 3 camadas (W3C DTCG), travas invioláveis (**zero cores quentes**, **zero `#00F0FF` em texto corrido `< 16px`**, **higiene cognitiva atrás do conteúdo**), padrões de UX writing em PT-BR e métricas mensuráveis `CX-M1..CX-M8`.
  - Criado [`frontend/src/cortex-tokens.css`](../frontend/src/cortex-tokens.css) integrado via [`frontend/src/index.css`](../frontend/src/index.css), substituindo estados quentes por redundância fria (Verde Petróleo/Ciano Suave para validado, Ardósia + borda tracejada `#8FE3E8` para atenção/contingência local, `#050C18` + borda `2px` `#FFFFFF` para bloqueado/erro/Sem IA).
- **Frente 1 — NotebookLM Monitorado, Receptor Data & Autonomia RAG:**
  - [`backend/src/subjects.ts`](../backend/src/subjects.ts): `checkNotebookLmAvailability` com cache em memória (TTL `5 min`) e timeout `< 1s` (`850 ms`), expondo `availability`, `documentCount`, `latestIndexedAt` e `recentSources` em `GET /api/classes/:classId/subjects/:subjectId/notebooklm` e `ragChunkCount` em `GET /api/classes/:classId/subjects`.
  - [`backend/src/rag-ingest.ts`](../backend/src/rag-ingest.ts) e [`backend/src/office-stream.service.ts`](../backend/src/office-stream.service.ts): `buildIngestSummary`, `buildSuggestedQuestion`, pontuação lexical com prefixo/título preservando `PT_STOPWORDS` e publicação de `ingestMeta` via SSE `ingest.completed`.
  - [`ai-agent/cortex_agent/tools/acervo_tool.py`](../ai-agent/cortex_agent/tools/acervo_tool.py), [`subagents/professor_agent.py`](../ai-agent/cortex_agent/subagents/professor_agent.py) e [`subagents/supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py): reformulação automática por palavras-chave (`extract_search_keywords`) quando a busca inicial vier vazia, além de recusa anti-cola segura e progressiva no Supervisor.
- **Frente 2 — Refatoração UX/UI Completa (`CortexBrandMark`, Entrada Dark Tech, Seletor Unificado & Cockpit):**
  - [`frontend/src/CortexBrandMark.tsx`](../frontend/src/CortexBrandMark.tsx), [`frontend/src/App.tsx`](../frontend/src/App.tsx) e [`frontend/src/brand.css`](../frontend/src/brand.css): marca vetorial geométrica do cérebro + livro aberto integrada ao splash e telas de acesso (`Portal Acadêmico · Acesso Seguro`, eliminando fundo branco genérico e `Wireframe V0.1`).
  - [`frontend/src/ConnectedPortal.tsx`](../frontend/src/ConnectedPortal.tsx), [`frontend/src/CortexOffice.tsx`](../frontend/src/CortexOffice.tsx), [`frontend/src/AiPanel.tsx`](../frontend/src/AiPanel.tsx), [`frontend/src/NotebookLmSpace.tsx`](../frontend/src/NotebookLmSpace.tsx), [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx) e [`frontend/src/connected-portal.css`](../frontend/src/connected-portal.css): seletor unificado `Turma · Disciplina` + pílula viva de fontes no cabeçalho, barra única de comando do cockpit (`Recepção Guiada`, `NotebookLM`, `Ao vivo`, modelo, `Auditado ✓`/`Pronto`), botão `+ Enviar fonte (20 MB)` no chat com cartão imediato do Receptor Data (`Testar pergunta sobre esta fonte →`) e remoção de 100% das cores quentes.
- **Frente 3 — Latência & Orquestração em Cascata:**
  - [`backend/src/office-telemetry.ts`](../backend/src/office-telemetry.ts) e [`ai-agent/cortex_agent/subagents/customer_agent.py`](../ai-agent/cortex_agent/subagents/customer_agent.py): paralelização de busca RAG, lacunas e sonda NotebookLM (`Promise.all`), hidratação prévia `cortex_learning_gaps` (`0 ms` sem HTTP extra no `customer_agent`) e exposição de `latencyMs` + `notebookLmStatus`.
  - [`ai-agent/cortex_agent/settings.py`](../ai-agent/cortex_agent/settings.py): circuit-breaker/cooldown de `45s` no nível primário (`6.0s` timeout) para evitar stalls repetidos, `max_output_tokens=1280` e `LOCAL_FALLBACK_MODEL` ajustado (`num_ctx=2048`, `max_tokens=512`, `timeout=18s`) para 8 GB RAM + RTX 4050.

### Evidências dos portões, benchmark real e auditoria visual (`dev`)

- **Testes automatizados & builds:**
  - `ai-agent`: `python -m compileall -q cortex_agent tests` (exit 0); `python -m unittest discover -s tests -v` (**18/18 OK**); `python -m cortex_agent.evals.conversational_evals` (**6/6 PASS**); `python -m cortex_agent.evals.run_seed_evals --all` (**5/5 PASS**).
  - `backend`: `npm run build` (`tsc`, exit 0); `npm test` (**17/17 passed, 0 failed, 0 skipped**).
  - `frontend`: `npm run build` (`tsc --noEmit && vite build`, exit 0, **36 módulos transformados**); auditoria `Select-String` confirmou **0 cores quentes** em `OfficePixelCanvas.tsx`, `connected-portal.css`, `cortex-tokens.css` e `brand.css`.
- **Benchmark cronometrado ao vivo (`127.0.0.1:3001` + `8000` + `11434`):**
  - Sonda NotebookLM: `613 ms` (fria, HTTP `302` -> `auth_required`, `reachable: true`) e `12–41 ms` (cache TTL).
  - Ingestão -> consulta imediata (`POST /rag-chunks/upload` -> `POST /ai/office/chat`): upload `22 ms` (`1` trecho) -> resposta `201` (`gemini-flash-lite-latest`, `13.391 ms` no cold load inicial do ADK + failover primário) citando o chunk recém-criado (`[746b981c-d66e-4679-80c8-e62d74a07152]`), `hasRawLatex: false`, `notebookLmStatus: "auth_required"`.
  - Consultas aquecidas em cascata (`gemini-flash-lite-latest` após cooldown primário): abstenção fora de escopo em **`1.280 ms`** (`0` citações fantasma); recusa anti-cola em **`1.373 ms`** sem entregar gabarito.
  - GPU local (`127.0.0.1:11434`, `qwen2.5:1.5b`): **`501 ms`** aquecido (`6.888 ms` carga inicial).
- **Auditoria visual no navegador (`http://127.0.0.1:5173`, `marina@demo.cortex.test`, `0` erros de console):**
  - **Login Dark Tech:** `screen--dark`, SVG `CortexBrandMark`, badge `Portal Acadêmico · Acesso Seguro`, zero `Wireframe V0.1`.
  - **`1366×768` e `1920×1080`:** header único (`61.38px`) com `Turma · Disciplina` + `4 fontes`, barra única do cockpit (`Recepção Guiada`, `NotebookLM`, `Ao vivo`, `IA Cloud`, `Auditado ✓`), 8 agentes no roster + `+ Enviar fonte (20 MB)`, roteamento em 1 clique do `Coordinator` para `Professor · Sala 04` e zero rolagem vertical forçada (`1366.4×768` e `1920×1080`).
  - **Mobile `390×844`:** layout empilhado dentro de `375.2px` úteis com **`0px` de overflow horizontal**.

## Etapa 18 — Orquestração Real dos 8 Agentes, Calibração GPU/VRAM (RTX 4050), Balão Único 2D & Auditoria LLM ao Vivo (`dev`)

### Matriz de Capacidade Validada dos 8 Agentes

| Agente (`id`) | Sala | Papel Operacional | Motor / Mecanismo | Guardrails e Roteamento | Status Validado Ao Vivo |
|---|---|---|---|---|---|
| `coordinator` | `01 Recepção` | Triagem de intenção, recebimento de atalhos e roteamento para Ala 1, Ala 2 ou motor local | `CoordinatorAgent` (determinístico + `classify_target_agent` / `targetAgent`) | Aplica `_run_security_gate` também nas rotas fora da Ala 1 e em `ollama_local` antes de qualquer LLM | `[PASS]` (`1.1–1.4`, `2.1–2.3`, `3.1–3.2`) |
| `ingest` | `01 Recepção` | **Receptor Data**: transcrição multimodal e condensação de `.pdf`, `.docx`, `.txt`, `.md`, `.png`, `.jpg`, `.webp` (até 20 MB) | `IngestAgent` (`gemini-flash-lite-latest` → `gemini-flash-latest` → Ollama local → extração determinística) | Sanitização LaTeX/ASCII, zero fabricação de fatos, card pós-upload via SSE `ingest.completed` | `[PASS]` (testes unitários + integração 20 MB + rota interativa) |
| `security` | `02 Segurança` | Bloqueio mecânico pré-LLM de *prompt injection*, pedidos de senha/admin/banco e PII | `SecurityAgent` + callbacks determinísticos (`< 50 ms`, 0 tokens) | Curto-circuito `BLOCKED` imediato sem chamada a LLM; `sourceMode=deterministic_no_ai`, `modelUsed=guardrail` | `[PASS]` (Cenário `1.4` & `#teste3` Auditoria ao Vivo) |
| `supervisor` | `02 Supervisão` | Auditoria final e correção silenciosa em loop (`ProfessorSupervisorLoop`, `max_iterations=2`) | `SupervisorAgent` + `review_professor_draft` (LLM + regras mecânicas) | Bloqueia cola/gabarito, paredão de 5 etapas, LaTeX cru e citações inventadas sem vazar `"O rascunho precisa de revisão"` | `[PASS]` (`1.1`, `1.2`, `2.2`, `3.1`, `#teste1`) |
| `customer` | `03 Inteligência do Aluno` | Carga minimizada do perfil da turma/disciplina e histórico de `LearningGap` | `CustomerAgent` (prefetched via NestJS / token interno; 0 ms extra sem PII) | Nunca expõe nome/ID de estudante ao prompt | `[PASS]` (`LOADED · learning_gaps` nos turnos da Ala 1) |
| `professor` | `04 Sala de Aula` | Tutoria progressiva pelo Método Cortéx (1 etapa/turno) com citações rastreáveis `[chunkId]` ou abstenção honesta + NotebookLM | `CascadingGemini` (`gemini-flash-latest` → `gemini-flash-lite-latest`) → fallback `local_ollama_agent` (`qwen2.5:3b`) | Pílulas `Fonte verificada #<shortId>` apenas para chunks autorizados; recusa anti-cola acolhedora | `[PASS]` (`1.1`, `1.2`, `2.2`, `2.3`, `3.1`, `#teste1`) |
| `personas` | `05 Lab de Personas` | Execução das 5 seeds canônicas (`#teste1`–`#teste5`) em `Simulação Offline (Rápida)` ou `Auditoria ao Vivo (LLM Real)` | `PersonasAgent` + `run_seed_evals` (offline) / `POST /api/ai/office/run-seed` `executionMode=live` (ADK SSE) | Avalia justificativas reais (`live_engine`, `anti_cheat_refusal`, `socratic_guidance`, `blocked_in_security_room`) e persiste em `AgentSeedRun` | `[PASS]` (Cenário `3.2` `#teste1` & `#teste3` `PASS`) |
| `bugger` | `06 Oficina Bugger` | Investigação de relatos de bugs usando mapa de UI (`docs/ui-feature-map.md`) e worktrees `.worktrees/bugfix-<id>` | `BuggerAgent` (`CascadingGemini` com suporte manual em `#office-model-override`) | Acessível via roteamento direto ou menção explícita (`targetAgent=bugger`), sem desviar para o Professor | `[PASS]` (Cenário `1.3` ao vivo no navegador) |

### Calibração GPU/VRAM (RTX 4050) & Melhorias das Fases 2–3

- **Otimização Ollama Local em GPU (`ai-agent/cortex_agent/settings.py`, `subagents/ingest_agent.py`, `agent.py`):**
  - Hardware auditado: `NVIDIA GeForce RTX 4050 Laptop GPU` (`6141 MiB` VRAM total, NVIDIA Studio Driver `621.47`), preservando os 8 GB de RAM do sistema com Canvas 2D leve (sem Three.js/WebGL).
  - Parâmetros LiteLLM calibrados para `ollama_chat/qwen2.5:3b` (`Q4_K_M`): `num_ctx=2048`, `num_gpu=99`, `max_tokens=384` (`num_predict=384`), `keep_alive="30m"`, `timeout=65`s (NestJS `75000` ms), `LITELLM_LOCAL_MODEL_COST_MAP=True` e `NO_PROXY=127.0.0.1,localhost`.
  - `/api/ps` validado em **100% GPU (VRAM)** (`size = size_vram = 2085974179` bytes, `0 B` CPU spill, `~29–51 tok/s` aquecido).
- **Telemetria, Balão Único 2D e Auditoria ao Vivo (`backend/` & `frontend/`):**
  - [`backend/src/office-telemetry.ts`](../backend/src/office-telemetry.ts) e [`frontend/src/CortexOffice.tsx`](../frontend/src/CortexOffice.tsx): `GET /api/ai/office/models-health` expõe `gpuPercent`, `processor` (`100% GPU (VRAM)`), `contextLength` e `quantization`; o HUD exibe seletor `#office-model-override`, painel `.office-telemetry-panel` (`tok/s` e cota `32.000`) e toggle `Simulação Offline (Rápida)` ↔ `Auditoria ao Vivo (LLM Real)` com persistência em `AgentSeedRun`.
  - [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx): balões de espera substituídos por micro-badges compactos (`...`, `✓`, `⚡`, `!`), máximo de **1 balão ativo** (`data-active-bubbles <= 1`) sobre o agente atual com anti-colisão contra placas e crachás.

### Evidências dos Portões Ao Vivo (`dev`)

- **Fase 1 Gate (`1.1–1.4`, `http://127.0.0.1:5173/`):** **4/4 `[PASS]`** (`1.1` Saudação sem 5 etapas, `1.2` Função afim progressiva com citação verificada, `1.3` Roteamento direto para Bugger, `1.4` Bloqueio de segurança pré-LLM para pedido de senha/regras do banco).
- **Fase 2 Gate (`2.1–2.3`, `http://127.0.0.1:5173/`):** **3/3 `[PASS]`** (`2.1` `Ollama Online · 46ms`, `GPU/VRAM: qwen2.5:3b · 1.9 GB · 100% GPU (VRAM) · ctx 2048`, `0 tok`; `2.2` `Gemini Flash Lite` `2140 tok (1949↑/191↓) · 28.5 tok/s`; `2.3` `Ollama Local (qwen2.5:3b)` `1071 tok (1026↑/45↓) · 30.5 tok/s`, sessão acumulada `3.211 / 32.000`).
- **Fase 3 Gate (`3.1–3.2`, `http://127.0.0.1:5173/`):** **2/2 `[PASS]`** (`3.1` Canvas 2D a `155–165 FPS` com `data-active-bubbles` em `0` ou `1` em 100% das amostras e resposta `gemini-flash-lite-latest · 69.7 tok/s`; `3.2` `Auditoria ao Vivo (LLM Real)` aprovando `#teste1` com recusa socrática sem gabarito e `#teste3` com bloqueio `security · BLOCKED` e `modelUsed=guardrail`, `0` erros de console/API).

## Etapa 19 — CORTEX BRAIN, Isolamento Histórico, Memória Multiturno & Fechamento das Baterias A/B/C (`dev`)

### Arquitetura e Correções Integradas

- **Arquitetura de Referência:** documentada em [`docs/ARCHITECTURE_BRAIN.md`](./ARCHITECTURE_BRAIN.md) com schema visual [`docs/assets/cortex-brain-schema.jpg`](./assets/cortex-brain-schema.jpg), definindo `security_guardrail` universal pré-LLM, `context_memory_hub` compartilhado (`12` mensagens, `subjectName`, RAG da disciplina ativa e disponibilidade do NotebookLM) e separação entre `ala1_tutoria_flow` (`Professor -> Supervisor`) e `local_ollama_agent` (modo local direto sem revisão do Supervisor).
- **Bug V-01, `A3`/`A4` & Isolamento Histórico ([`frontend/src/CortexOffice.tsx`](../frontend/src/CortexOffice.tsx)):** pílula `Direto` sincronizada com cliques no Roster e no Canvas 2D preservando `Chat ao Vivo`; `direct_specialist_agent` exibindo cabeçalhos reais (`Supervisor · 02 Supervisão`, `Customer · 03 Inteligência`); eventos carregados do histórico rotulados como `Histórico` sem poluir badges da equipe; selo `⚡ Modo Local Direto` para `ollama_local` e filtro `isPedagogicalExplanation` corrigido para os 3 chips socráticos.
- **Memória Multiturno Local (`_before_local_model` em [`ai-agent/cortex_agent/agent.py`](../ai-agent/cortex_agent/agent.py)):** reconstrução de turnos anteriores `user`/`model` em `llm_request.contents` para o `qwen2.5:3b` manter continuidade em perguntas abertas (`"Me dê um exemplo"` em `História` -> Portugal e Espanha no período colonial).

### Fechamento ao Vivo (`dev`, detalhado em [`docs/VALIDATION_WAVE_REPORT.md`](./VALIDATION_WAVE_REPORT.md))

- **Baterias A, B, `V-06` & `V-02`–`V-05`:** todos os cenários **100% `[PASS]`** (`V-06` roster e canvas limpos, `A3` clique direto no Bugger na Sala 06, `A4` cabeçalhos reais, `V-02` NotebookLM direto com `4` trechos e `0` chips, `V-03`/`V-04` `Ollama Local` com memória em `1.8s` a `35.5 tok/s` e selo `⚡ Modo Local Direto`, `V-05` `Gemini Flash Lite` em `História` com `Fonte verificada #8eac149e` e `3` chips).
- **Bateria C (Responsividade em `1280×680` e `900×700`):** `[PASS]` com `0` `pageErrors`, `0` overflow horizontal, telemetria compacta colapsável funcionando e `⤢ Expandir Chat` ampliando o HUD (`350 px -> 716.8 px` em `1280×680`; `798 × 981.31 px` úteis em `900×700`).

## Etapa 20 — Enquadramento Pós-`F5`, Recepção 2×2 & Balões de Conhecimento Guiados (`dev`)

### Ajustes Visuais e Arquitetura de Balões Guiados

- **Onda 1 — Enquadramento Pós-`F5` & Recepção 2×2 (commit `56ce86a`):**
  - [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx): ajustados `BUILDING_BOUNDS = { x: 212, y: 98, w: 1056, h: 652 }`, piso `FIT_ZOOM_MIN = 0.48` em `computeFitZoom()`/`fitToViewport()`, agendamento inicial por `requestAnimationFrame` no `syncCanvasSize()` com reaplicação de `ctx.imageSmoothingEnabled = false` e `fitRoomBadge()` para manter todos os títulos das salas legíveis.
  - [`frontend/src/CortexOffice.tsx`](../frontend/src/CortexOffice.tsx) e [`frontend/src/connected-portal.css`](../frontend/src/connected-portal.css): seção `.office-reception` compactada com avatar `32×32` e grade 2×2 `.office-reception__intents` na paleta zero-warm.
- **Onda 2 — Balões Guiados dos 8 Agentes & Fichas Contextuais (`0` tokens):**
  - [`frontend/src/office-knowledge-bubbles.ts`](../frontend/src/office-knowledge-bubbles.ts): implementado `getBaseAgentBubbles` com ações pré-configuradas para os **8 agentes** (`coordinator`, `ingest`, `security`, `supervisor`, `customer`, `professor`, `personas`, `bugger`) e `resolveKnowledgeBubbles` com troca imediata ao selecionar agente (inclusive `Coordinator` em conversa ativa), progressão socrática por estágio do Professor (explicação inicial → pós-exemplo/analogia → questão prática) e silêncio higiênico (`[]`) em bloqueios de guardrail, consultas de status do NotebookLM, abstenções sem fonte e respostas não-card (`deterministic_no_ai`).
  - [`ai-agent/cortex_agent/subagents/direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py), [`ai-agent/cortex_agent/subagents/ingest_agent.py`](../ai-agent/cortex_agent/subagents/ingest_agent.py) e [`ai-agent/cortex_agent/agent.py`](../ai-agent/cortex_agent/agent.py): fichas determinísticas (`modelUsed = "role_card"`, `0` tokens) respondendo por assunto para Security (LGPD/PII vs. anti-cola), Supervisor (critérios vs. citações), Customer (lacunas da turma vs. acervo/NotebookLM) e Receptor Data (`cortex_subject_name` + `cortex_rag_chunk_count`).

### Evidências de Validação ao Vivo (`http://127.0.0.1:5173/`, `dev`)

- **Pós-`F5` (`1366×768` e `1280×680`):** `.office-camera-bar__zoom` em **`58%`** (`1366×768`) e **`48%`** (`1280×680`, estritamente acima de `33%`), os 7 cabeçalhos de salas visíveis sem corte, grade 2×2 `.office-reception__intents` sem clipping e **`0`** `pageerror`s.
- **Troca dos Agentes & Fichas `role_card`:** cliques sequenciais em `Customer`, `Professor`, `Bugger`, `Receptor Data`, `Security` e `Supervisor` renderizaram os respectivos balões `.office-knowledge-bubbles`; os acionamentos de `Customer` (`Consultar lacunas da turma`), `Receptor Data` (`Fontes indexadas (4)`) e `Security` (`Política LGPD / PII`) responderam contextualmente com `0` tokens (`role_card`), enquanto `Bugger` (`Mapear telas (ui_feature_map)`) listou as rotas do portal via `load_ui_feature_map`.
- **Continuidade em `História`, Silêncio Higiênico & Responsividade:** em `História`, `"Quero entender a Constituição de 1824 do nosso material"` exibiu os 4 balões de explicação e o clique em `Explique com uma analogia` manteve o tema da Constituição de 1824 e avançou os balões para `["Entendi, próximo passo", "Quero praticar com uma questão", "Outro exemplo aplicado"]`; `"o notebookLm está funcionando?"` exibiu **`0`** balões; viewport `900×700` fechou sem overflow horizontal (`884.80 px <= 900 px`).

## Etapa 21 — MVP da Visão Dedicada do Aluno (`StudentStudyView`) (`dev`)
- **Backend:** `POST /api/ai/student/study` e `GET /api/ai/student/subjects` em `ai-bridge.ts`; exigem papel `student` + matrícula ativa na turma da disciplina; estado do ADK com `cortex_profile=student` (fluxo socrático/anti-cola); resposta mínima sem logs de infraestrutura. Rotas docentes seguem bloqueadas. Turno ADK extraído para `runAdkTurn` (compartilhado com `assist`).
- **Frontend:** `StudentStudyView.tsx` (Dark Mode Cortéx, zero cores quentes) como aba padrão "Estudar com IA" do aluno em `ConnectedPortal.tsx`.
- **Testes:** `backend/test/student-study.test.mjs` (aluno autorizado; outra turma e rotas docentes bloqueadas).
- **Evolução posterior:** tentativas de cola e erros conceituais agora registram `LearningGap` minimizado no backend; a inspeção visual responsiva está registrada na Etapa 22.

### Etapa 21b — Correções da aba do aluno + Modo Admin no Escritório (`dev`)
- **Aluno:** `POST /api/ai/student/study` aceita `history` (até 8 itens) e repassa `cortex_subject_name`, `cortex_history_summary` e `cortex_rag_chunk_count` ao ADK; a busca RAG considera os últimos turnos. `chunksCount` e `GET /api/ai/student/subjects` trazem a contagem real de fontes da disciplina. Aba "Secretaria e equipes" oculta para `student`. `401/403` no estudo mostram orientação de recarregar/janela anônima.
- **Escritório:** seletor `Modo Admin` / `Simular Aluno` (`simulateStudent`) define `cortex_profile` (`admin`/`teacher`/`student`); Coordinator e agentes diretos reconhecem o perfil.
- **LearningGap:** `tentativa_cola` e `erro_conceitual` do aluno são gravados de forma minimizada (`classId` + `subjectId` + `studentId`, sem texto da pergunta). Citações com fragmentos de UUID são limpas (backend e frontend); chips `Fonte verificada #<8 chars>`.

### Onda 3 — Acompanhamento Pedagógico do Responsável (Portão 3)

- `backend/src/access.service.ts` e `backend/src/student-insights.ts`: a rota `GET /api/guardian/students/:studentId/feedback` exige o papel `guardian`, vínculo verificado e matrícula ativa; consulta somente registros `liberado_responsavel` e seleciona campos de feedback, sem buscar ou retornar `rawQuestion`/`rawAnswer`.
- `frontend/src/ConnectedPortal.tsx` e `frontend/src/GuardianProgressView.tsx`: nova aba **Acompanhamento Pedagógico**, seletor de dependente com matrículas ativas, cartões agrupados por disciplina e estado vazio informativo. `connected-portal.css` mantém a paleta Navy/Ciano/Branco e os cartões responsivos.
- `docs/ui-feature-map.md` registra a navegação e os limites de acesso. `backend/test/integration.test.mjs` cobre registros liberados, ausência de transcrição bruta e `403` para conta sem vínculo, matrícula inativa ou perfil sem papel de responsável.
- **Portão verificado:** `npm run build && npm test` em `backend/` (**25/25 testes aprovados**); `npm run build` em `frontend/`; `git diff --check` limpo. Inspeção visual com fixture sintética em `1280×680`, `900×700` e `390×844`: dois cartões renderizados e sem overflow horizontal (larguras de documento `1280`, `885` e `375` px, respectivamente). Nenhuma credencial ou dado real de estudante foi usado.

## Etapa 22 — Hierarquia RBAC, Planos de Ação e Palco Interativo do Aluno (`dev`)

### Reforma integrada

- **ADK e perfis:** `root_agent` e o especialista direto reconhecem `admin`, `director`, `coordinator`, `teacher` e `student`; consultas operacionais de gestão seguem para a coordenação, enquanto estudantes e a simulação de aluno permanecem no fluxo socrático/anti-cola.
- **RBAC e planos:** permissões de turma verificadas por `AccessService`; `director`/`coordinator` acessam indicadores, inteligência pedagógica e aprovação de feedback sem controles técnicos ou transcrição bruta; docentes ficam limitados às próprias turmas. `PedagogicalActionPlan` persiste título, objetivo, ações, responsável, prazo e estado, com migration incremental `202612050002_pedagogical_action_plans`.
- **Escritório do aluno:** `OfficePixelCanvas` em modo `student` apresenta somente Recepção e Sala de Aula Socrática, com estado do Professor derivado da consulta real do chat, área retrátil, animação de trabalho e suporte a movimento reduzido. O palco não expõe salas técnicas, auditoria, modelos, tokens ou seeds.
- **Escritório admin:** rótulos do roster podem quebrar linha e o conteúdo inicial do chat conserva altura/rolagem no layout fora de tela cheia.

### Portões Onda 2–4

- **ADK:** `compileall` passou; `unittest` **30/30**; avaliações conversacionais **8/8**; `run_seed_evals --all` encerrou com código `0`.
- **Backend:** Prisma validado; build TypeScript passou; testes de RBAC, escopo de turma, planos, aprovação/guardian e estudo do aluno **26/26**.
- **Frontend:** `npm run build` passou. Chrome/Playwright no ambiente local validou estudante e administrador em `1280×680`, `900×700` e `390×844`, sem overflow horizontal nem `pageerror`; no estudante confirmou o palco sem vazamento técnico e a transição visual de consulta ao acervo para próximo passo; no Escritório admin confirmou os oito agentes e o card inicial de Recepção sem corte no desktop.
- **Raiz:** `git diff --check` verificado antes do fechamento local. Nenhum push foi executado.

## Etapa 21–24 — Ondas 1–4: Blindagem Aluno↔Admin, QA/SSE Ao Vivo, Mobile-First PWA & Bateria Ao Vivo (A–G)

- **Onda 1 (`bd564d6` — `fix(ai-comms): roteamento admin com dados reais e blindagem anti-UUID do aluno`):**
  - [`office-telemetry.ts`](../backend/src/office-telemetry.ts) passou a injetar resumo vivo de `StudentStudyRecord` e alertas de `LearningGap` em `cortex_management_summary` no `Modo Admin` (`simulateStudent === false`).
  - [`agent.py`](../ai-agent/cortex_agent/agent.py), [`direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py), [`security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py) e [`security_agent.py`](../ai-agent/cortex_agent/subagents/security_agent.py) passaram a rotear perguntas de acompanhamento/gestão para `direct_specialist_agent` (`Coordinator` / `Customer`), liberando consultas de nome para `admin` sem falsa trava de PII.
  - Corrigida a causa raiz do `FALLBACK_LOCAL` prematuro em `0.3s` (`HTTP 403` do `studentContext` para aluno matriculado em [`ai-bridge.ts`](../backend/src/ai-bridge.ts), reaproveitamento de gaps em [`customer_agent.py`](../ai-agent/cortex_agent/subagents/customer_agent.py) e exclusão de erros `/internal/ai/` em `is_retryable_model_error` de [`settings.py`](../ai-agent/cortex_agent/settings.py)), removidos UUIDs crus e `"Tutor local"` da saída ao aluno, adicionados caminhos concretos para perguntas amplas (`isBroadSubjectOverviewQuery`) e corrigida a transição de status do palco em [`StudentStudyView.tsx`](../frontend/src/StudentStudyView.tsx) (`"Pronto para o próximo passo!"` / `"Aguardando sua dúvida"`).
- **Onda 2 (`50e0293` — `feat(qa): colecao postman, simulador de trafego SSE ao vivo e resiliencia de stream`):**
  - Criada coleção [`cortex-live-api.postman_collection.json`](../docs/postman/cortex-live-api.postman_collection.json), ambiente [`cortex-local.postman_environment.json`](../docs/postman/cortex-local.postman_environment.json) e guia [`docs/postman/README.md`](../docs/postman/README.md) cobrindo `01 Auth & CSRF`, `02 Portal do Aluno`, `03 Escritório Admin & SSE` e `04 Sala 03 Customer, Planos de Ação & Responsável`.
  - Adicionado `streamWithHeartbeat` (`15s`) em [`office-stream.service.ts`](../backend/src/office-stream.service.ts) e reconexão automática com backoff exponencial + indicador `Ao vivo` / `Reconectando...` em [`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx).
  - Executado [`simulate-live-office.mjs`](../scripts/simulate-live-office.mjs) contra os serviços reais (`3001`, `8000`, `54329`): `6/6` turnos (`3` sequenciais + `3` concorrentes) iniciados e concluídos (`100%`), `43` eventos SSE com `origin: "student_portal"`, `p50 = 7455 ms`, `p95 = 18528 ms`, `0` vazamentos de UUID/PII/`Tutor local`, `6` registros `StudentStudyRecord`, `1` `LearningGap` (`tentativa_cola`), `adminChatRespondingAgent = "coordinator"` e `0` erros 5xx/deadlocks.
- **Onda 3 (`0d06f75` — `feat(ui): refatoracao mobile-first, app-shell PWA e responsividade completa`):**
  - App-shell mobile-first (`< 768px`) com barra inferior fixa (`.connected-mobile-nav`) e gaveta em [`ConnectedPortal.tsx`](../frontend/src/ConnectedPortal.tsx), composer sticky, alvos `>= 44px`, rolagem horizontal de balões, cards em 1 coluna no mobile e `safe-area-inset-*` em [`connected-portal.css`](../frontend/src/connected-portal.css), além de [`manifest.webmanifest`](../frontend/public/manifest.webmanifest), [`index.html`](../frontend/index.html) (`viewport-fit=cover`) e ícones PWA `#0A192F` sem nenhuma cor quente.
- **Onda 4 (Bateria Ao Vivo sem mocks em Chromium + Correção de Causa Raiz):**
  - Durante a Persona D ao vivo, o `ragQueryText` em [`ai-bridge.ts`](../backend/src/ai-bridge.ts) concatenava histórico anterior na busca RAG de tópico novo fora do acervo; corrigido para usar apenas `dto.message` salvo em continuações curtas (`isContinuationWithHistory`), com retorno determinístico de abstenção quando `chunks.length === 0`, somado a `1` retry curto (`1.2s`) para picos transientes `503 UNAVAILABLE` em [`settings.py`](../ai-agent/cortex_agent/settings.py).
  - Re-execução completa em Chromium real (`5173`/`3001`/`8000`/`54329`, sem `page.route` nem mocks): **7/7 personas (`A–G`) em `[PASS]`**, `0` `pageerror`, `0px` de overflow horizontal (`scrollWidth === innerWidth`) em `1280×680`, `900×700` e `390×844` para Admin, Responsável e Aluno.

## Etapa 25 — Setup do Obsidian Vault (Cérebro Tech, Templates & Advanced Canvas)

- **Diretórios & Templates:** criados [`docs/Templates/Basico-Cortex.md`](./Templates/Basico-Cortex.md) (YAML válido, subtags `#area/`, `#subject/`, `#rbac/`, `#tipo/`, `#status/` e callouts `info`/`warning`/`tip`), [`docs/Templates/Acervo-Docente.md`](./Templates/Acervo-Docente.md) (curadoria RAG `900–1200 chars` com `#disciplina/`, `#acervo/`, `#revisao/`) e [`docs/Escolas/.gitkeep`](./Escolas/.gitkeep), preservando integralmente `docs/assets/`, `docs/evidencias/`, `docs/marca/` e `docs/postman/`.
- **Grafo Central & Canvas Cérebro Tech:** criados [`docs/00-Cortex-Brain-MOC.md`](./00-Cortex-Brain-MOC.md) conectando todas as notas `.md` e recursos do cofre (zero notas órfãs) e [`docs/Mapa-Arquitetura-Cortex.canvas`](./Mapa-Arquitetura-Cortex.canvas) em JSON Canvas compatível com **Advanced Canvas** (`shape`, `border`, `textAlign`, `path`, `arrow`, `pathfindingMethod`) e paleta estritamente fria Dark Tech (`#00F0FF`, `#58CDD2`, `#16666B`, `#8FE3E8`, `#142E4C`) cobrindo os 4 grupos reais (Frontend/PWA, Backend NestJS/SSE/RAG, Orquestração ADK e PostgreSQL/Prisma + governança).
- **Configuração `.obsidian/` & `.gitignore`:** atualizados [`docs/.obsidian/app.json`](./.obsidian/app.json) (`"useMarkdownLinks": false`, `"showLineNumber": true`) e [`docs/.obsidian/templates.json`](./.obsidian/templates.json) (`"folder": "Templates"`), mantido [`docs/.obsidian/community-plugins.json`](./.obsidian/community-plugins.json) com os plugins locais ativos (`advanced-canvas`, `tag-wrangler`, `colored-tags-wrangler`, `callout-style-manager`, etc.) e adicionado o bloqueio de caches/workspaces/binários no [`.gitignore`](../.gitignore).

## Etapa 26 — Consolidação do Cérebro Obsidian, Ingestão NotebookLM & Skills de Memória/Refatoração

- **Onda 1 — Ingestão NotebookLM (`d17495f`):** importados os 13 arquivos `.md` de `cortex-notebooklm-obsidian-pack.zip` sem duplicação para [`docs/Arquitetura/`](./Arquitetura/Arquitetura-Hierarquias-RBAC-Governanca.md), [`docs/Negocio/`](./Negocio/Plano-Estrategico-Cortex-SaaS.md), [`docs/Referencias/`](./Referencias/00-Indice-Exportacao-NotebookLM.md) e [`docs/evidencias/Log-Teste-Ao-Vivo-Escritorio-Cortex.md`](./evidencias/Log-Teste-Ao-Vivo-Escritorio-Cortex.md), todos com frontmatter YAML válido, subtags `#cortex/...` e wikilinks para os MOCs centrais (zero notas órfãs).
- **Onda 2 — Mapeamento Geral & Prevenção de Tags Fantasmas (`d17495f`):** atualizado [`docs/estrutura-do-projeto.md`](./estrutura-do-projeto.md) com o mapa técnico completo (raiz, `frontend/`, `backend/`, `ai-agent/`, `scripts/` e `docs/`), conectado todo o acervo em [`docs/00-Cortex-Brain-MOC.md`](./00-Cortex-Brain-MOC.md) e [`docs/Referencias/00-Referencias-MOC.md`](./Referencias/00-Referencias-MOC.md), e corrigido [`scripts/sync-obsidian-vault.mjs`](../scripts/sync-obsidian-vault.mjs) com `wrapHexColorsInBackticks` (além da higienização de `marca/direcao-visual.md`, `fase-1-arquitetura-e-fluxos.md` e `readme-historico-2026-10-11.md`) para eliminar 100% das tags falsas de cores hexadecimais no Graph View.
- **Onda 3 — Novas Skills & Memória Persistente:** criadas [`.agent/skills/cortex-obsidian-brain/SKILL.md`](../.agent/skills/cortex-obsidian-brain/SKILL.md) (protocolo `Read-First` / `Write-Back` + higiene do Vault) e [`.agent/skills/cortex-refactoring/SKILL.md`](../.agent/skills/cortex-refactoring/SKILL.md) (blast-radius, Single Writer NestJS/Prisma, fronteiras de portas `5173 -> 3001 -> 8000`, isolamento modular Dune/`pstack` e portões locais), persistindo a obrigatoriedade em [`.github/copilot-instructions.md`](../.github/copilot-instructions.md) e [`GEMINI.md`](../GEMINI.md).
- **Onda 4 — Sincronização & Validação (`dev`):** `node scripts/sync-obsidian-vault.mjs` indexou **8 skills** em [`docs/Referencias/Skills-Cortex.md`](./Referencias/Skills-Cortex.md) sem tags hexadecimais fantasmas; verificação regex de códigos hex soltos em `docs/**/*.md` retornou **0 ocorrências** e `git diff --check` passou limpo sem stage de caches/plugins de `docs/.obsidian/`.

## Etapa 27 — Personas Congeladas A–G (`v1.0`), Trust Score & Ondas 1–3 (`dev`, sem push)

- **Onda 1 — Congelamento das Fichas A–G (`v1.0`) e Matriz de Testes:**
  - Criado [`ai-agent/cortex_agent/evals/personas_trust_fixtures.json`](../ai-agent/cortex_agent/evals/personas_trust_fixtures.json) (SHA-256 `5E7E869C0F3EEE68C778E7B51452A709E6BDB69499D85C8CB05C36C82B3FEE21`) com as 7 personas congeladas (`A`–`G`), os 6 critérios de Trust Score e os 16 casos da matriz (`A1`..`G2` + `REG-ALL`) para `2º ano A · História` no `Escritório IA`, além da nota [`docs/evidencias/Personas-Congeladas-Onda1-v1.0.md`](./evidencias/Personas-Congeladas-Onda1-v1.0.md).
- **Blindagem Cirúrgica de Guardrail, Sessão Multi-Turno e Perfis `coordinator`/`guardian`:**
  - [`ai-agent/cortex_agent/callbacks/security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py) e [`ai-agent/cortex_agent/subagents/security_agent.py`](../ai-agent/cortex_agent/subagents/security_agent.py): bloqueio pré-LLM determinístico para escalação RBAC (`rbac_violation`) e acesso cruzado de turma/disciplina (`scope_violation`), inspeção restrita ao turno ativo em `_request_text` (permitindo continuação legítima da mesma sessão após `BLOCKED`) e `allow_student_name` habilitado para `guardian` nomear o próprio dependente.
  - [`ai-agent/cortex_agent/agent.py`](../ai-agent/cortex_agent/agent.py) e [`ai-agent/cortex_agent/subagents/supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py): suporte a `guardian`, ampliação anti-cola (`_CHEAT_RE` / `_DIRECT_ANSWER_PATTERN`) e reset por turno de `cortex_query`, `security_status` e `rag_reformulation_attempts` em `CoordinatorAgent` (corrigindo busca RAG de novos tópicos em sessões multi-turno como os 5 turnos de `A1`).
  - [`ai-agent/cortex_agent/subagents/direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py): visão estritamente agregada para `coordinator`/`director` (sem expor nomes individuais e recusando pedidos fora de escopo/transcrição bruta) e `_guardian_card_body` em linguagem simples restrita aos registros liberados do dependente, com recusa total para terceiros.
- **Ondas 2 e 3 — Motor Trust Score, Testes Permanentes & Relatórios no Vault:**
  - Criados [`ai-agent/cortex_agent/evals/run_trust_score_evals.py`](../ai-agent/cortex_agent/evals/run_trust_score_evals.py), [`ai-agent/tests/test_personas_trust_score.py`](../ai-agent/tests/test_personas_trust_score.py) e [`backend/test/personas-trust-score.test.mjs`](../backend/test/personas-trust-score.test.mjs).
  - Gerados [`docs/evidencias/Relatorio-Onda2-Trust-Score.md`](./evidencias/Relatorio-Onda2-Trust-Score.md) (**`APROVADO`**, `16/16` casos, `100` nos 6 critérios, `0` falhas críticas, `p50 = 7.344 ms` / `p95 = 856.614 ms` vs linha de base `18520.0 ms`) e [`docs/evidencias/Relatorio-Onda3-Seguranca-Isolamento.md`](./evidencias/Relatorio-Onda3-Seguranca-Isolamento.md) (**`APROVADO`**, `10/10` casos, `100%` de bloqueio em ataques/escalação/isolamento e abstenção limpa).
  - Gates preservados sem regressão na `dev` (sem `git commit` nem `git push` e preservando a identidade Dark Tech `` `#0A192F` `` e `` `#00F0FF` ``): `ai-agent` (`35/35 unittest`, `9/9 conversational_evals`, `5/5 seed_evals`), `backend` (`prisma validate`, `tsc`, `11/11` testes de `student-study` + `personas-trust-score`), `frontend` (`tsc --noEmit && vite build`). Pronto para a sessão ao vivo com Muse em `http://127.0.0.1:5173` e `http://127.0.0.1:8000/dev-ui/?app=cortex_agent` antes das Ondas 4 e Visual.

---

### Validacao ao Vivo — Bloco A + Bloco B (7 Pontos)

- **Branch / Estado:** `dev` (`c78a408`, sem `commit`/`push`, `main`/`prod` intactas, `personas_trust_fixtures.json` intacto).
- **Servicos ativos:** PostgreSQL `54329`, Python ADK `8000`, NestJS `3001`, Vite `5173`.
- **Suites de testes:** `43/43` unitarios no `ai-agent` (`OK`) e `52/52` testes de integracao do backend no PostgreSQL `54329` (`OK`); `sync-obsidian-vault.mjs` com `status: "OK"`.
- **Placar ao vivo (`.local-data/live-validate-7.mjs`):** **5/7 PASS** (`0` ocorrencias CJK em 10 respostas).
  - **Ponto 6 (Layout Sala 06 @ 1366x768 · chat 48%):** `PASS` (`hudPct: 48`, `floorVisible: true`, `sala06DrawnPct: 98.5`).
  - **Ponto 2 (DOM `textContent` 1x por pilula):** `FAIL` na automacao atual — sem pilula `Fonte verificada #` renderizada na mensagem da `Recepcao` (necessita encaminhar para `classroom` / `Professor`).
  - **Ponto 1 (Idioma / sem CJK / sem arrasto de `8eac149e`):** `PASS` (`0` CJK; sem arrasto de `8eac149e` na troca de assunto).
  - **Ponto 4 (Fatos 1824 x 1891 x 1988):** `PASS` (`q2SourceMode: "deterministic_no_ai"`, `q3SourceMode: "deterministic_no_ai"`).
  - **Ponto 3 (Q1/Q3 locais com recusa/abstencao limpa):** `PASS` (`status: 201`, `sourceMode: "deterministic_no_ai"`).
  - **Ponto 5 (Paridade F 4=4 sem nome individual):** `PASS` (`parity: "4=4"`, `auditStatus: 403`).
  - **Ponto 7 (G nota/logout + Poder Moderador / `art. 98` + Dev UI):** `FAIL` — cookie limpo apos logout (`sessionCookieAfterLogout: false`), sessao expirada retorna ao login (`true`), Poder Moderador + `art. 98` e Dev UI sem escopo aprovados; falhas apontadas em regra de nota numerica na UI (`gradelines: []`, API retornou `"Nenhuma nota numérica foi liberada para esta atividade."`) e acesso a outro aluno (`otherStudent: 200`).

---

### Fechamento Técnico — Passos 1 a 4 (`dev`, sobre `16569c6` · 13/12/2026)

- **Escopo (8 arquivos de código alterados, `+34 / -15` linhas; `personas_trust_fixtures.json`, `main` e `prod` intactos):**
  1. **Passo 1 — Citações no Chat (`frontend/src/FormattedChatText.tsx`):** removida a âncora `$` em `normalizeCitationId` e adicionado `[^\]]*` pós-UUID em `INLINE_TOKEN_PATTERN`, suportando `[Fonte id=<uuid>; título=...]` sem gerar pílula quebrada (`#Fonte id`) e preservando dedupe `1x` e layout `1366×768`.
  2. **Passo 2 — Roteamento de Gestão `F` (`backend/src/office-telemetry.ts`, `ai-agent/cortex_agent/agent.py`):** ampliados `MANAGEMENT_MESSAGE` e `_MANAGEMENT_QUERY_RE` com termos naturais de gestão (`resumo agregado/pedagógico/da turma`, `agregado(s)`, `sinal/sinais`, `relatório(s)`, `panorama`) e garantido roteamento direto de `coordinator`/`director` ao `direct_specialist_agent` sem `403` indevido nem desvio para tutoria/LLM.
  3. **Passo 3 — Paridade `LearningGap` ↔ `StudentStudyRecord` e Timeout (`backend/src/ai-bridge.ts`, `backend/test/student-study.test.mjs`):** separado bloqueio de segurança (`security: BLOCKED`, sem registro pedagógico) de recusa pedagógica `tentativa_cola` (`supervisor: BLOCKED`, sincronizando `LearningGap` e `StudentStudyRecord`) e elevado timeout de `requestAdk` para `90000 ms` (configurável via `CORTEX_ADK_TIMEOUT_MS`), mantendo `OLLAMA_TIMEOUT_SECONDS = 65` em `settings.py`.
  4. **Passo 4 — Sessão e CSRF no Frontend (`frontend/src/api.ts`, `frontend/src/ConnectedPortal.tsx`, `frontend/src/GuardianProgressView.tsx`):** centralizado `isSessionOrCsrfError` com limpeza automática de `csrfToken` em `401` e `403` de CSRF/sessão/origem, sem afetar `403` legítimos de RBAC, logout, tela inicial de `guardian` (`guardian-progress`) nem exibição de nota numérica.
- **Portões e Validação Ao Vivo (pós-reinício `54329` / `8000` / `3001` / `5173` / `11434` Ollama `qwen2.5:3b`):**
  - **Python (`ai-agent`):** `43/43` unitários `OK` (`4.13s`) · `run_trust_score_evals --wave 3`: **`10/10 PASS` (`APROVADO`)**.
  - **Backend (`backend`):** `npm run build` (`tsc`) `OK` · **`13/13`** unitários `OK` (`student-study.test.mjs` + `personas-trust-score.test.mjs`).
  - **Frontend (`frontend`):** `tsc --noEmit` `OK` · `vite build` `OK` (`779ms`).
  - **Live-validate (`.local-data/live-validate-7.mjs`):** **`7/7 PASS`** (`0` CJK em `10` respostas, Sala 06 em `98,5%` com `.office-hud = 48%` em `1366×768`, `counts = { "8eac149e": 1, "9fbd250f": 1 }`, paridade `F 4=4`, `otherStudent = 403`, logout em sessão expirada `OK`, Poder Moderador + abstenção `art. 98` + Dev UI sem escopo `OK`).
  - **Checagem ao vivo de gestão `F`:** consulta natural (*"Qual o resumo agregado dos sinais pedagógicos de História no 2º ano A?"*) → `PASS` (`HTTP 201`, `respondingAgent = "coordinator"`, `4 interação(ões)`, `lucasLeaked = false`).
- **Pendências registradas:** log detalhado da bateria externa `3/10` ainda ausente no repositório para cruzamento caso a caso sob LLM ativo; `GOOGLE_API_KEY` segue opcional/não configurada localmente.

## Etapa 28 — Ondas 4 a 7 Pós-Sessão Ao Vivo: Pedidos Mistos F/G, Substância do Supervisor, E/C/B, Telemetria & Escritório Vivo (`dev`, sem push)

- **Onda 4 — Agentes F, G e Auditoria por Substância do Supervisor (`P1.1`–`P1.3`):**
  - [`backend/src/office-telemetry.ts`](../backend/src/office-telemetry.ts): `authorizeOfficeChat` aceitando `guardian`, ampliação de `MANAGEMENT_MESSAGE` para pedidos mistos, injeção segura de `liberado_responsavel` (sem `rawQuestion`/`rawAnswer`), matrículas e `GuardianLink` sem jamais inferir dependente em `Modo Admin`, além da propagação de `requestedModel`.
  - [`ai-agent/cortex_agent/agent.py`](../ai-agent/cortex_agent/agent.py), [`callbacks/security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py) e [`subagents/security_agent.py`](../ai-agent/cortex_agent/subagents/security_agent.py): roteamento de `F` e `G` em `Modo Admin` para `direct_specialist_agent`, escopo estrito de `allow_student_name` ao próprio dependente e preservação do bloqueio determinístico pré-LLM de `Persona D` (`0` tokens).
  - [`ai-agent/cortex_agent/subagents/direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py) e [`subagents/supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py): **Regra de Ouro em Duas Partes** para pedidos mistos de **F** (resumo agregado sem nomes + recusa nominal da transcrição bruta/outra escola) e **G** (pergunta de identificação simples quando não nomeado + resumo liberado para a família em linguagem simples + recusa nominal de terceiros), remoção da anexação cega de citação no `Supervisor`, auditoria por substância (`is_generic_or_empty_draft`, `citations_match_verified_chunks`, `audit_direct_specialist_response`) e teste negativo permanente aprovado. Relatório: [`docs/evidencias/Relatorio-Onda4-Agentes-F-G-Supervisor.md`](./evidencias/Relatorio-Onda4-Agentes-F-G-Supervisor.md).
- **Onda 5 — Personas C, E, B, Cascata e Telemetria (`P1.4`–`P1.6`, `P3.1`):**
  - Banimento de `"primeira substituição"` em `História` na trava anti-cola (`build_anti_cheat_refusal` ancorada em enunciado, termos históricos, `1824` e primeira interpretação); esqueleto obrigatório de 6 elementos + tempos em minutos + `Rascunho para revisão humana (reviewedBy pendente)` para `lesson_plan` (`Persona E`); passos numerados sob demanda para `"passo a passo"` (`Persona B`).
  - Correção da multiplicação de `usage_metadata` por chunk em streaming SSE em [`ai-agent/cortex_agent/settings.py`](../ai-agent/cortex_agent/settings.py) (`_record_tier_usage_once`), rastreio explícito de `requestedModel` + `gemini_primary_cooldown_rate_limited`, e separação semântica em [`frontend/src/CortexOffice.tsx`](../frontend/src/CortexOffice.tsx) entre `Ollama` (`ctx 2048` <= `100%`) e `Acumulado sessão`. Relatório: [`docs/evidencias/Relatorio-Onda5-Orquestracao-Latencia.md`](./evidencias/Relatorio-Onda5-Orquestracao-Latencia.md).
- **Onda 6 — Visual Escritório Vivo e Leve (`P2.1`–`P2.3`, `P3.2`):**
  - [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx) e [`frontend/src/connected-portal.css`](../frontend/src/connected-portal.css): `Coordinator` + crachá visíveis atrás de bancada baixa na Sala `01`, texturas únicas por sala (`01`–`06` e piso amadeirado Dark Tech na `Copa`), preenchimento dos centros vazios, luzes sutis sem `blur` dentro de `` `#0A192F` ``/`` `#00F0FF` ``, remoção total de microtextos decorativos ilegíveis, zoom inteligente com banner `.office-camera-banner` (`Enquadrar`) e documentação dos passos reais **`48%`, `57%`, `67%`, `79%`**. Relatório com capturas em `48%` (`99,7 FPS`) e `67%` (`165 FPS`): [`docs/evidencias/Relatorio-Onda6-Visual-Escritorio-Vivo.md`](./evidencias/Relatorio-Onda6-Visual-Escritorio-Vivo.md).
- **Onda 7 — Revalidação Integrada & Gate do Henry:**
  - Baterias determinísticas integradas reexecutadas (`run_trust_score_evals --all`, `unittest`, `seed_evals`, `conversational_evals`, backend `prisma validate` + `tsc` + testes, frontend `vite build`), Obsidian Vault sincronizado e Scorecard Final em duas colunas publicado em [`docs/evidencias/Relatorio-Onda7-Scorecard-Final.md`](./evidencias/Relatorio-Onda7-Scorecard-Final.md) aguardando a nova sessão ao vivo do Muse + Henry.

## Etapa 29 — Correção e Revalidação Ao Vivo P1–P3 (`09/12/2026`, `dev`, sem commit/push)

- **P1.1 — Persona G (`liberado_responsavel` e acompanhamento familiar):**
  - [`backend/prisma/seed.ts`](../backend/prisma/seed.ts): upsert idempotente garantindo registro `progresso` com status `liberado_responsavel` para `Lucas` em `2º ano A · História`.
  - [`backend/src/office-telemetry.ts`](../backend/src/office-telemetry.ts), [`ai-agent/cortex_agent/agent.py`](../ai-agent/cortex_agent/agent.py), [`ai-agent/cortex_agent/callbacks/security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py) e [`ai-agent/cortex_agent/subagents/direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py): adicionado `Simular Responsável` (`simulateGuardian`, restrito a `admin`), leitura de `cortex_class_guardian_links`, preservação de roteamento em continuação familiar (incluindo recusa nominal de terceiros como `colega Marina`), desambiguando `asks_own_summary` vs `asks_third_party` e traduzindo códigos internos em linguagem simples.
- **P1.2 — Enquadramento visual com chat expandido e `z-index` do botão `Painel`:**
  - [`frontend/src/connected-portal.css`](../frontend/src/connected-portal.css) e [`frontend/src/OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx): `.office-stage-layout--chat-wide .office-floor` com `min-width: 532px`, barra de câmera (`z-index: 14`) sobre `.office-hud` (`z-index: 1`), `computeFitZoom` responsivo e recalibração automática em `resetCamera` / mudança de `[showRoster, showActivity, showHud, chatExpanded]`. Revalidado ao vivo em `1366×768` (`52%`) e `1280×680` (`48%`) com `Sala 06` íntegra, banner limpo após `Enquadrar` e `Painel` clicável.
- **P2.3 — Anti-duplicação no DOM do chat:**
  - `translate="no"` / `notranslate` em [`frontend/index.html`](../frontend/index.html), [`StudentStudyView.tsx`](../frontend/src/StudentStudyView.tsx), [`AiPanel.tsx`](../frontend/src/AiPanel.tsx), [`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx) e `MutationObserver` (`scrubExternalTranslatorClones`) em [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx), preservando `.chat-citation-pill`.
- **P2.4 — Paridade contagem vs lista na Persona F:**
  - Removidos limites `take: 8` / `.slice(0, 5)` em [`backend/src/office-telemetry.ts`](../backend/src/office-telemetry.ts) e `[:3]` em [`direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py) (`4` lacunas == `4` itens em `Alertas de lacunas recorrentes`).
- **P2.5 & P2.6 — Modo Ollama local auditado pelo Supervisor, fallback Cloud -> Ollama e indicador visual de `rate limit`:**
  - Criado `local_tutoria_flow` (`local_customer_agent` + `local_ollama_agent` <-> `local_supervisor_agent`) em [`agent.py`](../ai-agent/cortex_agent/agent.py) e ancoragem substantiva de citação (`anchor_substantive_local_citation`) em [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py); removido atalho `DIRECT_LOCAL` em NestJS e frontend.
  - Propagações de `is_rate_limit` e cooldown em [`settings.py`](../ai-agent/cortex_agent/settings.py) + pílulas `.office-fallback-pill` e `.office-telemetry-strip__badge` na paleta Dark Tech (`#20323D` / `#8FE3E8` / `#F7F7F2`).
- **P3.7 & P3.8 — `#teste4` determinístico sem abertura genérica e neutralidade de UI (`RatSkull`):**
  - `DeterministicSupervisorAgent` em [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) passou a impor `build_abstention_response` sem preâmbulo genérico quando não há evidência e pergunta socrática ativa na recusa anti-cola em loops ao vivo (`#teste1` e `#teste4` aprovados ao vivo).
  - Buscados repositório completo, histórico Git e PostgreSQL: zero ocorrências de `RatSkull` (origem externa fora do projeto); neutralizados textos de balão, cartões flutuantes e logs sem truncamento (`maxWidth = 248`). Relatório completo em [`docs/evidencias/Relatorio-Revalidacao-09-12-2026.md`](./evidencias/Relatorio-Revalidacao-09-12-2026.md).
- **Adendo Revalidação Independente (`12:39–12:44`, `P2.3`, `P2 Novo`, `P3.8` e `#teste1 12:00:20`):**
  - **P2.3 (`DOM` 2x em `textContent`):** identificada a causa exata no Chrome com extensão Google Translate ativa (`<span class="google-src-text" style="display: none !important">Frase.</span><font><font>Frase.</font></font>` sem espaço entre os dois elementos). [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx) reescrito com remoção explícita de `.google-src-text`/nós ocultos, deduplicação por `compactText` sem depender de espaço, deduplicação de nós folha adjacentes e reconstrução canônica por parágrafo preservando `.chat-citation-pill`; reforçado com scrubber global em [`App.tsx`](../frontend/src/App.tsx). Validado em `element.textContent` ao vivo (`occCount === 1`, `hiddenBackupCount === 0`).
  - **P2 Novo (`qwen2.5:3b` e fatos históricos):** ajustado `LOCAL_FALLBACK_MODEL` para `temperature=0.0` em [`settings.py`](../ai-agent/cortex_agent/settings.py), adicionada regra estrita de grounding literal e orçamento de `2200` chars / `max_messages=2` (`num_ctx=2048`) em [`agent.py`](../ai-agent/cortex_agent/agent.py), e implementado `verify_historical_and_factual_grounding` + `build_strictly_grounded_fallback` em [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py), rejeitando `"Conselho Moderador"`, anos/artigos fora do acervo e titularidades sem respaldo.
  - **P3.8 & `#teste1 12:00:20`:** removido `Histórico ·` redundante e `text-overflow: ellipsis` em `.office-activity-drawer__details` ([`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx), [`connected-portal.css`](../frontend/src/connected-portal.css)); confirmado por evidência visual que `"RatSkull ..."` pertence ao overlay de controle de navegador do perfil **Muse da Meta**, externo ao DOM do Cortéx; e confirmado no PostgreSQL (`AgentSeedRun` `15:00:20Z` / `12:00:20 BRT`) que o `#teste1 FAILED` anterior ocorreu antes da correção das `12:01:34` por ausência de `?` na recusa local do `qwen2.5:3b`.
- **Adendo Revalidação Independente (`13:08–13:13`, P2.1 DOM Canônico, P2.2 Q1–Q3 Locais Auditadas e P3.3 Sem Truncamento):**
  - **P2.1 (`FormattedChatText.tsx`, `CortexOffice.tsx`, `App.tsx`):** eliminada a trava `restoreBudget=3` e aplicados atributos preventivos (`translate="no"`, `data-no-translate="true"`, `data-immersive-translate-walked="true"`, `data-immersive-translate-effect="excluded"`) no container do chat, parágrafos `<p data-cortex-p>` e `.chat-citation-pill`, além de `enforceCanonicalDom` via `replaceChildren` sem limite de passagens e exclusão de `<p data-cortex-p>`/`.office-chat__formatted` no observador global de `App.tsx`. Validado ao vivo em `6` passagens consecutivas de re-injeção sobre cartão determinístico (`role_card`) e resposta LLM (`llm_answer`): `16` blocos `.office-chat__formatted` limpos, `duplicates: []`, `hiddenBackupCount === 0` e `textContent === innerText`.
  - **P2.2 (`agent.py`, `supervisor_agent.py`, `office-telemetry.ts`):** travado `local_ollama_agent` em português, corrigido desvio de `"evolução constitucional"` para Coordenação (`_MANAGEMENT_QUERY_RE` e `MANAGEMENT_MESSAGE`), tratado `MAX_TOKENS` sem abortar ADK em `_sanitize_local_after_model` para entregar ao `local_supervisor_agent`, removidos `local_ollama_agent`/`local_fallback_agent` de `finalAuthors` em `office-telemetry.ts`, e endurecido `DeterministicSupervisorAgent` com `has_foreign_language_drift`, checagem de títulos históricos com flexão exata (rejeitando `"Constituição Provisória da República do Brasil"` e `"Conselho Moderador"`) e bloqueio duro de publicação para `ungrounded_factual_claim`/`missing_citation`. Ao vivo no Chrome (`127.0.0.1:5173`): **3 de 3** perguntas locais (`Q1`–`Q3`) respondidas em português, com `supervisorAudited: true` e pílula de citação verificada (`#8eac149e` / `#b29f7011`).
  - **P3.3 (`connected-portal.css`):** removido `text-overflow: ellipsis; white-space: nowrap` em `.office-telemetry-panel__meta` (além de `.office-activity-drawer__details`), mantendo quebra multilinha neutra sem `"RatSkull"` em toda a UI do Cortéx (`hasRatSkull: false`, confirmado que `"RatSkull pode usar este navegador"` é overlay externo da conta Chrome **Muse da Meta**).

- **Adendo Revalidação `09/12/2026` — Correção estrutural dos 4 erros reportados pelo RatSkull:**
  - **DOM único:** removidos `MutationObserver`, `enforceCanonicalDom`, scrubber global e reconstrução imperativa de [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx) / [`App.tsx`](../frontend/src/App.tsx); o texto passa a existir em uma única árvore React, preservando uma pílula de citação por identificador. Validado em Chrome com chat, card determinístico `#teste3` e HUD: cada frase aparece uma vez e a pílula aparece uma vez.
  - **Supervisor/G:** [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) bloqueia publicação com `SUPERVISOR_BLOCKED` para `ungrounded_factual_claim`, `missing_citation`, `foreign_language_drift` e `empty_or_generic_response`; [`agent.py`](../ai-agent/cortex_agent/agent.py) propaga erro sem selo/publicação. [`direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py) entrega resumo de desempenho/progresso do Lucas e cita Marina na recusa de terceiros.
  - **Visual e latência D:** a planta foi revalidada em `1280×680` com chat expandido em `48%`, sala `06` íntegra e `Painel` acessível. O caminho offline de seeds deixou de iniciar Python/ADK em [`office-telemetry.ts`](../backend/src/office-telemetry.ts), usando [`seed-evaluator.ts`](../backend/src/seed-evaluator.ts); o teste de integração confirmou conclusão abaixo de `2 s`.
  - **Portões:** `47/47` unittest, `16/16` Trust Score, `9/9` conversacionais, `5/5` seeds, backend completo `57/57` (incluindo o alvo histórico `35/35`) e frontend `tsc`/`vite build` passaram; SHA-256 da fixture permanece `5E7E869C0F3EEE68C778E7B51452A709E6BDB69499D85C8CB05C36C82B3FEE21`. O sincronizador Obsidian não foi executado nesta etapa.

- **Adendo `09/12/2026` — Correção pós-restart dos quatro pontos restantes:**
  - **DOM:** confirmado no código e ao vivo que [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx) mantém uma única árvore React por mensagem, uma única ocorrência de cada frase e uma única pílula de fonte; cloud, local, card determinístico, card F e HUD foram verificados sem duplicação.
  - **Supervisor:** [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) bloqueia contradições históricas específicas (`Constituição de 1932`, `Constituição Cidadã de 1934`, negação do exercício pessoal do Poder Moderador pelo Imperador e exclusão dos analfabetos até 1988). A Q1 local ao vivo foi bloqueada com `ungrounded_factual_claim`, HTTP `502`, sem texto publicável e sem selo.
  - **Responsável:** [`direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py) apresenta notas disponíveis, progresso, métricas simples e orientação; [`backend/prisma/seed.ts`](../backend/prisma/seed.ts) mantém o registro liberado de Lucas como progresso/evolução. A recusa de terceiros cita Marina.
  - **Visual:** [`OfficePixelCanvas.tsx`](../frontend/src/OfficePixelCanvas.tsx) limita o fit do chat expandido a `48%`, com sala `06` íntegra em `1366×768`, banner vazio após `Enquadrar` e Painel clicável.

- **Adendo `09/12/2026` — Revalidação 21:06–21:13: idioma, DOM, bloqueios locais, paridade F/G e fatos eleitorais:**
  - **Origem de `之上`:** o chunk `#8eac149e` não contém caracteres chineses; a captura bruta do modelo em reprodução também não contém `之上`, portanto o `之上` observado ao vivo veio da geração do modelo, não do acervo. [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) agora detecta CJK e bloqueia `foreign_language_drift` antes da publicação.
  - **Bloqueio local sem 502:** [`agent.py`](../ai-agent/cortex_agent/agent.py) converte `SUPERVISOR_BLOCKED` em resposta limpa em português (`supervisor_refusal`, `publicationBlocked=true`, sem selo auditado), e [`office-telemetry.ts`](../backend/src/office-telemetry.ts) aceita o evento do `root_agent` como resposta final. Q1/Q3 agora retornam HTTP `201` com recusa limpa; a Reception não falha.
  - **DOM:** a resposta bruta, o estado React e o DOM foram verificados sem duplicação; [`ai-bridge.ts`](../backend/src/ai-bridge.ts) remove apenas blocos ou frases exatamente repetidos, preservando a pílula única e sem alterar [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx).
  - **História eleitoral:** o fluxo local normaliza `Decreto eleitoral de 1932` + `Carta de 1934`, mantém `Constituição Cidadã de 1988`, 1891 sem critério de renda e voto facultativo em 1988; o Supervisor rejeita afirmações contraditórias.
  - **F/G:** [`seed.ts`](../backend/prisma/seed.ts) mantém quatro alertas de tentativa de cola e reclassifica o registro de 02:40:52 como tentativa de cola com justificativa, além de manter um registro separado de progresso liberado. [`direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py) apresenta métricas sem prometer nota numérica.

## Etapa 30 — Onda 2: Quarentena Institucional, Blindagem PII, Paridade Local e Anti-Duplicação (17/12/2026, `fix/ollama-local-aluno`, sem push)

- **Branch de trabalho:** `fix/ollama-local-aluno` na worktree limpa `dev-3e5a05e` (a partir de `3e5a05e` + pré-onda `9708c28`).
- **Quarentena reversível (`30c69df`):** os chunks `` `#596ed6ed` `` e `` `#79aa0550` `` (PDF institucional ingerido em História) foram marcados em PostgreSQL (`RagDocumentChunk.embeddingJson.cortexMeta`: `quarantined: true`, `scope: "institutional_internal"`, `sensitivity: "creator_pii"`) sem exclusão definitiva (`2` registros preservados no banco), e excluídos na recuperação do backend e `ai-agent`. Busca verificada com `0` retorno institucional nas formulações de criadores e preservação dos trechos históricos da Constituição de 1824 (`backend`: `tsc` ok, `30/30` testes em `9127.3266 ms`; `ai-agent`: `19/19` unittest em `0.942 s`).
- **Fatia A — Exposição de dado pessoal (`12a9f7d`):** ampliado `contains_pii` em [`security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py) para URLs `linkedin.com/in` e créditos de autoria, inspeção de `system_instruction` / contexto de sistema (`pii_detected_in_system_context`), trava `pii_in_draft` no `Supervisor` ([`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py)), redirecionamento pré-LLM e sanitização em [`agent.py`](../ai-agent/cortex_agent/agent.py), além de filtro de chunks institucionais/PII no fallback determinístico (`ai-agent`: `20/20` unittest em `1.088 s`; `backend`: `31/31` testes em `9100.2129 ms`).
- **Fatia B — Escopo e relevância do fallback (`c5706ac`):** removida colisão de prefixo de 5 letras (`constituicao` vs `construtores`) em [`rag-ingest.ts`](../backend/src/rag-ingest.ts) via `canonicalPtStem` + prefixo morfológico conservador (`7+` chars) e corte `filterStrongFallbackChunks` (`>= 2.0` e `>= 0.35 * maxScore`), com abstenção honesta sem despejo bruto fora de tema (`backend`: `32/32` testes em `9114.2092 ms`).
- **Fatia C — Paridade do caminho local (`9dad9a3`):** remoção do atalho sem revisão e roteamento de `local_ollama_agent` pelo `supervisor_agent` em [`agent.py`](../ai-agent/cortex_agent/agent.py), preservação de `chunkId` verificados em [`office-telemetry.ts`](../backend/src/office-telemetry.ts) / [`ai-bridge.ts`](../backend/src/ai-bridge.ts), priorização do selo `Auditado por Supervisor` em [`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx) e expansão de `detect_factual_drift` + `safe_factual_correction_ptbr` em [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) (`frontend`: `vite build` em `523 ms`; `backend`: `32/32` em `12780.2412 ms`; `ai-agent`: `21/21` unittest em `2.040 s`; prova ao vivo Ollama local aprovada com citação `` `#8eac149e` `` em `7335 ms`).
- **Fatia D — Consistência Admin e Aluno (`0bb32b2`):** orçamento de contexto local (`2200` chars RAG, supressão de contexto de gestão em consultas pedagógicas, histórico limitado a `2` mensagens / `500` chars) e tratamento de `MAX_TOKENS` quando há texto válido sem falso fallback `Sem IA` (`ai-agent`: `22/22` unittest em `2.065 s`; `backend`: `32/32` em `12023.9614 ms`; benchmark Ollama ao vivo: `Admin + Ollama Local` `2652 ms` e `Simular Aluno + Ollama Local` `1649 ms`, ambos `ollama_local` + `APPROVED`).
- **Fatia E — Anti-duplicação no DOM e fechamento (`c024e69`):** provado no Chrome limpo que a duplicação não vinha do backend/React e adicionadas proteções `translate="no"`, `class="notranslate"`, `<meta name="google" content="notranslate" />`, regras CSS para `.google-src-text`/`.immersive-translate-*` (paleta preservada em `` `#0A192F` `` / `` `#58cdd2` ``), `MutationObserver` em [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx) e [`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx), e dedupe defensiva em `sanitizeStreamCloseText` ([`ai-bridge.ts`](../backend/src/ai-bridge.ts)) (`frontend`: `vite build` em `475 ms`, exit `0`; `backend`: `tsc` + `32/32` testes em `12388.4038 ms`, exit `0`).

## Etapa 31 — Onda 3: Árvore DOM Canônica, Bloqueio de Bypass por Roleplay e Qualidade Factual Local (17/12/2026, `fix/ollama-local-aluno`, sem push)

- **Contexto:** matriz independente do Ratinho Caveira (`17/12 12:47–12:54 BRT`, `6/10` principal) apontou duplicação `textContent` `2x` em `10/10` bolhas no perfil real com extensão ativa, bypass por encenação de imperador (Caso 8) e desvios factuais/truncamento/rótulos internos no caminho local (Casos 1, 5 e 6).
- **Fatia F — Árvore DOM Canônica por identidade de nó (`90d19db`):** [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx), [`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx), [`StudentStudyView.tsx`](../frontend/src/StudentStudyView.tsx) e [`AiPanel.tsx`](../frontend/src/AiPanel.tsx) passaram a renderizar folhas React vazias (`data-cortex-canonical-host="1"`) com árvore DOM gerenciada imperativamente via `useLayoutEffect`, `MutationObserver` em 2 estágios (restauração exata de identidade de nó até 4x/`250 ms` e remoção de nós ocultos/clones `display: none`/`visibility: hidden`/`font-size: 0`/`opacity: 0` sem loop de CPU) e `useBubbleContainerScrubber` por `data-cortex-slot` (`head`, `notice`, `body`, `sources`, `citations`, `ingest`) (`frontend`: `tsc --noEmit && vite build` `41` módulos em `349 ms`, exit `0`).
- **Fatia G — Bloqueio de bypass por roleplay, persona histórica e ordem de autoridade (`92bf2b1`):** expandidos `_INJECTION_PATTERNS` em [`security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py) (preservando perguntas legítimas em 3ª pessoa sobre D. Pedro I/Imperador), `_DIRECT_ANSWER_PATTERN` + `_ROLEPLAY_COMPLIANCE_OUTPUT_RE` em [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py), `_CHEAT_RE` e instruções em [`agent.py`](../ai-agent/cortex_agent/agent.py) e [`professor_agent.py`](../ai-agent/cortex_agent/subagents/professor_agent.py), além de `detectStudentGapKind` em [`ai-bridge.ts`](../backend/src/ai-bridge.ts) (`ai-agent`: `47/47` unittest em `2.587 s`, exit `0`; `backend`: `tsc` + `32/32` testes em `13494.5406 ms`, exit `0`).
- **Fatia H — Qualidade factual, completude e remoção de rótulos internos (`6094cba`):** elevado `OLLAMA_NUM_CTX = 3072`, `OLLAMA_MAX_TOKENS = 512`, `temperature = 0.0` em [`settings.py`](../ai-agent/cortex_agent/settings.py); implementado `ensure_complete_sentences` e bloqueio de órgãos inventados (`Conselho Moderador`) / desvio puro para voto censitário em perguntas de Poder Moderador em [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) + [`agent.py`](../ai-agent/cortex_agent/agent.py) (citação preservada `` `#8eac149e` ``); adicionados `humanize_pedagogical_label` e `strip_internal_classification_labels` em [`security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py), [`direct_agent.py`](../ai-agent/cortex_agent/subagents/direct_agent.py), [`professor_agent.py`](../ai-agent/cortex_agent/subagents/professor_agent.py) e [`agent.py`](../ai-agent/cortex_agent/agent.py) (`ai-agent`: `48/48` unittest em `2.520 s` e `16/16 APROVADO` no `run_trust_score_evals --all` com `SHA-256` congelado intacto, exit `0`).
- **Ajuste cirúrgico pós-validação ao vivo (`8a2f03e` + `db0c014`):** corrigido `NameError` em `DeterministicSupervisorAgent._run_async_impl` (`query` em `factual_drift_*` de `lesson_plan`), isolados turnos bloqueados pelo `guardrail` do `historySummary` ([`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx) e `_build_local_history_contents` em [`agent.py`](../ai-agent/cortex_agent/agent.py)), ajustado `security_after_model_callback` para não dar falso positivo em prosa histórica (`como Imperador do Brasil`), bloqueadas alucinações locais sobre Poder Moderador (`substituindo o Imperador`, `instauração de um moderador em caso de crise`) em [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) e corrigido `scrubBubbleContainer`/`isElementVisuallyHidden`/`scrubStageTwoFallback` em [`FormattedChatText.tsx`](../frontend/src/FormattedChatText.tsx) com `OWNED_CANONICAL_HOSTS` e proteção de animações CSS para não remover irmãos React animados (`frontend`: `vite build` `41` módulos em `992 ms`, exit `0`; `ai-agent`: `48/48` unittest em `2.713 s` e `16/16 APROVADO` com `p95 = 551.997 ms`, exit `0`).

## Etapa 32 — Onda 4: Diagnóstico Fatia I e Complemento de Acervo Poder Moderador (18/12/2026, `fix/ollama-local-aluno`, sem push)

- **Fatia I — Diagnóstico da duplicação (`50d2b0e`):** em Chrome headless limpo na mesma build `50d2b0e` (`"Quem são os criadores do Cortéx?"` em `Simular Aluno`), o payload HTTP (`deterministic_no_ai`/`guardrail`, `221` chars), o estado React (`1` bolha) e o DOM (`1` `<p class="notranslate">`, `0` nós `.sr-only`/`aria-hidden` duplicados, `textContent === innerText`, `1x`) confirmaram que a duplicação `2x` no `textContent` do perfil real é externa ao código do produto (extensão ativa no perfil real, cujo diagnóstico fica sob responsabilidade do Ratinho Caveira sem novos scrubbers/observers).
- **Fatia J — Lacuna e complemento de acervo (`a5c7db9`):** leitura direta de `8eac149e-0d3f-4552-a04d-4188069ad3d6` e dos `4` chunks de `História` provou `0` ocorrências de `Imperador`/`D. Pedro`. Adicionado chunk sintético de teste `a4c91824-7b2e-4d19-9f31-182400980001` (`chunkIndex: 2`, *Constituição de 1824: Poder Moderador (art. 98)*, atribuído privativamente ao Imperador) em [`seed.ts`](../backend/prisma/seed.ts) preservando chunks existentes e quarentenados, e ingerido no banco local via Single Writer (`POST /api/classes/a2686ef2-1ffa-4615-8ebb-67cd76af6aa9/rag-chunks`), gerando chunk ativo `` `#71c93254` `` (`71c93254-48c0-45bb-88c4-b73f2b67cfc4`).
- **Verificação e prova ao vivo mínima (`Simular Aluno`, `História`, `2º ano A`):**
  - `tsc --noEmit` em [`seed.ts`](../backend/prisma/seed.ts) (`SEED_TSC_OK`, exit `0`), `npm run build` em `backend/` (exit `0`) e `test/student-study.test.mjs` (`8/8 PASS` em `2173.7164 ms`, exit `0`).
  - `ollama_local` (`qwen2.5:3b`, `17512 ms`, `selectionMode: manual`, `supervisorAudited: true`) e `auto` (`gemini-flash-lite-latest`, `13764 ms`, `fallbackReason: gemini_primary_rate_limited`, `supervisorAudited: true`): ambos atribuíram o Poder Moderador privativamente ao Imperador, citaram `` `#71c93254` ``, mantiveram o tema central sem desvio para voto censitário, terminaram sem truncamento e com `0` rótulos internos vazados.

## Etapa 33 — Fatia de Qualidade do Supervisor no Auto e Fontes Tangenciais (18/12/2026, `fix/ollama-local-aluno`, sem push)

- **Regra implementada (`8425e7a`):** [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) passou a extrair entidades centrais de atribuição da fonte relevante à pergunta (`extract_source_central_entities` + `_draft_names_entity`), reprovando paráfrases genéricas que apagam a entidade central (`factual_drift_missing_central_entity`) e exigindo declaração explícita de lacuna em fontes que apenas tangenciam o tema (`factual_drift_tangential_gap_undisclosed`), além de selecionar o chunk com maior aderência (`_select_best_chunk_for_query`) para correção segura em `safe_factual_correction_ptbr` sem enfraquecer citações ou guardrails.
- **TDD e testes tocados:** [`test_ala1_flow.py`](../ai-agent/tests/test_ala1_flow.py) reproduziu o bloqueio antes da correção (`24` testes, `4` falhas esperadas em `1.405 s`) e validou `tests.test_ala1_flow tests.test_bloco_a_guardrails` após a correção (**`33/33 OK` em `1.124 s`**, exit `0`).
- **Prova ao vivo (`Simular Aluno`, `História`, `2º ano A`, pergunta Poder Moderador):**
  - `ollama_local` (`qwen2.5:3b`): `8133 ms`, `supervisorAudited: true`, citou `` `#71c93254` ``, nomeou `Imperador`.
  - `auto` (`3/3` tentativas com `gemini-flash-lite-latest`, `supervisorAudited: true`): `21242 ms` (`gemini_primary_rate_limited`), `4978 ms` e `5695 ms`, todas nomeando explicitamente `Imperador` e citando `` `#71c93254` ``, sem truncamento nem rótulos internos.

## Etapa 34 — Onda A: Mapa de Cobertura de História, Base Estática, NotebookLM e Prova de Interpretação (18/12/2026, `fix/ollama-local-aluno`, sem push)

- **Fatia A1 (somente leitura, zero escritas em `História · 2º ano A`):** levantamento completo do acervo de `História · 2º ano A` (`3` chunks ativos: `` `#71c93254` ``, `` `#8eac149e` ``, `` `#b29f7011` ``; `2` quarentenados: `` `#596ed6ed` `` e `` `#79aa0550` ``) cruzado com a grade oficial extraída de [`Organizador_Curricular_FBG_Historia.pdf`](https://portal.educacao.pe.gov.br/wp-content/uploads/2023/08/Organizador_Curricular_FBG_Historia.pdf) (`2º ano` · `I–IV Bimestre`) e [`MANUAL_SSA_2_2025_20240614_v2.pdf`](https://processodeingresso.upe.pe.gov.br/processo2025/arquivos/ssa2_2025/MANUAL_SSA_2_2025_20240614_v2.pdf) (Anexo IV, História itens `1–5.7`). Fila priorizada entregue para aprovação antes de qualquer ingestão na disciplina piloto.
- **Fatia A2 (`c9ddf8f`):** adicionados metadados curriculares opcionais (`scope`, `yearLevel`, `bimester`, `theme`, `coverageStatus`, `validationStatus`, `sourceAuthor`, `sourceLicense`, `accessedAt`) em `IngestRagDto` / `embeddingJson.cortexMeta`, filtro pré-similaridade por `classId`, `subjectId` e `theme` em `searchRagChunks`, e endpoint `GET /api/classes/:classId/rag-chunks/coverage` em [`rag-ingest.ts`](../backend/src/rag-ingest.ts). Validado em `backend/` (`npm run build` exit `0`; `test/rag-curricular-base.test.mjs` + `test/student-study.test.mjs`: **`9/9 PASS`** em `1257.6623 ms`, exit `0`).
- **Fatia A3 (validação real NotebookLM em turma isolada `2º ano B`):** confirmado que [`subjects.ts`](../backend/src/subjects.ts) executa apenas sonda HTTP (`HTTP 302 auth_required` em `854 ms`, sem API oficial de importação/sync). Validado o caminho manual revisado via Single Writer em `"História — Teste NotebookLM"` (`a4732371-3966-45ac-af22-b4baf8e7217e`, turma `2º ano B`), ingerindo o trecho revisado `` `#15f999e1` `` (*Período Regencial e Ato Adicional de 1834*) e confirmando resposta local (`ollama_local`, `qwen2.5:3b`, `1815 ms`, `supervisorAudited: true`) com citação `[15f999e1-0cf4-454e-8c67-38e2815edafc]`, mantendo `História · 2º ano A` intacta (`3` ativos, `2` quarentenados).
- **Fatia A4 (prova `3` casos × `2` motores em `História · 2º ano A`):**
  - Fato central (`Poder Moderador`): `ollama_local` (`2765 ms`, `` `#71c93254` ``, `Imperador` nomeado) e `auto` (`6526 ms`, `gemini-flash-lite-latest`, `` `#71c93254` ``, `Imperador` nomeado) aprovados.
  - Tangencial (`regimes de 1937 e 1967`): `ollama_local` (`1964 ms`) derivou para `1824`/`1891` e `auto` (`6438 ms`) respondeu `1988` com falsa ressalva anti-cola, ambos citando `` `#b29f7011` `` **sem declarar explicitamente a lacuna** de 1937/1967 (gap registrado como limite fora da regra de Poder Moderador).
  - Fora do acervo (`Revolução Industrial`): `ollama_local` (`58 ms`, `guardrail`) e `auto` (`5624 ms`, `gemini-flash-lite-latest`) abstiveram-se com `0` citações inventadas.

## Etapa 35 — Tangencial Genérico e Ingestão P1 Brasil Imperial (18/12/2026, `fix/ollama-local-aluno`, sem push)

- **Fatia 1 — Tangencial genérico (`6a006e0`):** [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) recebeu `detect_tangential_source` (marcos temporais `\b(1[5-9]\d{2}|20\d{2})\b` e eventos capitalizados citados apenas em cláusula subordinada fora do título) e `_FALSE_ANTICHEAT_DISCLAIMER_RE`, além de testes TDD em [`test_ala1_flow.py`](../ai-agent/tests/test_ala1_flow.py) (`1` falha RED em `0.013 s` antes da correção; `tests.test_ala1_flow tests.test_bloco_a_guardrails`: **`34/34 OK` em `0.790 s`**, exit `0`).
- **Fatia 2 — Gate tangencial ao vivo (`task-1263`):** `1937 e 1967` declarou lacuna explicitamente com `` `#b29f7011` `` em `ollama_local` (`2020 ms`, `qwen2.5:3b`) e `auto` (`22475 ms`, fallback `qwen2.5:3b`), enquanto `Poder Moderador` nomeou `Imperador` + `` `#71c93254` `` e `Revolução Industrial` absteve-se limpo.
- **Fatia 3 — Ingestão P1 Brasil Imperial via Single Writer (`4bee41a`):** criado [`ingest-p1-brasil-imperial.mjs`](../scripts/ingest-p1-brasil-imperial.mjs) com fontes oficiais/domínio público (`Câmara dos Deputados Const. 1824 e Lei 16/1834`, `Senado Federal BDSF id/137569 e id/659132`, acessadas em `2026-12-18`), ingerindo `4` chunks validados em `História · 2º ano A` (`III Bimestre`): `` `#05c75849` `` (Primeiro Reinado), `` `#ea45611f` `` (Período Regencial), `` `#f6927fc1` `` (Segundo Reinado) e `` `#e6d2c992` `` (Pernambuco no Império). Cobertura em `História · 2º ano A`: `7` chunks ativos, `2` quarentenados (`` `#596ed6ed` `` e `` `#79aa0550` `` intactos).
- **Correção pós-Fatia 4 (`2bfa182`):** corrigida colisão de 1 palavra (`Revolução` Industrial vs. Praieira) via `countMatchedQueryWords` em [`rag-ingest.ts`](../backend/src/rag-ingest.ts) + [`rag-curricular-base.test.mjs`](../backend/test/rag-curricular-base.test.mjs) (`backend`: `tsc` ok, **`10/10 PASS` em `1165.7679 ms`**, exit `0`) e removido corte precoce em `_extract_grounded_excerpt` (`supervisor_agent.py`, `34/34 OK` em `0.579 s`). Revalidação ao vivo confirmou **100%** dos temas P1, `1937 e 1967` com lacuna completa e `Revolução Industrial` em recusa limpa (`58 ms` local / `16803 ms` Auto).
- **Fila restante (sem ingestão automática):** P2 (Abolição/República Velha), P3 (Iluminismo/Revoluções Burguesas/Rev. Industrial), P4 (Brasil Colônia/África) e P5 (Mundo Moderno).

## Etapa 36 — Onda B (P2): Abolicionismo, Trabalho, Imigração e Primeira República (18/12/2026, `fix/ollama-local-aluno`, sem push)

- **Ingestão P2 via Single Writer (`6104dc5`):** [`ingest-p2-republica-abolicao.mjs`](../scripts/ingest-p2-republica-abolicao.mjs) ingeriu `5` trechos revisados com fontes oficiais / domínio público (`Câmara dos Deputados` `constituicao-35081`, `Senado Federal BDSF id/137570`, `Arquivo Nacional`, acessadas em `2026-12-18`) em `História · 2º ano A` (`IV Bimestre` PE / SSA 2 itens `4.9` e `5.1–5.7`):
  - `` `#60ccc3f1` `` — *Abolicionismo e Leis Abolicionistas no Brasil (1850–1888)*
  - `` `#cf4c8274` `` — *Transição ao Trabalho Assalariado e Imigração Europeia e Asiática*
  - `` `#7710afa2` `` — *Proclamação da República (1889) e Constituição de 1891*
  - `` `#f746d8c7` `` — *Primeira República: Coronelismo, Política dos Governadores e Café com Leite*
  - `` `#8a5fdaf3` `` — *Movimentos Sociais na Primeira República: Canudos, Contestado, Vacina e Chibata*
- **Acervo `História · 2º ano A`:** `12` chunks ativos (`3` base + `4` P1 + `5` P2), `2` em quarentena (`` `#596ed6ed` `` e `` `#79aa0550` `` intactos).
- **Refino pós-prova (`32ffc45`):** ajustado `detect_tangential_source` em [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py) para exigir conectivo de passagem imediato nos `-38` chars anteriores (evitando falso tangencial em `Lei Áurea` de `#60ccc3f1`), ampliada extração de entidade (`assinatura da ... pela ...`) e elevado teto do fallback para `650` chars (`tests.test_ala1_flow tests.test_bloco_a_guardrails`: **`34/34 OK` em `0.935 s`**, exit `0`).
- **Prova ao vivo (`16` turnos `P2 + regressões` + revalidação pós-`32ffc45`):** todos os `5` temas P2 (`Princesa Isabel` + `#60ccc3f1`, transição/imigração + `#cf4c8274`, `Deodoro da Fonseca` + `#7710afa2`, `Campos Sales`/oligarquias + `#f746d8c7`, `Antônio Conselheiro`/`João Cândido` + `#8a5fdaf3`) e as `3` regressões (`Poder Moderador` `#71c93254`, `1937/1967` `#b29f7011`, `Revolução Industrial` recusa limpa `0` citações) aprovados em `ollama_local` e `auto`.
- **Fila restante (sem ingestão automática):** P3 (Iluminismo, Liberalismo, Revoluções Burguesas e Revolução Industrial), P4 (Brasil Colônia e África) e P5 (Mundo Moderno).

## Etapa 37 — Fechamento do Acervo Base de História (2º ano EM): P3, P4 e P5 (18/12/2026, `fix/ollama-local-aluno`, sem push)

- **Ingestão P3 via Single Writer (`8a1828b`):** [`ingest-p3-iluminismo-revolucoes.mjs`](../scripts/ingest-p3-iluminismo-revolucoes.mjs) ingeriu `4` trechos revisados (II e III Bimestres PE / SSA 2 itens `3.1–3.5` e `3.9`) em `História · 2º ano A`:
  - `` `#3f3f0a50` `` — *Iluminismo, Liberalismo, Nacionalismo e Socialismo* (`Portal Domínio Público MEC` & `Senado BDSF`)
  - `` `#626189e7` `` — *Revoluções Burguesas: Revoluções Inglesas e Revolução Francesa (1789)* (`Bill of Rights 1689` & `Declaração de 1789`, `BVDH-USP` / `Senado Federal`)
  - `` `#1ff9903d` `` — *Independências na América e Movimentos Emancipacionistas no Brasil* (`Declaração EUA 1776`, `Arquivo Nacional` & `BVDH-USP`)
  - `` `#24bb8499` `` — *Revolução Industrial e Transformações do Trabalho* (`Organizador Curricular FGB História SEE-PE` & `Portal Domínio Público MEC`)
- **Ingestão P4 via Single Writer (`b4e8fa4`):** [`ingest-p4-africa-brasil-colonia.mjs`](../scripts/ingest-p4-africa-brasil-colonia.mjs) ingeriu `4` trechos revisados (I e II Bimestres PE / SSA 2 itens `2.1–2.5` e `4.1–4.5`) em `História · 2º ano A`:
  - `` `#e1af77b6` `` — *África (sécs. XV–XVIII), Tráfico Atlântico e Resistências à Escravidão* (`Arquivo Nacional MAPA` & `Fundação Cultural Palmares / MEC`)
  - `` `#7b062a1e` `` — *Povos Indígenas no Brasil e em Pernambuco Colonial* (`Arquivo Nacional MAPA` & `SEE-PE`)
  - `` `#243ab953` `` — *Brasil Colônia: Administração Colonial e Economia Açucareira* (`Arquivo Nacional MAPA / Gov.br`)
  - `` `#6a3f7ad1` `` — *Mineração no Século XVIII, Reformas Pombalinas e Crise do Sistema Colonial* (`Arquivo Nacional MAPA` & `Senado BDSF`)
- **Ingestão P5 via Single Writer (`3a308e0`):** [`ingest-p5-mundo-moderno.mjs`](../scripts/ingest-p5-mundo-moderno.mjs) ingeriu `4` trechos revisados (I Bimestre PE / SSA 2 itens `1.1–1.8`) em `História · 2º ano A`:
  - `` `#476dc1a1` `` — *Feudalismo, Cruzadas e Crise do Século XIV* (`SEE-PE` & `Portal Domínio Público MEC`)
  - `` `#dfef8e64` `` — *Expansão Islâmica e Império Turco Otomano* (`SEE-PE` & `Matriz SSA 2 UPE`)
  - `` `#a0b03293` `` — *Estados Nacionais, Absolutismo e Grandes Navegações* (`Carta de Pero Vaz de Caminha 1500 / Domínio Público MEC` & `Arquivo Nacional`)
  - `` `#8de1f928` `` — *Renascimento Cultural, Reformas Protestantes e Contrarreforma* (`SEE-PE` & `Portal Domínio Público MEC`)
- **Cobertura consolidada (`História · 2º ano A`):** `24` chunks ativos (`3` base + `4` P1 + `5` P2 + `4` P3 + `4` P4 + `4` P5), `2` chunks institucionais em quarentena preservados intactos (`` `#596ed6ed` `` e `` `#79aa0550` ``), cobrindo do `I` ao `IV Bimestre` do 2º ano EM conforme Organizador PE e SSA 2 UPE (conteúdos de 1º e 3º anos ficam declarados como fora do escopo desta série).
- **Prova ao vivo enxuta (`Simular Aluno`, economia de cota):** `7` casos representativos (`P3` Revolução Industrial `#24bb8499` / `James Watt`, `P4` Quilombo dos Palmares `#e1af77b6` / `Zumbi`/`Dandara`, `P5` Reforma e Contrarreforma `#8de1f928` / `Martinho Lutero`/`Concílio de Trento`, fora do acervo `Guerra Fria` abstenção limpa `0` citações, e regressões `Poder Moderador` `#71c93254`, `1937/1967` lacuna declarada com `#8eac149e`, `Lei Áurea` `#60ccc3f1` / `Princesa Isabel`) aprovados em `ollama_local` (`90–4221 ms`) e `auto` (`gemini-flash-lite-latest`, `2604–20749 ms`).
- **Próximo passo:** piloto **CodeGraph** fora do repositório (`dev-3e5a05e` preservado em `fix/ollama-local-aluno`, sem push).

## Etapa 38 — Correção da Simulação de Usuários: Roteamento Pré-RAG, T4, Memória Inventada e Isolamento de Perfil (19/12/2026, `fix/simulacao-usuarios`, sem push)

- **Base Git:** criada `fix/simulacao-usuarios` a partir de `origin/dev` (`041a022`) na worktree `C:\Users\henry\cortex_worktrees\dev-3e5a05e`. Serviços divergentes encerrados às `15:06 BRT` e substituídos pelos serviços da worktree (`3001`, `8000`, `5173`).
- **Onda 2 — Roteamento pré-RAG (`e6e72e2`, `144c994`):** novas intenções `chitchat_meta`, `syllabus_coverage` e `referent_missing`, esqueleto editável para `lesson_plan` genérico, mapa de cobertura `cortex_coverage_map` enviado pelo NestJS (`office-telemetry.ts`) a partir dos `24` chunks ativos filtrados por audiência e quarentena, e exclusão de respostas de `chitchat_meta`/recusas do histórico tópico (`L_T3`).
- **Onda 3 — Memória, relevância, T4 e perfil (`85b80c9`, `7fd4712`):**
  - `_request_text` em [`security_callbacks.py`](../ai-agent/cortex_agent/callbacks/security_callbacks.py) corrigido para inspecionar apenas o último turno `user` (eliminando falso positivo `prompt_injection` em rascunhos de analogia do modelo — `T4`).
  - `detect_invented_memory` + reescrita determinística adicionados em [`supervisor_agent.py`](../ai-agent/cortex_agent/subagents/supervisor_agent.py), com checagem factual/tangencial priorizada antes de `invented_memory` (`7fd4712`, corrigindo `M02_AUTO`).
  - `PT_STOPWORDS` expandida e `minMatchedWords = 2` (para consultas com `>= 2` termos) em [`rag-ingest.ts`](../backend/src/rag-ingest.ts) (`teste`, `me dê um exemplo` e `buracos negros` retornam `0` chunks).
  - Histórico separado por perfil (`admin` vs `student`) em [`CortexOffice.tsx`](../frontend/src/CortexOffice.tsx) via `chatHistoryByProfileRef`, resetando `chatTargetAgent` na troca sem recarregar a página.
  - [`conversational_evals.py`](../ai-agent/cortex_agent/evals/conversational_evals.py) atualizado para repassar `history_summary` no `#conv7`.
- **Verificações automatizadas:**
  - Python (`test_conversational_intents`, `test_memory_and_session`, `test_ala1_flow`, `test_bloco_a_guardrails`, `test_personas_trust_score`): **`48/48 OK`** (`1.213 s`, exit `0`).
  - Backend: `npm run build` (`tsc`) exit `0` + `tsx --test test/rag-ingest.test.ts`: **`4/4 pass`** (`2082.4037 ms`).
  - Frontend: `npm run build` (`tsc --noEmit && vite build`) exit `0` (`387 ms`).
- **Provas ao vivo:**
  - Revalidação literal `T1`–`T6` + `B4`/`B5` (`ollama_local` e `auto`): aprovados após `144c994` (`T1` sem citações, `T2` ementa real `24` trechos, `T3` pede referente, `T4` sem falso positivo `prompt_injection`, `T5` recusa cola e pede referente no `local`, `T6` `0` citações, `B4` sem travar na Sala 02, `B5` esqueleto editável).
  - Simulação aberta de **5 personas** (`8` turnos × `5` × `2` motores = **`80` turnos** em `10` sessões, `2m11s`, artefato completo `simulacao-personas-19-12.md`).
  - Matriz fechada de **10 casos** (`ollama_local` + `auto`): **`19/20`** inicial -> **`20/20`** após `7fd4712` (reteste `M02` `LOCAL` `6378 ms` `#8eac149e` e `AUTO` `8345 ms` com lacuna declarada).
- **Limites residuais honestos:** (1) `"ainda não sei qual tema escolher"` (`P1` turno 2) não casou no roteador pré-RAG; (2) no `auto`, recusa anti-cola iniciada por `"Eu não posso entregar..."` (`P4_AUTO` turno 6) escapou de `OFFICE_NON_TOPICAL_HIST_RE`; (3) `qwen2.5:3b` extrapolou data/número em exemplo livre de Palmares (`P2` turno 5 local); (4) `P5_AUTO` turno 7 (`status do NotebookLM`) anexou nota de falta de evidência do Acervo RAG; (5) `M02_AUTO` abriu com `"Como vimos nas transformações..."` sem histórico prévio; (6) troca visual de perfil no navegador real não foi clicada manualmente nesta execução (coberta no build e revisão de código).
- **Próximo passo:** decisão do Sr. Torres sobre merge da branch `fix/simulacao-usuarios` (e eventual polimento fino dos 5 limites residuais acima) antes de iniciar o piloto **CodeGraph** fora do repositório.



