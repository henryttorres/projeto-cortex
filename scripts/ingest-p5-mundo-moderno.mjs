/**
 * Script idempotente de ingestao da fila P5 (Crise do seculo XIV, Expansao Islamica e Imperio Otomano,
 * Feudalismo e Cruzadas, Absolutismo, Renascimento, Reformas, Contrarreforma e Grandes Navegacoes)
 * em Historia - 2o ano A, alinhado ao I Bimestre PE e SSA 2 itens 1.1 a 1.8.
 * Utiliza exclusivamente o Single Writer oficial (NestJS POST /api/classes/:classId/rag-chunks).
 */
const BASE = process.env.CORTEX_API_BASE || 'http://127.0.0.1:3001/api';
const ORIGIN = process.env.CORTEX_ORIGIN || 'http://127.0.0.1:5173';
const CLASS_ID = 'a2686ef2-1ffa-4615-8ebb-67cd76af6aa9'; // 2º ano A
const SUBJECT_ID = '7ae80355-3a6d-4c42-b624-1665c4e739ea'; // História

export const P5_MUNDO_MODERNO_ITEMS = [
  {
    title: 'Feudalismo, Cruzadas e Crise do Século XIV',
    sourceName: 'Organizador Curricular FGB História (PE) & Acervo Transição Medieval-Moderna — SEE-PE / Portal Domínio Público MEC',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'I Bimestre',
    theme: 'Feudalismo, Cruzadas e Crise do Século XIV',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Secretaria de Educação e Esportes de Pernambuco (SEE-PE) & Portal Domínio Público MEC',
    sourceLicense: 'Acervo público educacional aberto (SEE-PE / MEC)',
    accessedAt: '2026-12-18',
    content:
      'O feudalismo organizou a Europa Ocidental medieval em torno do poder descentralizado dos senhores feudais, das relações de suserania e vassalagem e do trabalho servil no feudo. A partir do século XI, as Cruzadas, convocadas pelo Papa Urbano II, ampliaram o contato entre Ocidente e Oriente, estimulando o renascimento comercial e urbano e o fortalecimento da burguesia mercantil. No século XIV, a crise do feudalismo aprofundou-se com a Grande Fome, a Peste Negra, revoltas camponesas (jacqueries) e a Guerra dos Cem Anos.',
  },
  {
    title: 'Expansão Islâmica e Império Turco Otomano',
    sourceName: 'Organizador Curricular FGB História (PE) & Matriz SSA 2 (Anexo IV) — SEE-PE / UPE',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'I Bimestre',
    theme: 'Expansão Islâmica e Império Otomano',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Secretaria de Educação e Esportes de Pernambuco (SEE-PE) & Universidade de Pernambuco (UPE)',
    sourceLicense: 'Acervo público institucional aberto (SEE-PE / UPE)',
    accessedAt: '2026-12-18',
    content:
      'A Expansão Islâmica, iniciada no século VII a partir dos ensinamentos de Maomé na Península Arábica, consolidou califados do Oriente Médio e Norte da África à Península Ibérica, com intensa produção científica, filosófica e comercial. Nos séculos seguintes, o Império Turco Otomano expandiu-se e culminou na conquista de Constantinopla em 1453, comandada pelo sultão Maomé II (Mehmed II), passando a controlar rotas estratégicas do Mediterrâneo Oriental e impulsionando os reinos europeus a buscar caminhos oceânicos até as Índias.',
  },
  {
    title: 'Estados Nacionais, Absolutismo e Grandes Navegações',
    sourceName: 'Carta de Pero Vaz de Caminha (1500) & Acervo Luso-Brasileiro — Portal Domínio Público (MEC) & Arquivo Nacional',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'I Bimestre',
    theme: 'Absolutismo e Grandes Navegações',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Pero Vaz de Caminha (1500) & Arquivo Nacional / Portal Domínio Público MEC',
    sourceLicense: 'Domínio público (documento histórico de 1500) e acervo público aberto',
    accessedAt: '2026-12-18',
    content:
      'Na Idade Moderna, a aliança entre reis e burguesia formou os Estados Nacionais e o Absolutismo monárquico, teorizado por Nicolau Maquiavel, Thomas Hobbes e Jacques-Bénigne Bossuet (direito divino dos reis), associado ao mercantilismo e ao governo de Luís XIV na França. Esse poder centralizado financiou as Grandes Navegações dos séculos XV e XVI, com pioneirismo de Portugal e Espanha: destacaram-se a viagem de Vasco da Gama às Índias (1498), a chegada de Cristóvão Colombo à América (1492) e a expedição de Pedro Álvares Cabral ao Brasil (1500), registrada na Carta de Pero Vaz de Caminha.',
  },
  {
    title: 'Renascimento Cultural, Reformas Protestantes e Contrarreforma',
    sourceName: 'Organizador Curricular FGB História (PE) & Acervo Humanismo e Reforma — SEE-PE / Portal Domínio Público MEC',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'I Bimestre',
    theme: 'Renascimento, Reformas e Contrarreforma',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Secretaria de Educação e Esportes de Pernambuco (SEE-PE) & Portal Domínio Público MEC',
    sourceLicense: 'Acervo público educacional aberto e domínio público',
    accessedAt: '2026-12-18',
    content:
      'O Renascimento Cultural e Científico (séculos XIV a XVI) promoveu o humanismo, o antropocentrismo, o racionalismo e a valorização da Antiguidade Clássica, destacando-se Leonardo da Vinci, Michelangelo e Galileu Galilei. No campo religioso, a Reforma Protestante foi iniciada por Martinho Lutero (95 Teses, 1517) contra a venda de indulgências e desdobrou-se no calvinismo de João Calvino e no anglicanismo de Henrique VIII. Em resposta, a Igreja Católica promoveu a Contrarreforma, conduzida pelo Concílio de Trento e pela Companhia de Jesus.',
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
    for (const item of P5_MUNDO_MODERNO_ITEMS) {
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
