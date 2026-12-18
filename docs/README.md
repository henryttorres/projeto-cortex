# Documentação do Cortéx

> **Navegação Visual Cérebro Tech (Obsidian):** [[00-Cortex-Brain-MOC]] · [[Mapa-Arquitetura-Cortex.canvas]] · [[ARCHITECTURE_BRAIN]] · [[ui-feature-map]] · [[OFFICE_PROGRESS]]

Atualização: 26/11/2026. Inclui o estado e o planejamento da base de IA; as etapas futuras ainda não foram implementadas.

## Ordem de leitura

1. [README principal](../README.md): estado do produto.
2. [Plano de 90 dias](plano-90-dias.md): entregas e responsabilidades propostas.
3. [Estado e próximos passos da IA](../README.md#ia-estado-e-próximos-passos): separar o protótipo atual do roadmap aprovado.
4. [Guia do agente ADK](../ai-agent/README.md): preparo, execução e limitações conhecidas.
5. [Entidades e permissões](equipes-entidades-permissoes.md): modelo vigente e evolução.
6. [Estrutura](estrutura-do-projeto.md) e [VS Code](../COMECE-AQUI.md).
7. [Fluxo Git](fluxo-git.md): desenvolvimento em `dev`, validação em `prod` e promoção para `main`.

## Evidências

| Entrega | Documento |
|---|---|
| Arquitetura inicial | [Fase 1](fase-1-arquitetura-e-fluxos.md), modelo conceitual histórico |
| Identidade | [Direção visual](marca/direcao-visual.md) |
| Landing responsiva | [Validação](validacao-2026-09-29.md) |
| Vídeo sem áudio | [Mídia](validacao-2026-10-02.md) |
| Login e agenda | [Integração](integracao-backend-2026-10-10.md) |
| Comunicados | [Relatório](comunicados-2026-10-10.md) |
| Chamados | [Relatório](chamados-2026-10-10.md), [segurança](seguranca-atendimento-2026-10-10.md) |
| Distribuição e indicadores | [Operação](operacao-metricas-2026-10-11.md) |

Datas identificam quando cada verificação ocorreu. Capturas ficam em `evidencias/`. Propostas não comprovam funcionalidades entregues. O [schema Prisma](../backend/prisma/schema.prisma) e migrações definem o banco vigente; SQL inicial em `backend/bancodedados` é histórico e não deve ser aplicado sobre o banco integrado.

Equipes, isolamento de gestores e secretaria foram implementados e testados: [relatório vigente](equipes-secretaria-2026-10-11.md). Propostas anteriores ficam como histórico quando divergirem do modelo aplicado.
