---
tags:
  - tipo/evidencia
  - projeto/cortex
  - status/concluido
  - tema/visual
  - tema/pixel-office
---

# Relatório Onda 6 — Escritório Vivo e Leve (P2.1 a P2.3, P3.2)

> [!NOTE] Navegação Obsidian
> Índice central: [[00-Cortex-Brain-MOC]] · Índice de evidências: [[evidencias/00-Evidencias-MOC]] · Mapa de UI: [[ui-feature-map]]

**Data:** 08/12/2026  
**Branch:** `dev` (sem `git commit`, sem `git push`)  
**Arquivos alterados:** [`frontend/src/OfficePixelCanvas.tsx`](file:///C:/Users/henry/OneDrive/%C3%81rea%20de%20Trabalho/DEV%20MODE/projeto_escola_cortex/frontend/src/OfficePixelCanvas.tsx) e [`frontend/src/connected-portal.css`](file:///C:/Users/henry/OneDrive/%C3%81rea%20de%20Trabalho/DEV%20MODE/projeto_escola_cortex/frontend/src/connected-portal.css)

---

## 1. Comparativo Antes vs. Depois por Ambiente e Critério

| Área / Critério | Estado Anterior (Sessão Ao Vivo) | Ajuste Aplicado na Onda 6 (Pós-Correção) |
|---|---|---|
| **Sala 01 (`Coordinator`)** (`P2.1`) | Sprite `desk_monitor` (`64×64`) cobria a figura e o rótulo caía na borda em zoom alto | `Coordinator` reposicionado em `{ x: 356, y: 248 }` atrás de bancada baixa Dark Tech com terminal lateral à esquerda; etiqueta clamped dentro do viewport em `48%` e `67%` |
| **Sala 02 (`Segurança & Supervisão`)** (`P2.2`) | Piso homogêneo azul-marinho; 2 racks simples | Piso técnico antiestático com trilhas de circuito, 3 racks com LEDs vivos, luz fria ciano mais intensa (`` `#00F0FF` `` / `` `#8FE3E8` ``) e painel gráfico sem microtexto |
| **Sala 03 (`Inteligência & Acervo`)** (`P2.2`) | Estantes aprovadas; microtexto `RAG 20M` | Estantes de referência preservadas + mesa central de curadoria com pilhas de livros/pastas pixel-art na escala fria Dark Tech |
| **Sala 04 (`Sala de Aula Socrática`)** (`P2.2`) | Parte inferior com centro vazio e quadro com microtexto | Piso em réguas + tapete socrático emoldurado, quadro branco amplo com diagrama gráfico limpo e mesa central colaborativa entre as carteiras |
| **Sala 05 (`Lab de Personas`)** (`P2.2`) | Centro inferior vazio; rótulos `` `#1..#5` `` ilegíveis | Malha QA modular + tapete + mesa central de matriz de personas + mural de post-its pixel-art sem microtexto |
| **Sala 06 (`Oficina Bugger`)** (`P2.2`) | Centro vazio; microtexto `UI MAP` ilegível | Piso de barramentos de circuito com vias de solda + tapete técnico + bancada central de diagnóstico (osciloscópio pixelado e ferramentas) + blueprint gráfico |
| **Copa & Lounge** (`P2.2`, `6.4`) | Xadrez repetitivo e sofás com baixo contraste | Piso amadeirado em tábuas corridas contido na paleta Dark Tech, luz suave destacada, sofás com contorno `` `#050C18` `` / almofadas de contraste e mesa de ping-pong reforçada |
| **Microtextos Decorativos** (`P3.2`) | `CX`, `CORTÉX TRIAGEM`, `AUDIT`, `RAG 20M`, `f(x) = ax + b`, `UI MAP`, `SCAN`, `` `#1..#5` `` | `100%` removidos do espaço do mundo e substituídos por ícones/barras gráficas limpas sem texto falso |
| **Zoom & Enquadramento** (`P2.3`) | Passos `48, 57, 67, 79%` cortavam salas sem aviso nem recentragem | Passos reais documentados (**`48%`, `57%`, `67%`, `79%`** em viewport compacto; nunca promete `72%` exato). Ao ampliar (`+`), aproxima na sala do agente selecionado e exibe `.office-camera-banner` com botão **`⛶ Enquadrar (48%)`** |

---

## 2. Capturas Reais Verificadas em Headless Chrome (Onda 6 Gate)

### 2.1 Enquadramento Completo (`48%` Zoom · `99,7 FPS` · `8/8` etiquetas visíveis)
![Escritório Virtual 48% zoom](file:///C:/Users/henry/OneDrive/%C3%81rea%20de%20Trabalho/DEV%20MODE/projeto_escola_cortex/docs/evidencias/assets/onda6-escritorio-48pct.png)

### 2.2 Zoom Aproximado (`67%` Zoom · `165 FPS` · Banner de Salas Fora da Tela + `Coordinator` Visível)
![Escritório Virtual 67% zoom](file:///C:/Users/henry/OneDrive/%C3%81rea%20de%20Trabalho/DEV%20MODE/projeto_escola_cortex/docs/evidencias/assets/onda6-escritorio-67pct.png)

---

## 3. Auditoria Técnica e Paleta Dark Tech
- **Layout:** `0` trocas de posição em `ROOM_GEOMS` / `BUILDING_BOUNDS`; alinhamento isométrico preservado.
- **Paleta:** `` `#0A192F` `` e `` `#00F0FF` `` preservados em `100%` da cena; removidos inclusive acentos quentes externos (`` `#e2c15a` ``) e tampos marrons isolados, substituídos por tons arquitetônicos frios/neutros (`` `#182436` ``, `` `#22334a` ``, `` `#58CDD2` ``, `` `#8FE3E8` ``, `` `#F7F7F2` ``).
- **Leveza e Blur:** `0` dependências adicionadas, `0` usos de `blur` sobre texturas, `imageSmoothingEnabled = false` mantido. Todas as texturas e adereços estáticos são pré-renderizados em `buildStaticWorldCanvas`.
- **Gate Onda 6:**
  - `frontend tsc --noEmit && vite build`: PASS (`41` módulos em `668 ms`).
  - Chrome Headless (`1366×616` / `1366×768`): `0` `pageerror`, `Coordinator` + badge visíveis em `48%` e `67%`, botão **`⛶ Enquadrar (48%)`** restaurando `48%` e limpando o aviso.
