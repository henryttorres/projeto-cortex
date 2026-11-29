import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/password';
const db = new PrismaClient();
async function seed() {
  if (process.env.NODE_ENV === 'production') throw new Error('Seed fictício proibido em produção.');
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 12) throw new Error('Defina DEMO_PASSWORD com pelo menos 12 caracteres.');
  const roles = ['guardian', 'student', 'teacher', 'admin', 'support'] as const;
  const names = ['Ana', 'Lucas', 'Marina', 'Administração', 'Suporte'];
  const emails = ['ana', 'lucas', 'marina', 'admin', 'suporte'];
  const accounts = [];
  for (let i = 0; i < roles.length; i++) {
    const account = await db.account.upsert({ where: { email: `${emails[i]}@demo.cortex.test` }, update: {}, create: { email: `${emails[i]}@demo.cortex.test`, name: names[i], passwordHash: await hashPassword(password), roles: { create: { role: roles[i] } } } });
    accounts.push(account);
  }
  const classA = await db.schoolClass.upsert({ where: { name_period: { name: '2º ano A', period: '2026' } }, update: {}, create: { name: '2º ano A', period: '2026' } });
  const classB = await db.schoolClass.upsert({ where: { name_period: { name: '2º ano B', period: '2026' } }, update: {}, create: { name: '2º ano B', period: '2026' } });
  const lucas = await db.student.upsert({ where: { id: '10000000-0000-4000-8000-000000000001' }, update: {}, create: { id: '10000000-0000-4000-8000-000000000001', name: 'Lucas', accountId: accounts[1].id } });
  const bia = await db.student.upsert({ where: { id: '10000000-0000-4000-8000-000000000002' }, update: {}, create: { id: '10000000-0000-4000-8000-000000000002', name: 'Bia' } });
  for (const [student, turma] of [[lucas, classA], [bia, classB]] as const) {
    await db.guardianLink.upsert({ where: { accountId_studentId: { accountId: accounts[0].id, studentId: student.id } }, update: {}, create: { accountId: accounts[0].id, studentId: student.id, verified: true } });
    await db.enrollment.upsert({ where: { studentId_classId: { studentId: student.id, classId: turma.id } }, update: {}, create: { studentId: student.id, classId: turma.id } });
    if (!await db.agendaEvent.count({ where: { classId: turma.id } })) await db.agendaEvent.create({ data: { classId: turma.id, title: turma.id === classA.id ? 'Oficina de perguntas e fontes' : 'Planejamento de estudos', description: 'Atividade fictícia para validar a integração do Cortéx.', location: 'Sala de aprendizagem', startsAt: new Date('2026-10-13T17:00:00Z'), endsAt: new Date('2026-10-13T18:00:00Z') } });
  }
  await db.teaching.upsert({ where: { accountId_classId: { accountId: accounts[2].id, classId: classA.id } }, update: {}, create: { accountId: accounts[2].id, classId: classA.id } });
  const matematica = await db.subject.upsert({
    where: { classId_name: { classId: classA.id, name: 'Matemática' } },
    update: {},
    create: { classId: classA.id, name: 'Matemática' },
  });
  if (!await db.ragDocumentChunk.count({ where: { classId: classA.id, subjectId: matematica.id } })) {
    await db.ragDocumentChunk.create({
      data: {
        classId: classA.id,
        subjectId: matematica.id,
        title: 'Função afim: coeficientes e raiz',
        sourceName: 'Material sintético de teste',
        chunkIndex: 0,
        content:
          'Uma função afim tem a forma f(x) = ax + b, com a e b reais e a diferente de zero. O coeficiente a indica a taxa de variação: se a é positivo, a função é crescente; se é negativo, é decrescente. O coeficiente b é o valor inicial e marca a interseção da reta com o eixo y, no ponto (0, b). Para encontrar a raiz, resolvemos ax + b = 0 e obtemos x = -b/a. Exemplo: em f(x) = 2x + 3, a raiz é -3/2.',
      },
    });
  }

  const historia = await db.subject.upsert({
    where: { classId_name: { classId: classA.id, name: 'História' } },
    update: {},
    create: { classId: classA.id, name: 'História' },
  });
  if (!await db.ragDocumentChunk.count({ where: { classId: classA.id, subjectId: historia.id } })) {
    await db.ragDocumentChunk.createMany({
      data: [
        {
          classId: classA.id,
          subjectId: historia.id,
          title: 'Constituição de 1824: sistema eleitoral censitário e indireto',
          sourceName: 'Material sintético de teste',
          chunkIndex: 0,
          content:
            'A Constituição Imperial de 1824 instituiu o Poder Moderador e estabeleceu eleições indiretas em dois graus: os cidadãos chamados votantes escolhiam os eleitores de paróquia em assembleias locais, e esses eleitores de província votavam para deputados e senadores. O voto era censitário, exigindo renda líquida anual mínima (100 mil-réis para votantes, 200 mil-réis para eleitores e 400 mil-réis para candidatos a deputado); portanto, nem todo cidadão votava diretamente para deputado, ficando excluídos mulheres, pessoas escravizadas e cidadãos sem a renda exigida.',
        },
        {
          classId: classA.id,
          subjectId: historia.id,
          title: 'Evolução Constitucional Brasileira (1891 a 1988)',
          sourceName: 'Material sintético de teste',
          chunkIndex: 1,
          content:
            'Na passagem da Constituição Republicana de 1891 à Constituição Cidadã de 1988, o direito ao voto foi ampliado gradualmente: em 1891 acabou o critério censitário por renda, embora analfabetos e mulheres continuassem excluídos; em 1932 e na Carta de 1934 consolidou-se o voto feminino e secreto; após períodos autoritários como 1937 e 1967, a Constituição de 1988 consagrou o sufrágio universal direto e secreto, incluindo o voto facultativo para jovens de 16 e 17 anos e para pessoas não alfabetizadas.',
        },
      ],
    });
  }
  for (const [name, role] of [['Supervisor', 'supervisor'], ['Coordenador', 'coordinator'], ['Diretor', 'director'], ['Atendente2', 'support']] as const) {
    await db.account.upsert({ where: { email: `${name.toLowerCase()}@demo.cortex.test` }, update: {}, create: { name, email: `${name.toLowerCase()}@demo.cortex.test`, passwordHash: await hashPassword(password), roles: { create: { role } } } });
  }
  const central = await db.supportTeam.upsert({ where: { name: 'Secretaria Cortéx · Unidade Centro' }, create: { name: 'Secretaria Cortéx · Unidade Centro', isDefault: true }, update: {} });
  const norte = await db.supportTeam.upsert({ where: { name: 'Secretaria Cortéx · Unidade Norte' }, create: { name: 'Secretaria Cortéx · Unidade Norte' }, update: {} });
  for (const [email, role, teamId] of [
    ['suporte', 'support', central.id], ['supervisor', 'supervisor', central.id], ['coordenador', 'coordinator', central.id], ['diretor', 'director', central.id],
    ['atendente2', 'support', norte.id], ['diretor', 'director', norte.id],
  ] as const) {
    const account = await db.account.findUniqueOrThrow({ where: { email: `${email}@demo.cortex.test` } });
    await db.teamMember.upsert({ where: { teamId_accountId: { teamId, accountId: account.id } }, create: { teamId, accountId: account.id, role }, update: {} });
  }
  // Legados permanecem sem equipe; nenhuma atribuição histórica é inventada.
  console.log('Nove contas fictícias e duas equipes preparadas; legados preservados.');
}
seed().finally(() => db.$disconnect());
