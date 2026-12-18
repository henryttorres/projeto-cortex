/**
 * Script idempotente de ingestao da fila P2 (Abolicionismo, Trabalho Assalariado, Imigracao e Primeira Republica)
 * em Historia - 2o ano A, alinhado ao IV Bimestre PE e SSA 2 itens 4.9 e 5.1 a 5.7.
 * Utiliza exclusivamente o Single Writer oficial (NestJS POST /api/classes/:classId/rag-chunks).
 */
const BASE = process.env.CORTEX_API_BASE || 'http://127.0.0.1:3001/api';
const ORIGIN = process.env.CORTEX_ORIGIN || 'http://127.0.0.1:5173';
const CLASS_ID = 'a2686ef2-1ffa-4615-8ebb-67cd76af6aa9'; // 2º ano A
const SUBJECT_ID = '7ae80355-3a6d-4c42-b624-1665c4e739ea'; // História

export const P2_ABOLICAO_REPUBLICA_ITEMS = [
  {
    title: 'Abolicionismo e Leis Abolicionistas no Brasil (1850–1888)',
    sourceName: 'Leis Abolicionistas (Lei nº 2.040/1871, Lei nº 3.270/1885 e Lei Áurea nº 3.353/1888) — Senado Federal / Câmara dos Deputados',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'IV Bimestre',
    theme: 'Abolicionismo e Lei Áurea',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Império do Brazil / Arquivo do Senado Federal & Câmara dos Deputados',
    sourceLicense: 'Domínio público (Lei nº 9.610/1998, art. 8º, IV) e acervo público legislativo',
    accessedAt: '2026-12-18',
    content:
      'O processo abolicionista no Brasil combinou pressão interna, resistência negra e leis graduais: a Lei Eusébio de Queirós (1850) proibiu o tráfico atlântico, a Lei do Ventre Livre (1871) declarou livres os filhos de mulheres escravizadas nascidos a partir daquela data e a Lei dos Sexagenários (1885) libertou maiores de 60 anos. Lideranças e intelectuais negros como Luís Gama, José do Patrocínio e André Rebouças impulsionaram o movimento abolicionista até a assinatura da Lei Áurea (Lei nº 3.353, de 13 de maio de 1888) pela Princesa Isabel, sem políticas públicas de reparação ou inclusão social aos libertos.',
  },
  {
    title: 'Transição ao Trabalho Assalariado e Imigração Europeia e Asiática',
    sourceName: 'Acervo Histórico da Imigração e Lei de Terras (Lei nº 601/1850) — Senado Federal / Arquivo Nacional',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'IV Bimestre',
    theme: 'Trabalho Assalariado e Imigração',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Senado Federal & Arquivo Nacional (Leis do Império e documentos públicos da imigração)',
    sourceLicense: 'Domínio público (Lei nº 9.610/1998, art. 8º, IV) e acervo público aberto',
    accessedAt: '2026-12-18',
    content:
      'Na transição do trabalho escravo para o trabalho assalariado, a Lei de Terras de 1850 restringiu o acesso à propriedade fundiária apenas mediante compra, dificultando o acesso à terra por ex-escravizados e trabalhadores pobres. Para suprir as lavouras cafeeiras no regime de colonato e trabalho livre, governos e fazendeiros estimularam a imigração europeia (italianos, portugueses, espanhóis e alemães) a partir da segunda metade do século XIX e, no início do século XX, a imigração asiática, marcada pela chegada de imigrantes japoneses ao porto de Santos em 1908 no navio Kasato Maru.',
  },
  {
    title: 'Proclamação da República (1889) e Constituição de 1891',
    sourceName: 'Constituição da República dos Estados Unidos do Brasil (1891) — Câmara dos Deputados (constituicao-35081) & Senado BDSF (id/137570)',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'IV Bimestre',
    theme: 'Proclamação da República e Constituição de 1891',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Congresso Constituinte (1891) / Câmara dos Deputados & Senado Federal (BDSF id/137570)',
    sourceLicense: 'Domínio público (Lei nº 9.610/1998, art. 8º, IV)',
    accessedAt: '2026-12-18',
    content:
      'A Proclamação da República em 15 de novembro de 1889 foi liderada pelo Marechal Deodoro da Fonseca com apoio de militares e setores republicanos, encerrando a monarquia. Promulgada em 24 de fevereiro de 1891, a primeira Constituição republicana estabeleceu o federalismo, o presidencialismo com três poderes (Executivo, Legislativo e Judiciário), a separação entre Igreja e Estado, o fim do Poder Moderador e o fim do critério censitário por renda, adotando o voto aberto e direto para homens maiores de 21 anos, mantendo excluídos analfabetos, mulheres, mendigos e praças.',
  },
  {
    title: 'Primeira República: Coronelismo, Política dos Governadores e Café com Leite',
    sourceName: 'História Legislativa da Primeira República (1889–1930) — Biblioteca Digital do Senado Federal (BDSF)',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'IV Bimestre',
    theme: 'Primeira República — Oligarquias e Coronelismo',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Senado Federal (Acervo BDSF sobre Primeira República e Política dos Governadores)',
    sourceLicense: 'Acervo público institucional aberto e domínio público',
    accessedAt: '2026-12-18',
    content:
      'Durante a Primeira República (1889–1930), o pacto oligárquico consolidou-se pela Política dos Governadores, formulada pelo presidente Campos Sales (1898–1902), que trocava apoio legislativo no Congresso por autonomia das elites estaduais. Nos municípios, o coronelismo usava o voto aberto e o voto de cabresto para controlar o eleitorado local. Na presidência, predominou a política do café com leite, marcada pela alternância e aliança das oligarquias agrárias de São Paulo e de Minas Gerais, somada à defesa do café no Convênio de Taubaté (1906).',
  },
  {
    title: 'Movimentos Sociais na Primeira República: Canudos, Contestado, Vacina e Chibata',
    sourceName: 'Acervo Histórico dos Conflitos da Primeira República — Arquivo do Senado Federal & Arquivo Nacional',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'IV Bimestre',
    theme: 'Primeira República — Movimentos Sociais',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Arquivo do Senado Federal & Arquivo Nacional (Documentos históricos da Primeira República)',
    sourceLicense: 'Acervo público aberto e domínio público',
    accessedAt: '2026-12-18',
    content:
      'Na Primeira República, tensões rurais e urbanas geraram grandes movimentos sociais. No campo, a Guerra de Canudos (1896–1897, Bahia) reuniu sertanejos sob liderança de Antônio Conselheiro contra a miséria e o latifúndio, e a Guerra do Contestado (1912–1916, entre Paraná e Santa Catarina), ligada ao monge José Maria, opôs camponeses expulsos por concessões ferroviárias e madeireiras. Nas cidades, no Rio de Janeiro, a Revolta da Vacina (1904) reagiu às reformas urbanas excludentes de Pereira Passos e à vacinação obrigatória de Oswaldo Cruz, enquanto a Revolta da Chibata (1910), liderada pelo marinheiro João Cândido, exigiu o fim dos castigos corporais na Marinha.',
  },
];

