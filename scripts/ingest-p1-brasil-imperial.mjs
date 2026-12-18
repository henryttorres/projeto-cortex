/**
 * Script idempotente de ingestao da fila P1 (Brasil Imperial) em Historia - 2o ano A.
 * Utiliza exclusivamente o Single Writer oficial (NestJS POST /api/classes/:classId/rag-chunks).
 */
const BASE = process.env.CORTEX_API_BASE || 'http://127.0.0.1:3001/api';
const ORIGIN = process.env.CORTEX_ORIGIN || 'http://127.0.0.1:5173';
const CLASS_ID = 'a2686ef2-1ffa-4615-8ebb-67cd76af6aa9'; // 2º ano A
const SUBJECT_ID = '7ae80355-3a6d-4c42-b624-1665c4e739ea'; // História

export const P1_BRASIL_IMPERIAL_ITEMS = [
  {
    title: 'Primeiro Reinado (1822–1831): Independência, Constituição de 1824 e Abdicação',
    sourceName: 'Constituição Política do Império do Brazil (1824) — Câmara dos Deputados / Senado Federal (constituicao-35041)',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'III Bimestre',
    theme: 'Brasil Imperial — Primeiro Reinado',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Império do Brazil / Câmara dos Deputados & Senado Federal (Octaciano Nogueira, BDSF id/137569)',
    sourceLicense: 'Domínio público (Lei nº 9.610/1998, art. 8º, IV) e acervo público legislativo',
    accessedAt: '2026-12-18',
    content:
      'O Primeiro Reinado (1822–1831) foi inaugurado com a Independência do Brasil e liderado por Dom Pedro I. Após dissolver a Assembleia Constituinte de 1823 na chamada Noite da Agonia, Dom Pedro I outorgou a Constituição de 1824, que concentrou autoridade no Poder Moderador. Desgastado pela Guerra da Cisplatina, pelo endividamento externo, pela oposição liberal e pela Noite das Garrafadas, Dom Pedro I abdicou ao trono em 7 de abril de 1831 em favor de seu filho menor, Pedro de Alcântara.',
  },
  {
    title: 'Período Regencial (1831–1840): Ato Adicional de 1834, Revoltas e Maioridade',
    sourceName: 'Lei nº 16, de 12 de agosto de 1834 (Ato Adicional) — Câmara dos Deputados (lei-16-12-agosto-1834)',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'III Bimestre',
    theme: 'Brasil Imperial — Período Regencial',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Assembleia Geral Legislativa do Império / Câmara dos Deputados (Portal Legislação)',
    sourceLicense: 'Domínio público (Lei nº 9.610/1998, art. 8º, IV)',
    accessedAt: '2026-12-18',
    content:
      'Durante o Período Regencial (1831–1840), em razão da menoridade de Dom Pedro II, o Brasil foi governado por regências em meio a disputas entre liberais moderados, exaltados e restauradores. O Ato Adicional de 1834 (Lei nº 16/1834), promulgado pela Regência Permanente, criou as Assembleias Legislativas Provinciais, instituiu a Regência Una eletiva (chefiada por Diogo Antônio Feijó e depois por Pedro de Araújo Lima) e suspendeu o Conselho de Estado. A eclosão de revoltas como Cabanagem, Farroupilha, Sabinada, Balaiada e Revolta dos Malês levou ao Golpe da Maioridade em 1840.',
  },
  {
    title: 'Segundo Reinado (1840–1889): Dom Pedro II, Parlamentarismo e Economia Cafeeira',
    sourceName: 'Acervo Legislativo e Histórico do Império — Biblioteca Digital do Senado Federal (BDSF)',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'III Bimestre',
    theme: 'Brasil Imperial — Segundo Reinado',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Senado Federal (Revista de Informação Legislativa / Falas do Trono, BDSF)',
    sourceLicense: 'Acervo público aberto institucional e domínio público',
    accessedAt: '2026-12-18',
    content:
      'O Segundo Reinado (1840–1889) foi governado por Dom Pedro II após o Golpe da Maioridade. Na política, consolidou-se o chamado parlamentarismo às avessas, no qual Dom Pedro II, por meio do Poder Moderador, nomeava o Presidente do Conselho de Ministros e alternava os partidos Liberal e Conservador no gabinete. Na economia, o café liderou as exportações no Vale do Paraíba e no Oeste Paulista, junto à Tarifa Alves Branco (1844), à Lei Eusébio de Queirós (1850) e à Lei de Terras (1850), antes da Guerra do Paraguai (1864–1870) e da crise final da monarquia.',
  },
  {
    title: 'Pernambuco no Império: Confederação do Equador (1824) e Revolução Praieira (1848–1850)',
    sourceName: '200 anos da Confederação do Equador (TD nº 332/2024) e Acervo Praieira — Senado Federal (BDSF id/659132)',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'III Bimestre',
    theme: 'Brasil Imperial — Pernambuco no Império',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Consultoria Legislativa do Senado Federal (TD 332, 2024) & Figueira de Mello (BDSF)',
    sourceLicense: 'Publicação institucional aberta (Senado Federal) e domínio público (obras históricas BDSF)',
    accessedAt: '2026-12-18',
    content:
      'Em Pernambuco no Império, duas grandes insurreições marcaram a resistência provincial ao poder central. Em 1824, a Confederação do Equador foi liderada por Frei Caneca e Manuel de Carvalho Pais de Andrade em reação ao fechamento da Constituinte e à outorga constitucional de Dom Pedro I, defendendo autonomia federalista no Nordeste até ser derrotada por tropas imperiais. Já no Segundo Reinado, a Revolução Praieira (1848–1850), liderada por liberais da Praia como Pedro Ivo e Borges da Fonseca no Manifesto ao Mundo (1849), enfrentou o monopólio político dos Cavalcanti e o monopólio comercial português no Recife, exigindo voto universal e liberdade de imprensa antes de ser derrotada em 1850.',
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
    for (const item of P1_BRASIL_IMPERIAL_ITEMS) {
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

    console.log(JSON.stringify({ results, coverageAfter: covAfter }, null, 2));
  } finally {
    await fetch(`${BASE}/auth/logout`, { method: 'POST', headers }).catch(() => {});
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
