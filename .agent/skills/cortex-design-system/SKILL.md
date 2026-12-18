---
name: cortex-design-system
description: Sistema de design institucional Dark Tech do Projeto Cortéx (escala perceptual zero-warm, tokens em 3 camadas W3C DTCG, métricas mensuráveis CX-M1 a CX-M8, acessibilidade WCAG 2.2 AA/AAA, UX writing para agentes de IA e rubrica de Design Critique).
---

# Sistema de Design Institucional — Projeto Cortéx

Esta skill consolida a identidade visual da **Direção Visual 01 (Cortéx · Instituto de Aprendizagem)**, a arquitetura de tokens em 3 camadas (W3C DTCG), a escala perceptual baseada em contraste (OKLCH / Color & Contrast), as travas de higiene cognitiva da maquete 2.5D e as métricas mensuráveis de UX/UI para interfaces educacionais com múltiplos agentes de IA.

---

## 1. Identidade Visual & Arquitetura de Tokens (3 Camadas W3C DTCG)

O ecossistema Cortéx adota dois contextos coordenados sob a mesma marca (**cérebro geométrico em gradiente petróleo/ciano + base orgânica de livro aberto**):
- **Portal Autenticado & Cockpit 2.5D (Dark Tech Enterprise):** foco profundo, leitura prolongada sem fadiga e contraste nítido entre infraestrutura e ação.
- **Landing Pública & Respiro Institucional:** superfície `#F7F7F2` (Off-white) ancorada em `#102B3F` (Azul Profundo) e `#16666B` (Verde Petróleo).

### 1.1 Primitivos & Escala Perceptual (`frontend/src/cortex-tokens.css`)

| Token | Hex | Luminosidade / Papel Perceptual | Contraste sobre `#0A192F` |
|---|---|---|---|
| `--cx-bg-abyss` | `#050C18` | Contornos pixel-art, sombras projetadas, estado bloqueado de alto contraste | — |
| `--cx-bg-base` | `#071324` | Fundo base de viewport, campos de entrada e trilhos | — |
| `--cx-bg-navy` | `#0A192F` | Superfície primária de cartões, cabeçalho e painéis | Base (`1:1`) |
| `--cx-bg-brand` | `#102B3F` | Azul Profundo institucional (cards principais, gradiente da marca) | Base marca |
| `--cx-surface-elevated` | `#142E4C` | Cabeçalhos internos, barras contextuais e superfícies elevadas | Elevação +1 |
| `--cx-surface-slate` | `#20323D` | Azul Ardósia (superfícies secundárias, atenção/contingência local) | Elevação neutra |
| `--cx-surface-hover` | `#1B3B5E` | Estado hover de botões secundários e itens de lista | Elevação +2 |
| `--cx-brand-petroleum` | `#16666B` | Verde Petróleo (equilíbrio, estado validado/online, botão institucional) | Acento estrutural |
| `--cx-brand-cyan-soft` | `#58CDD2` | Ciano Suave (identidade do cérebro, bordas secundárias, badges validados) | `9.2:1` (AAA) |
| `--cx-brand-cyan-ice` | `#8FE3E8` | Ciano Gelo (borda tracejada de atenção, revisão ou contingência local) | `12.0:1` (AAA) |
| `--cx-brand-cyan-neon` | `#00F0FF` | Ciano Neon (exclusivo para CTAs primários, borda ativa, foco e SCAN) | `12.5:1` (AAA) |
| `--cx-neutral-offwhite` | `#F7F7F2` | Off-white institucional (respiro claro e texto em cartões ardósia) | `16.4:1` (AAA) |
| `--cx-text-primary` | `#FFFFFF` | Títulos, rótulos críticos e botões sobre superfícies escuras | `17.5:1` (AAA) |
| `--cx-text-reading` | `#EEF6FC` | Texto corrido de chat, respostas pedagógicas e leitura longa | `15.8:1` (AAA) |
| `--cx-text-secondary` | `#94A3B8` | Metadados, timestamps, rótulos auxiliares e legendas | `6.3:1` (AA) |
| `--cx-text-muted` | `#64748B` | Exclusivo para estados desabilitados e divisores sutis | — |