async function main() {
  const password = process.env.DEMO_PASSWORD;
  if (!password) throw new Error('DEMO_PASSWORD nao definido no ambiente.');

  const loginRes = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN },
    body: JSON.stringify({ email: 'admin@demo.cortex.test', password }),
  });
  if (!loginRes.ok) throw new Error(`Login falhou: HTTP ${loginRes.status} ${await loginRes.text()}`);
  const loginJson = await loginRes.json();
  const cookies = loginRes.headers.getSetCookie?.() || [loginRes.headers.get('set-cookie')].filter(Boolean);
  const headers = {
    cookie: cookies.map(c => c.split(';')[0]).join('; '),
    'content-type': 'application/json',
    origin: ORIGIN,
    'x-csrf-token': loginJson.csrfToken,
  };

  try {
    const covBefore = await (await fetch(
      `${BASE}/classes/${CLASS_ID}/rag-chunks/coverage?subjectId=${encodeURIComponent(SUBJECT_ID)}`,
      { headers },
    )).json();
    const existingTitles = new Set((covBefore.items || []).map(i => i.title));

    const results = [];
    for (const item of P2_ABOLICAO_REPUBLICA_ITEMS) {
      if (existingTitles.has(item.title)) {
        const found = (covBefore.items || []).find(i => i.title === item.title);
        results.push({ title: item.title, status: 'skipped_existing', id: found?.id || null });
        continue;
      }
      const res = await fetch(`${BASE}/classes/${CLASS_ID}/rag-chunks`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ subjectId: SUBJECT_ID, ...item }),
      });
      if (!res.ok) throw new Error(`Ingestao falhou (${item.title}): HTTP ${res.status} ${await res.text()}`);
      const created = await res.json();
      results.push({
        title: item.title,
        status: 'ingested',
        chunkCount: created.length,
        ids: created.map(c => c.id),
      });
    }

    const covAfter = await (await fetch(
      `${BASE}/classes/${CLASS_ID}/rag-chunks/coverage?subjectId=${encodeURIComponent(SUBJECT_ID)}`,
      { headers },
    )).json();

    console.log(JSON.stringify({
      results,
      activeCount: covAfter.activeCount,
      quarantinedCount: covAfter.quarantinedCount,
      shortIds: covAfter.items.map(i => ({ shortId: i.shortId, theme: i.theme || null, title: i.title })),
    }, null, 2));
  } finally {
    await fetch(`${BASE}/auth/logout`, { method: 'POST', headers }).catch(() => {});
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
