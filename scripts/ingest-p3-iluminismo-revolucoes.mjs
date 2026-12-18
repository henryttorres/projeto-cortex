/**
 * Script idempotente de ingestao da fila P3 (Iluminismo, Liberalismo, Nacionalismo, Socialismo,
 * Revolucoes Burguesas/Francesa, Independencias na America e Revolucao Industrial)
 * em Historia - 2o ano A, alinhado aos II e III Bimestres PE e SSA 2 itens 3.1 a 3.5 e 3.9.
 * Utiliza exclusivamente o Single Writer oficial (NestJS POST /api/classes/:classId/rag-chunks).
 */
const BASE = process.env.CORTEX_API_BASE || 'http://127.0.0.1:3001/api';
const ORIGIN = process.env.CORTEX_ORIGIN || 'http://127.0.0.1:5173';
const CLASS_ID = 'a2686ef2-1ffa-4615-8ebb-67cd76af6aa9'; // 2º ano A
const SUBJECT_ID = '7ae80355-3a6d-4c42-b624-1665c4e739ea'; // História

export const P3_ILUMINISMO_REVOLUCOES_ITEMS = [
  {
    title: 'Iluminismo, Liberalismo, Nacionalismo e Socialismo',
    sourceName: 'Textos Iluministas e Pensamento Político Moderno (sécs. XVIII–XIX) — Portal Domínio Público (MEC) & Senado BDSF',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'II Bimestre',
    theme: 'Iluminismo, Liberalismo, Nacionalismo e Socialismo',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'John Locke, Montesquieu, Rousseau, Adam Smith & Karl Marx (Domínio Público / MEC & BDSF)',
    sourceLicense: 'Domínio público (obras dos séculos XVII–XIX) e acervo educacional aberto MEC/BDSF',
    accessedAt: '2026-12-18',
    content:
      'O Iluminismo no século XVIII valorizou a razão contra o absolutismo e o mercantilismo: John Locke defendeu os direitos naturais, Montesquieu propôs a tripartição dos poderes e Jean-Jacques Rousseau formulou a soberania popular. No liberalismo econômico, Adam Smith criticou a intervenção estatal em favor da livre concorrência. No século XIX, após as revoluções burguesas, emergiram o nacionalismo (identidade cultural e unificações nacionais) e o socialismo, nas vertentes utópica e científica (formulada por Karl Marx e Friedrich Engels), crítica da desigualdade gerada pelo capitalismo industrial.',
  },
  {
    title: 'Revoluções Burguesas: Revoluções Inglesas e Revolução Francesa (1789)',
    sourceName: 'Bill of Rights (1689) e Declaração dos Direitos do Homem e do Cidadão (1789) — Biblioteca Virtual de Direitos Humanos USP & Senado Federal',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'II Bimestre',
    theme: 'Revolução Francesa e Revoluções Burguesas',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Parlamento Inglês (1689) & Assembleia Nacional Constituinte Francesa (1789) / BVDH-USP',
    sourceLicense: 'Domínio público (atos históricos de 1689 e 1789) e acervo universitário aberto',
    accessedAt: '2026-12-18',
    content:
      'As revoluções burguesas consolidaram limites ao poder real e a ascensão política da burguesia. Na Inglaterra, a Revolução Puritana e a Revolução Gloriosa (1688) culminaram na Declaração de Direitos (Bill of Rights, 1689), instaurando a monarquia parlamentar. Na França, a Revolução Francesa (1789), iniciada com a Queda da Bastilha e guiada pela Declaração dos Direitos do Homem e do Cidadão aprovada pela Assembleia Nacional Constituinte, aboliu privilégios feudais, passou pela fase jacobina liderada por Maximilien Robespierre e desaguou na Era Napoleônica sob o governo de Napoleão Bonaparte.',
  },
  {
    title: 'Independências na América e Movimentos Emancipacionistas no Brasil',
    sourceName: 'Declaração de Independência dos EUA (1776) e Acervo Emancipacionista — Arquivo Nacional & BVDH-USP',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'II Bimestre',
    theme: 'Independências na América',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Congresso Continental (1776) & Arquivo Nacional (Documentos das Inconfidências e de 1817)',
    sourceLicense: 'Domínio público e acervo histórico público aberto (Arquivo Nacional / BVDH-USP)',
    accessedAt: '2026-12-18',
    content:
      'Influenciadas pelo Iluminismo, as independências americanas romperam o pacto colonial. A Independência dos Estados Unidos (1776) teve sua Declaração redigida por Thomas Jefferson. No Haiti (1804), a única revolução escrava vitoriosa das Américas foi liderada por Toussaint Louverture e concluída por Jean-Jacques Dessalines. Na América Espanhola, lideranças como Simón Bolívar e José de San Martín conduziram as lutas de emancipação. No Brasil colonial, destacaram-se a Inconfidência Mineira (1789, com Tiradentes), a Conjuração Baiana (1798) e a Revolução Pernambucana (1817).',
  },
  {
    title: 'Revolução Industrial e Transformações do Trabalho',
    sourceName: 'Organizador Curricular FGB História (PE) & Acervo Trabalho e Indústria — Secretaria de Educação de PE / Domínio Público MEC',
    scope: 'common_static_base',
    yearLevel: '2º ano EM',
    bimester: 'III Bimestre',
    theme: 'Revolução Industrial e Transformações do Trabalho',
    coverageStatus: 'coberto',
    validationStatus: 'validated',
    sourceAuthor: 'Secretaria de Educação e Esportes de Pernambuco (SEE-PE) & Portal Domínio Público MEC',
    sourceLicense: 'Acervo público educacional aberto e domínio público',
    accessedAt: '2026-12-18',
    content:
      'A Primeira Revolução Industrial iniciou-se na Inglaterra na segunda metade do século XVIII com a mecanização da produção têxtil, os cercamentos rurais e a máquina a vapor aperfeiçoada por James Watt, impulsionada por carvão e ferro. No século XIX, a Segunda Revolução Industrial incorporou eletricidade, aço, química e métodos como taylorismo e fordismo. A transição da manufatura para a fábrica gerou intensa urbanização, longas jornadas e exploração de mulheres e crianças, originando movimentos operários como o ludismo e o cartismo.',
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
    for (const item of P3_ILUMINISMO_REVOLUCOES_ITEMS) {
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
