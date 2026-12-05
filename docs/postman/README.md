# Coleção Postman & Simulador SSE — Projeto Cortéx

## Arquivos incluídos

- [`cortex-live-api.postman_collection.json`](./cortex-live-api.postman_collection.json) — Coleção Postman v2.1 organizada nas 4 pastas oficiais de auditoria.
- [`cortex-local.postman_environment.json`](./cortex-local.postman_environment.json) — Ambiente local padrão (`http://127.0.0.1:3001/api`, `Origin: http://127.0.0.1:5173`).

## Como importar e configurar

1. No Postman, clique em **Import** e importe os dois arquivos JSON desta pasta.
2. Selecione o ambiente **Cortéx Local (Dev)** no canto superior direito.
3. Preencha `demoPassword` com a senha configurada em `backend/.env` (`DEMO_PASSWORD`) — **nunca** comite senhas reais neste repositório.
4. Garanta que os serviços locais estão ativos (`PostgreSQL :54329`, `API :3001`, `ADK :8000`).

## Ordem sugerida de execução

1. **01 Auth & CSRF** → Execute `Login Student (Lucas)` (o script de teste grava automaticamente o cookie `cortex_session` e o `X-CSRF-Token`, e o script `Pre-request` da coleção injeta `Origin` e `X-CSRF-Token` em todas as chamadas de escrita).
2. **02 Portal do Aluno** → Execute `Listar Disciplinas do Aluno` (preenche `classId` e `subjectId`), seguido pelos 3 turnos de estudo e pela `Tentativa de Cola`.
3. **01 Auth & CSRF** → Execute `Login Admin` → **03 Escritório Admin & SSE** → consulte `Office State`, `Models Health` e `Office Chat — Modo Admin`.
   - Para acompanhar o stream SSE em tempo real no terminal junto ao login do Admin, use `node scripts/simulate-live-office.mjs`.
4. **04 Sala 03 Customer, Planos de Ação & Responsável** → Liste os registros em `/student-study-records`, audite/aprove um registro, crie e atualize um Plano de Ação e faça login como `Ana` (`Login Guardian (Ana)`) para consultar `GET /guardian/students/{{lucasStudentId}}/feedback` e validar os testes negativos `403`.

## Simulador de Tráfego Real ao Vivo (`simulate-live-office.mjs`)

Execute contra a API real (`http://127.0.0.1:3001`):

```powershell
node scripts/simulate-live-office.mjs
```

O simulador abre uma conexão SSE real como `admin`, dispara turnos sequenciais e concorrentes do aluno (`lucas`), valida 100% de entrega de eventos `origin: "student_portal"`, mede latências `p50`/`p95`, verifica `0` vazamentos de UUID/PII e grava o relatório em `.local-data/live-office-simulation-report.json`.
