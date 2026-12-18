# Cortéx — direção visual 01

Aplicação inicial em 29/09/2026, ainda em evolução para alta fidelidade.

## Tipografia e paleta
- Sora: títulos e marca textual; pesos 500–600. Geometria contemporânea sem comprometer leitura.
- Source Sans 3: parágrafos, navegação e botões; leitura em interfaces educacionais.
- Fontes locais em frontend/public/fonts, sem chamadas ao Google durante a navegação; licenças OFL incluídas.
- Fontes oficiais: https://github.com/google/fonts/tree/main/ofl/sora e https://github.com/google/fonts/tree/main/ofl/sourcesans3.

| Cor | Papel |
|---|---|
| `#102B3F` | Títulos e base institucional |
| `#16666B` | CTA principal, foco e orientação |
| `#58CDD2` | Destaques e acabamento do degradê |
| `#F7F7F2` | Fundo acolhedor |
| `#20323D` | Referência de texto na proposta de marca |

Na interface, texto secundário usa `#435B63`. Degradês ficam em superfícies e detalhes; CTA principal é sólido para facilitar leitura. Evitar texto branco sobre ciano. A revisão de contraste de todos os estados permanece pendente.

## Marca
cortex-direcao-01.png é uma prancha conceitual raster gerada em 28/09 com ImageGen. Higgsfield foi tentado, mas exigiu plano Basic ou superior; não produziu a imagem. A proposta associa cérebro, conexões e aprendizagem, com C em espaço negativo e sugestão de livro. Não é um logotipo vetorial final nem marca aprovada. Refinar símbolo, versão monocromática e legibilidade reduzida antes da substituição do monograma C atual.

## Guia público
Botão inferior direito; abre apenas ao clique. Em desktop, painel lateral; em mobile, painel amplo com rolagem interna. Seis caminhos: proposta, participação, portal, equipe, novidades e papel da IA. Encaminhamento recolhe o painel. Escape fecha e restaura foco. Teclado permanece no diálogo aberto. Nenhuma IA, coleta ou fila real está conectada.

## Continuidade
| Ação | Responsável | Prazo proposto | Indicador de conclusão |
|---|---|---|---|
| Revisar direção visual da landing | Henry e Eduardo | Próxima sessão | Tipografia, paleta e hierarquia revisadas |
| Refinar logo e escolher mídia | Henry | Após revisão visual | Logo legível em tamanho pequeno; mídia com origem registrada |
| Aplicar identidade às demais telas | Henry e Eduardo | Após landing consolidada | Formulários e cinco perfis consistentes |
| Validar experiência web/mobile | Henry e Eduardo | Dentro da primeira fase de até 30 dias | Fluxos críticos concluídos; problemas registrados e tratados |

A landing ainda contém placeholders de mídia e identificação de conteúdo provisório. Portais e formulários preservam o wireframe anterior. Esta entrega inicia a alta fidelidade; não a encerra.

## Integração aprovada em 29/09/2026
O usuário aprovou a logo cerebral e forneceu o recorte utilizado em frontend/public/brand/cortex-logo.png. O arquivo foi preservado sem geração ou edição de imagem. O componente Brand agora o utiliza na landing, formulários e portais. A identidade foi estendida às demais telas com estados de seleção, erro e confirmação. Imagens e vídeos ficam para a próxima etapa. As descrições acima da primeira aplicação são históricas; a marca está aprovada para este protótipo, ainda em PNG com fundo.