### 1.2 As Três Travas Invioláveis

1. **Zero Cores Quentes:** é estritamente proibido usar rosa, vermelho, laranja, amarelo ou roxo decorativo no portal conectado e no canvas 2.5D (`#F59E0B`, `#EF4444`, `#FB7185`, `#FF6B7D`, `#FFD479`, `#A52D36` etc.).
   - Todo estado semântico usa **temperatura fria + redundância geométrica e de ícone (WCAG 1.4.1)**:
     - **Validado / Approved / Online:** fundo `rgba(22, 102, 107, 0.30)`, borda sólida `1px solid #58CDD2`, texto `#EEF6FC`, indicador `✓` ou ponto `#58CDD2`.
     - **Ativo / CTA / IA Cloud:** fundo `#00F0FF` com texto `#061423` (`14.1:1`) para ações primárias, ou pill `rgba(0, 240, 255, 0.12)` com borda `#00F0FF` para status ativo.
     - **Atenção / Revisão / IA Local (Contingência):** fundo `#20323D`, borda **tracejada** `1px dashed #8FE3E8`, texto `#F7F7F2`, ícone `◐` / `◇`.
     - **Bloqueado / Erro / Sem IA:** fundo `#050C18`, borda **sólida 2px** `#FFFFFF`, texto `#FFFFFF`, ícone `■` / `!` (contraste `> 16:1`, máxima urgência sem cor quente).
     - **Ocioso / Intervalo na Copa:** fundo `#0F223A`, borda `rgba(148, 163, 184, 0.35)`, texto `#94A3B8`, ícone `·`.
2. **Proibição de Ciano Neon em Texto Corrido Pequeno:** `#00F0FF` nunca deve ser usado em parágrafos ou blocos de leitura `< 16px`. Reserve `#00F0FF` para fundo de botão primário (com ink `#061423`), borda de elemento ativo/focado, indicadores de foco (`2px solid #00F0FF`), pílulas curtas (`<= 3` palavras) e feixes óticos `SCAN`.
3. **Higiene Cognitiva Atrás do Conteúdo:** nenhum circuito, grade luminosa, partícula ou animação decorativa pode aparecer atrás de formulários, textos do chat ou cartões de conteúdo. Toda movimentação viva pertence ao palco `<canvas>` 2.5D ou a micro-transições objetivas (`<= 180ms`, respeitando `prefers-reduced-motion: reduce`).

---

## 2. Tipografia, Ritmo Espacial e Acessibilidade (WCAG 2.2)

- **Display & Marca:** `'Sora', 'Space Grotesk', sans-serif` — títulos, cabeçalho institucional (**Cortéx · INSTITUTO DE APRENDIZAGEM**) e números de indicadores.
- **Leitura & UI:** `'Source Sans 3', 'Inter', sans-serif` — corpo de texto (`14px–16px`, `line-height: 1.5` a `1.6`, largura máxima de linha `65ch` em explicações pedagógicas).
- **Mono & Telemetria:** `'JetBrains Mono', monospace` com `font-variant-numeric: tabular-nums` para timestamps, FPS, latências e IDs curtos (`#shortId`).
- **Grid de 8pt & Alvos:** espaçamentos múltiplos de `4px`/`8px` (`--cortex-space-1`..`--cortex-space-6`), alvos interativos mínimos de `44×44px` em fluxos principais e mobile, bordas de inputs com contraste `>= 3:1` (`rgba(88, 205, 210, 0.45)` sobre `#071324`), e foco visível `2px solid #00F0FF` com `outline-offset: 2px` (WCAG 2.2 SC 1.4.11 & 2.4.11).

---

## 3. Padrões de UI para Agentes de IA & UX Writing (PT-BR)

