---
data: "2026-12-05"
autor: "Henry / Eduardo"
projeto: "Projeto Cortéx"
status: "dev"
tags:
  - evidencias/progresso
  - cortex/plano
  - status/dev
---

# Progresso CORTEX 05-12-2026

Project: [[00-Cortex-Brain-MOC]] | Hub: [[evidencias/00-Evidencias-MOC]]
Related: [[OFFICE_PROGRESS]] | [[ui-feature-map]] | [[Templates/Basico-Cortex]] | [[Templates/Acervo-Docente]]
Tags: #evidencias/progresso #cortex/plano #status/dev

---

Progresso do Córtex:
### Plano prático para a próxima etapa

**1.Consolidar e subir o estado atual em origin/dev, preparar um ambiente estável de teste.

Garanta que os últimos commits do Obsidian (`docs/Templates/`, `docs/00-Cortex-Brain-MOC.md`, `docs/Mapa-Arquitetura-Cortex.canvas`, `.gitignore` e `OFFICE_PROGRESS.md`) e dos agentes estejam commitados e enviados para `origin/dev`, mantendo `main` intacta até o ciclo de testes com usuários mostrar estabilidade.

**2.Testar com um grupo pequeno (alunos, professores e coordenação/responsáveis):**2. Rodar piloto controlado com usuários reais.

Faça sessões guiadas curtas (ex.: 3 a 5 alunos em História/Matemática, 1–2 professores e 1 visão de coordenação/responsável), observando:

- O aluno consegue avançar passo a passo sem receber resposta pronta e sem sentir que a IA "ignora" o que ele disse?
    
- O tempo de resposta é tolerável ou o `p95` alto irrita no uso contínuo?
    
- Os selos de origem da IA, o link do NotebookLM e o acervo por disciplina fazem sentido na prática?
    

**3.Documentar cada achado usando Basico-Cortex e Acervo-Docente:**3. Registrar no Obsidian como evidência.

Para cada sessão ou falha encontrada, abra uma nota no seu Vault (`docs/`) com o template `Basico-Cortex` (subtags `#cortex/...`, `#rbac/...`, `#status/dev`) e ligue com `[[OFFICE_PROGRESS]]` e `[[ui-feature-map]]` — assim o grafo vira um mapa vivo do que funciona e do que precisa de ajuste.

**4.Priorizar correções pelo impacto real do usuário:**4. Iterar em lógica, latência e design.

Somente após coletar esses sinais reais, rode ciclos curtos no Antigravity/VS Code para:

1. **Lógica e prompts/regras:** refinar onde o agente absteve demais, respondeu de menos ou misturou contexto.
    
2. **Latência:** atacar os gargalos que puxam o `p95` para cima (tamanho de contexto enviado, chamadas sequenciais e streaming).
    
3. **Design e UX:** ajustar clareza visual, hierarquia de telas e microinterações com base no que travou o usuário na tela.
