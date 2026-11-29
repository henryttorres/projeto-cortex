---
name: cortex-pixel-office
description: Guia de engenharia visual 2D pixel-art em HTML5 Canvas para o Escritório Virtual Cortéx (pipeline de 2 passadas, imageSmoothingEnabled = false, máquinas de estado dos 7 agentes, Área de Convivência e paleta #0A192F / #00F0FF / #FFFFFF).
---

# Engenharia Visual 2D — Escritório Pixelado Cortéx

Esta skill define a arquitetura visual e de animação para o componente `frontend/src/OfficePixelCanvas.tsx`, inspirada nos padrões de renderização procedural e simulação em `<canvas>` do projeto de referência `habblaud`, adaptados à identidade visual do Projeto Cortéx.

## 1. Paleta Obrigatória e Contraste

Use exclusivamente a paleta institucional do Escritório Virtual Cortéx:
- **Fundo / Estrutura base (`NAVY`):** `#0A192F` (paredes, pisos escuros, interiores de monitores e sombras estruturais).
- **Destaque / Energia (`CYAN`):** `#00F0FF` (molduras das salas, grade do piso, brilho de estações ativas, rede de ping-pong, indicadores de estado).
- **Alto Contraste (`WHITE`):** `#FFFFFF` (títulos e rótulos críticos, olhos e detalhes de sprites, bolinha de ping-pong, balões de fala/status e alertas `!`).
- **Meios-tons permitidos:** Apenas variações de opacidade (`globalAlpha`) ou misturas diretas entre `#0A192F` e `#00F0FF` (ex.: `#102640`, `#17405b`) para manter legibilidade sem introduzir cores fora da paleta.

## 2. Pipeline `<canvas>` Procedural em Duas Passadas

Configure sempre `ctx.imageSmoothingEnabled = false` e CSS `image-rendering: pixelated;`. Todas as coordenadas de desenho usam `Math.round(...)` para evitar subpixel blur.

1. **Passada 1 — Mundo Pixelado (Coordenadas Inteiras):**
   - **Malha arquitetônica:** 2 Alas distribuídas em 6 Salas conectadas por um **Corredor Central** com vãos de porta explícitos, mais a **Área de Convivência** na faixa inferior.
     - *Ala 1 (Operação ao Vivo):* `01 Recepção` (`coordinator`), `02 Segurança & Supervisão` (`security`, `supervisor`), `03 Inteligência do Aluno` (`customer`), `04 Sala de Aula` (`professor`).
     - *Ala 2 (QA & Engenharia):* `05 Lab de Personas` (`personas`), `06 Oficina Bugger` (`bugger`).
     - *Área de Convivência:* mesa de **ping-pong animada** (raquetes, rede central e bola `#FFFFFF` com trajetória parabólica e rastro `#00F0FF`) + **bancada de café** (cafeteira com partículas de vapor pixeladas subindo, xícaras e sofás).
   - **Camadas e profundidade:** Piso com grid sutil -> paredes/portas -> mobiliário temático de cada sala -> sombras de contato elípticas sob os pés -> personagens ordenados por `feetY` (quem está mais abaixo na tela é desenhado por cima).
2. **Passada 2 — Overlay Nítido (HUD in-canvas):**
   - Placas numeradas das salas (`01 Recepção` .. `06 Oficina Bugger`).
   - Etiquetas de identificação dos 7 agentes abaixo dos pés.
   - **Balões de status ao vivo:** Contêiner em octógono pixelado (`steppedRect`, cantos chanfrados) com rabicho apontando para a cabeça do agente selecionado ou ativo, exibindo estado atual e detalhe do último evento SSE.

## 3. Máquina de Estados dos 7 Agentes

Os 7 personagens (`coordinator`, `supervisor`, `security`, `customer`, `professor`, `personas`, `bugger`) possuem traços pixel-art distintos (cabelo, óculos/visor, crachá) e reagem em tempo real aos eventos SSE:

| Estado | Gatilho | Posição e Animação |
|---|---|---|
| `IDLE` | Sem fluxo ativo para o agente | Na Área de Convivência (partida de ping-pong para `personas` e `bugger`, café/lounge para os demais) ou vigília leve na Recepção; respiração suave (`bob`). |
| `WALKING` | Chegada de `chat.started`, `seed.started` ou `room.transition` | Caminha por waypoints (Área Social -> Corredor Central -> vão da porta -> estação) com ciclo de 2 frames de pernas/braços alternados. |
| `WORKING` | Agente é o dono da sala ativa no SSE | Posicionado na mesa da sala correspondente; monitor recebe brilho `#00F0FF` pulsante e braços animam digitação. |
| `WAITING` | Fluxo em andamento aguardando etapa anterior ou inferência | Permanece em sua estação/recepção exibindo indicador animado `...` acima da cabeça. |
| `ALERT` | Status `BLOCKED`, `FAIL`, `FAILED`, `REVISION_REQUIRED`, `ERROR` ou `NO_AI` | Borda de destaque pulsante `#FFFFFF`/`#00F0FF` ao redor do agente e símbolo `!` acima da cabeça. |

## 4. Interatividade, Hit-Test e Acessibilidade

- **Hit-test preciso:** Armazene a `HitBox` (`x, y, w, h, agentId, roomId`) de cada agente durante o desenho e converta coordenadas do clique via `getBoundingClientRect()` proporcional ao tamanho lógico do `<canvas>`.
- **Sincronização com o HUD:** Clicar em qualquer personagem chama `onAgentSelect(agentId, roomId)`, selecionando a sala correspondente no HUD lateral e destacando o balão de status ao vivo no canvas.
- **Acessibilidade e Movimento Reduzido:** Respeite `prefers-reduced-motion: reduce` (desativando loop contínuo quando ativo e renderizando quadro estático) e mantenha botões de seleção por teclado abaixo do canvas com `aria-pressed`.
