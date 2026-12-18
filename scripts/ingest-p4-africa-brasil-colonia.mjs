/**
 * Script idempotente de ingestao da fila P4 (Africa nos secs. XV-XVIII, Trafico Atlantico e Resistencias,
 * Povos Indigenas, Brasil Colonia, Economia Acucareira, Mineracao e Crise do Sistema Colonial)
 * em Historia - 2o ano A, alinhado aos I e II Bimestres PE e SSA 2 itens 2.1 a 2.5 e 4.1 a 4.5.
 * Utiliza exclusivamente o Single Writer oficial (NestJS POST /api/classes/:classId/rag-chunks).
 */
const BASE = process.env.CORTEX_API_BASE || 'http://127.0.0.1:3001/api';
const ORIGIN = process.env.CORTEX_ORIGIN || 'http://127.0.0.1:5173';
const CLASS_ID = 'a2686ef2-1ffa-4615-8ebb-67cd76af6aa9'; // 2º ano A
const SUBJECT_ID = '7ae80355-3a6d-4c42-b624-1665c4e739ea'; // História

export const P4_AFRICA_COLONIA_ITEMS = [
  {
    title: 'África (sécs. XV–XVIII), Tráfico Atlântico e Resistências à Escravidão',
    sourceName: 'Acervo Escravidão, Tráfico Atlântico e Quilombo dos Palmares — Arquivo Nacional (MAPA / Gov.br) & Fundação Cultural Palmares',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'I Bimestre',
    theme: 'África, Tráfico Atlântico e Resistências',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Arquivo Nacional (Memória da Administração Pública Brasileira — MAPA) & Fundação Cultural Palmares / MEC',
    sourceLicense: 'Acervo público institucional aberto (Gov.br / Lei nº 12.527/2011) e domínio público',
    accessedAt: '2026-12-18',
    content:
      'Entre os séculos XV e XVIII, sociedades africanas diversas como os reinos do Mali, Songai, Congo e cidades iorubás mantinham redes políticas e comerciais próprias antes da intensificação do tráfico atlântico europeu de pessoas escravizadas para as Américas. No Brasil colonial, a população negra resistiu continuamente por meio de fugas, revoltas, manutenção de culturas e formação de quilombos. O principal foco de resistência foi o Quilombo dos Palmares, na Serra da Barriga (então Capitania de Pernambuco), liderado por Ganga Zumba, Zumbi dos Palmares e Dandara.',
  },
  {
    title: 'Povos Indígenas no Brasil e em Pernambuco Colonial',
    sourceName: 'Acervo Povos Indígenas e Conquista Colonial — Arquivo Nacional (MAPA / Gov.br) & Organizador Curricular FGB História (SEE-PE)',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'I Bimestre',
    theme: 'Povos Indígenas no Brasil e em Pernambuco',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Arquivo Nacional (MAPA / Gov.br) & Secretaria de Educação e Esportes de Pernambuco (SEE-PE)',
    sourceLicense: 'Acervo público institucional aberto (Gov.br / SEE-PE)',
    accessedAt: '2026-12-18',
    content:
      'Antes da colonização portuguesa, o território brasileiro era habitado por milhões de indígenas de múltiplos troncos linguísticos, como tupi-guarani e macro-jê; em Pernambuco destacavam-se povos como Caeté, Tabajara, Potiguara e Fulni-ô. A colonização impôs epidemias, guerras justas, escravização indígena e o aldeamento missionário jesuítico, gerando alianças estratégicas e fortes resistências armadas contra a ocupação colonial, a exemplo da Confederação dos Tamoios e da Guerra dos Bárbaros (Confederação dos Cariris) no sertão nordestino.',
  },
  {
    title: 'Brasil Colônia: Administração Colonial e Economia Açucareira',
    sourceName: 'História Luso-Brasileira: Capitanias, Governo-Geral e Economia Açucareira — Arquivo Nacional (MAPA / Gov.br)',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'II Bimestre',
    theme: 'Brasil Colônia — Administração e Economia Açucareira',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Arquivo Nacional (Memória da Administração Pública Brasileira — MAPA / Gov.br)',
    sourceLicense: 'Acervo público institucional aberto (Gov.br / Lei nº 12.527/2011)',
    accessedAt: '2026-12-18',
    content:
      'Para administrar e colonizar o Brasil, a Coroa Portuguesa instituiu em 1534 as Capitanias Hereditárias, criadas por Dom João III, e em 1549 o Governo-Geral, iniciado por Tomé de Sousa com apoio das Câmaras Municipais dominadas pelos senhores de engenho. A economia açucareira baseou-se no modelo de plantation (latifúndio, monocultura exportadora e trabalho escravizado), tendo destaque na Capitania de Pernambuco sob Duarte Coelho. Entre 1630 e 1654, o Nordeste enfrentou o domínio holandês, marcado pelo governo de Maurício de Nassau e pela Insurreição Pernambucana.',
  },
  {
    title: 'Mineração no Século XVIII, Reformas Pombalinas e Crise do Sistema Colonial',
    sourceName: 'Acervo da Mineração Colonial e Reformas Pombalinas — Arquivo Nacional (MAPA) & Biblioteca Digital do Senado Federal (BDSF)',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'II Bimestre',
    theme: 'Brasil Colônia — Mineração e Crise Colonial',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Arquivo Nacional (MAPA) & Senado Federal (BDSF — Acervo Histórico Luso-Brasileiro)',
    sourceLicense: 'Acervo público institucional aberto (Gov.br / BDSF)',
    accessedAt: '2026-12-18',
    content:
      'No século XVIII, a descoberta de ouro e diamantes em Minas Gerais, Goiás e Mato Grosso deslocou o eixo econômico da colônia para o Centro-Sul e motivou a transferência da capital de Salvador para o Rio de Janeiro em 1763. A Coroa fiscalizou a extração pela Intendência das Minas e pela cobrança do quinto e da derrama, impulsionando a urbanização e o barroco mineiro com artistas como Aleijadinho. As Reformas Pombalinas, conduzidas pelo Marquês de Pombal, expulsaram os jesuítas, reforçaram o controle metropolitano e agravaram a crise do sistema colonial.',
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
    for (const item of P4_AFRICA_COLONIA_ITEMS) {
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
      shortIds: covAfter.items.slice(-4).map(i => ({ shortId: i.shortId, theme: i.theme || null, title: i.title })),
    }, null, 2));
  } finally {
    await fetch(`${BASE}/auth/logout`, { method: 'POST', headers }).catch(() => {});
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