### 3.1 Transparência de Streaming e Proveniência
- **100% das respostas** devem exibir o selo exato de origem (`IA Cloud · <modelo>`, `IA Local · <modelo> (contingência)` ou `Sem IA · Consulta determinística do acervo`).
- Quando auditada pelo Supervisor (`Ala 1`), exibir selo `✓ Auditado por Supervisor` e pílulas clicáveis/informativas `Fonte verificada #<shortId>` sem expor UUIDs brutos no meio da frase.
- **Feedback Imediato do Receptor Data:** ao concluir upload ou transcrição em `01 Recepção`, exibir um cartão estruturado no chat com: título do documento, contagem de trechos, resumo transcrito e botão **`Testar pergunta sobre esta fonte →`** em 1 clique.

### 3.2 Os 4 Pilares de Microcopy (Claro, Conciso, Útil, Conversacional)
- **Eliminação de jargão técnico na interface principal:**

| Jargão Interno (Evitar) | Microcopy Cortéx (Usar) |
|---|---|
| `SSE conectado` | `Ao vivo` |
| `SEM VEREDITO` | `Pronto` |
| `Ocultar Roster` / `Mostrar Roster` | `Equipe` |
| `Ocultar Atividade` / `Mostrar Atividade` | `Logs` |
| `Ocultar Inspetor` / `Mostrar Inspetor` | `Painel` |
| `Wireframe V0.1` (na tela de acesso) | `Portal Acadêmico · Acesso Seguro` |

- **Erros acionáveis:** informe objetivamente *o que aconteceu* e *o próximo passo* sem culpar o usuário (ex.: *"Não foi possível ler o PDF. Verifique se o arquivo não está protegido por senha e tente novamente."*).
- **Estados vazios acionáveis:** nunca exiba apenas *"Nenhum dado"* — ofereça um atalho contextual (ex.: Recepção Guiada em 4 opções ou botão para enviar a primeira fonte).

---

## 4. Métricas Mensuráveis de UX/UI do Cortéx (`CX-M1` a `CX-M8`)

| Código | Métrica | Meta Obrigatória | Como Validar |
|---|---|---|---|
| **CX-M1** | **Contraste WCAG 2.2** | Texto primário `>= 12:1` (AAA); secundário `>= 4.5:1` (AA); bordas/controles `>= 3:1` (SC 1.4.11); foco `>= 2px` `#00F0FF` | Auditoria de tokens e inspeção computada no DOM |
| **CX-M2** | **Higiene Cromática & Neon** | `0` cores quentes em CSS/Canvas do portal; `0` parágrafos `< 16px` em `#00F0FF`; `0` ornamentos atrás de texto | `Select-String` por hex quentes + inspeção visual |
| **CX-M3** | **Orçamento de Cliques (TTPA)** | `<= 2` cliques até enviar pergunta ou enviar fonte; `1` clique para trocar `Turma · Disciplina` ou acionar Recepção Guiada | Teste de fluxo no Playwright / navegador |
| **CX-M4** | **Densidade por Viewport** | Máximo `2` barras horizontais acima do palco 2.5D (`1` no modo Foco); `<= 7` controles na barra de comando; zero seletores duplicados | Contagem de elementos na viewport `1366×768` |
| **CX-M5** | **Contrato 4-Estados** | `Loading`, `Empty`, `Error` e `Success` presentes e testados em toda visão assíncrona | Checklist por componente (`ConnectedPortal`, `CortexOffice`, `AiPanel`) |
| **CX-M6** | **Clareza & Transparência IA** | `0` jargão cru na barra principal; `100%` das respostas com selo de proveniência (`sourceMode`, `modelUsed`, `isAiGenerated`) | Inspeção de UI e resposta JSON da API |
| **CX-M7** | **Performance & Responsividade** | `>= 55–60 FPS` no canvas 2.5D (`dpr <= 1.5`); `0px` de scroll forçado em `1366×768` e `1920×1080` (`100dvh`); `0px` de overflow em `390×844`; `pageErrors: []` | Medição via Playwright nos 3 viewports |
| **CX-M8** | **Rubrica Design Critique** | Avaliação pelas 5 lentes (Teste dos 2s, Usabilidade, Hierarquia, Consistência, Acessibilidade) com severidade `Critical / Moderate / Minor` e Top 3 prioridades | Relatório pós-captura antes do push |
