# Cortéx Instituto de Aprendizagem

Plataforma acadêmica e de atendimento. Equipe: **Henry, Eduardo, Joelly, Eduarda, Danilo e Luna**.

## Estado atual do repositório — 05/12/2026

Este resumo fica no topo para apresentar a continuidade do projeto. Ele separa o que está em desenvolvimento e validação do que já foi promovido para `main`; os itens em `dev` e `prod` não são funcionalidades disponíveis em `main`.

- **`dev` — desenvolvimento (`8cd7313`):** base completa integrada com Frontend React/Vite (Dark Tech zero-warm + Mobile-First PWA), Backend NestJS/Prisma/PostgreSQL (Single Writer, RBAC/CSRF, upload multimodal `20 MB`, SSE `15s` heartbeat), Python Google ADK em cascata de 4 níveis (`Gemini` → `Gemini Lite` → `Ollama` → `Determinístico`), Portal do Aluno, Escritório 2D, Painel Docente/Gestão, Responsáveis, coleção Postman e Obsidian Vault (`00-Cortex-Brain-MOC` + `Mapa-Arquitetura-Cortex.canvas`). Veja o [README de desenvolvimento em `dev`](https://github.com/henryttorres/projeto-cortex/blob/dev/README.md).
- **`prod` — validação com usuários & Trust Score (`5b890c0`):** recebeu a promoção completa de `dev` em **05/12/2026** após aprovação dos portões automatizados (`ai-agent` `32/32` unittest + `9/9` conversational_evals + `5/5` seed evals; `backend` `28/28` PASS; `frontend` build OK + zero cores quentes; estresse SSE `6/6`, `p50 = 7.45s`, `p95 = 18.52s`; bateria Chromium sem mocks `Personas A–G` `7/7` PASS). É a branch ativa para **piloto com usuários reais** (alunos 2º EM, professores, coordenação e responsáveis) e **aprimoramento de Trust Score** (coerência socrática, abstenção honesta, transparência de proveniência, revisão humana Sala 03, isolamento RBAC/LGPD e redução do `p95`). Veja o [README em `prod`](https://github.com/henryttorres/projeto-cortex/blob/prod/README.md).
- **`main` — estado estável (`11/10/2026`):** contém a versão validada descrita abaixo. A atualização deste panorama em `main` é **somente documental**; não promove código nem funcionalidades até o encerramento da validação em `prod`.
- **`feat/integracao-ia-institucional`:** protótipo antigo e separado de IA/RAG, mantido como referência histórica.

### Linha do tempo por data de commit

| Data | Commits-Chave | Marco Consolidado | Branch |
|---|---|---|---|
| `11/10/2026` | `6a9b758`, `03b15d5` | Portal escolar integrado (React/Vite + NestJS/Prisma/PostgreSQL), agenda, comunicados, chamados SLA/CSAT, equipes Centro/Norte e secretaria | `main` (estável) |
| `26/11/2026` | `9f2d8b1`..`f301c00` | Base do agente Google ADK, painel docente (`Subject`, acervo RAG inicial, planos rascunho), automação local e fluxo Git `dev → prod → main` | `dev` |
| `28/11/2026` | `745e47a`..`1523a53` | Escritório Virtual 2D em pixel-art, telemetria SSE, cascata IA em 4 níveis com proveniência explícita e 1ª promoção `dev → prod` | `dev` → `prod` |
| `04/12/2026` | `6e0bf51`..`10d7938` | Portal do Aluno (`StudentStudyView`), ponte SSE ao vivo (`student_portal`), registros Sala 03 Customer, resumo docente e Painel do Responsável | `dev` |
| `05/12/2026` | `946411b`..`5b890c0` | RBAC pedagógico (`PedagogicalActionPlan`), Ondas 1–4 de blindagem (anti-UUID, anti-cola, isolamento RAG, retry `503`), Postman + stress SSE, Mobile-First PWA, bateria `Personas A–G`, Obsidian Vault e promoção `dev → prod` para piloto de usuários e Trust Score | `dev` → `prod` |

**Próxima etapa:** executar o piloto guiado em `prod`, registrar evidências em `docs/evidencias/` no Obsidian e iterar em **P1 Lógica → P2 Latência (`p95`) → P3 Design/UX**; somente após validação aprovada abrir PR `prod` → `main`.

**Fluxo de código:** `dev` → `prod` (revisão e validação) → `main`. Somente este panorama pode receber atualização documental direta em `main`; isso não libera código. Consulte o [fluxo Git](docs/fluxo-git.md).

---

## Estado validado em `main` — 11/10/2026

React/TypeScript/Vite com identidade visual aplicada, API NestJS/Prisma e PostgreSQL. Login, vínculos acadêmicos, agenda, comunicados e chamados são persistidos. A demonstração anterior permanece separada do portal integrado.

Atendimento: distribuição automática por disponibilidade e menor carga, histórico, reabertura, CSAT e indicadores de ciclos encerrados. Metas demonstrativas: primeira resposta em 4h úteis e resolução em 16h úteis, seg–sex 09–17h, Bahia, sem feriados.

**Nova entrega:** equipes Centro/Norte, hierarquia com diretor, consultas e métricas por equipe, cadastro de aluno com vínculo pendente de aprovação ADMIN, encaminhamento de dois dias úteis e transferência administrativa. [Relatório e limites](docs/equipes-secretaria-2026-10-11.md).

Pendente: metas/feriados editáveis, SLA de todo o backlog, convites de funcionários e documentos oficiais. A secretaria emite registros textuais demonstrativos. Sem deploy público.

## Guias

| Guia | Conteúdo |
|---|---|
| [Índice](docs/README.md) | Evidências e ordem de leitura |
| [VS Code](COMECE-AQUI.md) | Workspace e execução |
| [Backend](backend/README.md) | Preparo, migrações, contas e endpoints |
| [Entidades e permissões](docs/equipes-entidades-permissoes.md) | Modelo atual e evolução de equipes |
| [Plano de 90 dias](docs/plano-90-dias.md) | Marcos, responsáveis propostos e indicadores |
| [Fluxo Git](docs/fluxo-git.md) | dev → prod (validação) → main |
| [Estrutura](docs/estrutura-do-projeto.md) | Onde editar |
| [Identidade visual](docs/marca/direcao-visual.md) | Marca e tipografia |
| [Operação](docs/operacao-metricas-2026-10-11.md) | Métricas e evidências anteriores |

## Execução

Abra [Cortex.code-workspace](Cortex.code-workspace). Em máquina nova, siga o [preparo da API](backend/README.md) e execute `pnpm --dir frontend install --frozen-lockfile`.

No Windows já preparado, pela raiz:

```powershell
.\scripts\iniciar-integracao.ps1
```

Acesse http://127.0.0.1:5173. Vite encaminha `/api` para a porta 3001. Banco local preparado: 54329. O script recusa portas ocupadas. Live Server não substitui a API/Vite nos fluxos integrados.

Credenciais fictícias somente em `.local-data/ACESSOS.md`. Não publicar `.env`, tokens, senhas ou dados reais.

## Validação e limites

Em `backend`: `npm run build`, `npm test`, `npm run test:support`, `npm run test:operations`. Interface com serviços ativos: `npm run test:ui`, `npm run test:communications:ui`, `npm run test:support:ui`. Frontend pela raiz: `pnpm --dir frontend build`.

Esta entrega passou em 33 testes HTTP/operação/hierarquia e quatro suítes de interface. Consulte o relatório para cobertura e limitações. Novos comandos: `npm run test:teams` e `npm run test:teams:ui` em backend.

IA externa, recuperação de senha, captação persistida e deploy permanecem pendentes. O guia interativo não é IA integrada. O [README anterior](docs/readme-historico-2026-10-11.md) foi preservado como registro histórico; o schema Prisma prevalece sobre modelos antigos.
