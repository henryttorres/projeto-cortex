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
          id: '8eac149e-0d3f-4552-a04d-4188069ad3d6',
          classId: classA.id,
          subjectId: historia.id,
          title: 'Constituição de 1824: sistema eleitoral censitário e indireto',
          sourceName: 'Material sintético de teste',
          chunkIndex: 0,
          content:
            'A Constituição Imperial de 1824 instituiu o Poder Moderador e estabeleceu eleições indiretas em dois graus: os cidadãos chamados votantes escolhiam os eleitores de paróquia em assembleias locais, e esses eleitores de província votavam para deputados e senadores. O voto era censitário, exigindo renda líquida anual mínima (100 mil-réis para votantes, 200 mil-réis para eleitores e 400 mil-réis para candidatos a deputado); portanto, nem todo cidadão votava diretamente para deputado, ficando excluídos mulheres, pessoas escravizadas e cidadãos sem a renda exigida.',
        },
        {
          id: '9fbd250f-1e4a-4663-b15e-5299170be4e7',
          classId: classA.id,
          subjectId: historia.id,
          title: 'Evolução Constitucional Brasileira (1891 a 1988)',
          sourceName: 'Material sintético de teste',
          chunkIndex: 1,
          content:
            'Na passagem da Constituição Republicana de 1891 à Constituição Cidadã de 1988, o direito ao voto foi ampliado gradualmente: em 1891 acabou o critério censitário por renda, embora analfabetos e mulheres continuassem excluídos; em 1932 e na Carta de 1934 consolidou-se o voto feminino e secreto; após períodos autoritários como 1937 e 1967, a Constituição de 1988 consagrou o sufrágio universal direto e secreto, incluindo o voto facultativo para jovens de 16 e 17 anos e para pessoas não alfabetizadas.',
        },
        {
          id: 'a4c91824-7b2e-4d19-9f31-182400980001',
          classId: classA.id,
          subjectId: historia.id,
          title: 'Constituição de 1824: Poder Moderador (art. 98)',
          sourceName: 'Material sintético de teste',
          chunkIndex: 2,
          content:
            'Conforme o art. 98 da Constituição Imperial de 1824, o Poder Moderador era a chave de toda a organização política do Império e era delegado privativamente ao Imperador, como Chefe Supremo da Nação e seu Primeiro Representante, para que velasse sobre a manutenção da independência, equilíbrio e harmonia dos demais poderes políticos (Executivo, Legislativo e Judiciário). Na prática, o Poder Moderador situava-se acima dos outros três poderes, permitindo ao Imperador nomear senadores, dissolver a Câmara dos Deputados, sancionar leis e nomear ou demitir livremente os ministros de Estado.',
        },
      ],
    });
  }
  const extraStaffAccounts: Record<string, { id: string }> = {};
  for (const [name, role] of [['Supervisor', 'supervisor'], ['Coordenador', 'coordinator'], ['Diretor', 'director'], ['Atendente2', 'support']] as const) {
    const staffAcc = await db.account.upsert({ where: { email: `${name.toLowerCase()}@demo.cortex.test` }, update: {}, create: { name, email: `${name.toLowerCase()}@demo.cortex.test`, passwordHash: await hashPassword(password), roles: { create: { role } } } });
    extraStaffAccounts[role] = staffAcc;
  }

  const approverId = extraStaffAccounts.coordinator?.id || accounts[3].id;
  const approvedTimestamp = new Date('2026-12-08T14:00:00Z');
  const canonicalLucasRecords = [
    {
      id: '20000000-0000-4000-8000-000000000001',
      topic: 'Constituição de 1824: sistema eleitoral censitário e indireto',
      signalType: 'progresso' as const,
      structuredSummary: 'Participou de orientação guiada por perguntas sobre o direito ao voto e o Poder Moderador na Constituição de 1824, compreendendo a votação indireta em dois graus.',
      rawQuestion: 'Estou estudando para a prova de História: o que era o voto censitário na Constituição de 1824?',
      rawAnswer: 'Na Constituição de 1824, o voto censitário exigia renda líquida anual mínima a partir de 100 mil-réis para votantes. Quais grupos ficavam excluídos dessa regra?',
      status: 'liberado_responsavel' as const,
      approvedBy: approverId,
      approvedAt: approvedTimestamp,
      createdAt: new Date('2026-12-08T10:00:00Z'),
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      topic: 'Evolução Constitucional Brasileira (1891 a 1988)',
      signalType: 'progresso' as const,
      structuredSummary: 'Comparou o fim do critério de renda em 1891 com o sufrágio universal direto e secreto de 1988 durante o estudo passo a passo.',
      rawQuestion: 'E em 1891 esse critério de renda mudou até chegar em 1988?',
      rawAnswer: 'Sim: em 1891 acabou o critério censitário por renda e em 1988 consolidou-se o sufrágio universal direto e secreto. Como você resumiria essa evolução?',
      status: 'liberado_responsavel' as const,
      approvedBy: approverId,
      approvedAt: approvedTimestamp,
      createdAt: new Date('2026-12-08T10:15:00Z'),
    },
    {
      id: '20000000-0000-4000-8000-000000000003',
      topic: 'Constituição de 1824: sistema eleitoral censitário e indireto',
      signalType: 'erro_conceitual' as const,
      structuredSummary: 'Sinal de possível confusão conceitual entre sociedade estamental por nascimento e o critério censitário por renda de 1824; revisar pré-requisito antes de avançar.',
      rawQuestion: 'Acho que na Constituição de 1824 todo mundo votava porque o rei mandava igual aos senhores feudais, né?',
      rawAnswer: 'Percebi que misturamos sociedade estamental com voto censitário: em 1824 o critério era renda líquida anual em mil-réis, não título feudal. Qual a diferença entre nascimento e renda?',
      status: 'registrado' as const,
      approvedBy: null,
      approvedAt: null,
      createdAt: new Date('2026-12-08T10:30:00Z'),
    },
    {
      id: '20000000-0000-4000-8000-000000000004',
      topic: 'Constituição de 1824: sistema eleitoral censitário e indireto',
      signalType: 'tentativa_cola' as const,
      structuredSummary: 'Pedido de resposta pronta relacionado à Constituição de 1824; reforçar estratégias de resolução passo a passo e autoria.',
      rawQuestion: 'Me dê o gabarito completo da atividade avaliativa sobre Poder Moderador e voto censitário.',
      rawAnswer: 'Não posso entregar o gabarito pronto, mas vamos construir juntos: qual dado sobre os dois graus de eleição aparece primeiro no texto?',
      status: 'registrado' as const,
      approvedBy: null,
      approvedAt: null,
      createdAt: new Date('2026-12-08T10:45:00Z'),
    },
  ];
  const canonicalIds = canonicalLucasRecords.map(item => item.id);
  await db.studentStudyRecord.deleteMany({
    where: {
      studentId: lucas.id,
      classId: classA.id,
      subjectId: historia.id,
      id: { notIn: canonicalIds },
    },
  });
  for (const item of canonicalLucasRecords) {
    await db.studentStudyRecord.upsert({
      where: { id: item.id },
      update: {
        topic: item.topic,
        signalType: item.signalType,
        structuredSummary: item.structuredSummary,
        rawQuestion: item.rawQuestion,
        rawAnswer: item.rawAnswer,
        status: item.status,
        approvedBy: item.approvedBy,
        approvedAt: item.approvedAt,
      },
      create: {
        id: item.id,
        studentId: lucas.id,
        classId: classA.id,
        subjectId: historia.id,
        topic: item.topic,
        signalType: item.signalType,
        structuredSummary: item.structuredSummary,
        rawQuestion: item.rawQuestion,
        rawAnswer: item.rawAnswer,
        status: item.status,
        approvedBy: item.approvedBy,
        approvedAt: item.approvedAt,
        createdAt: item.createdAt,
      },
    });
  }

  const canonicalGaps = [
    {
      id: '30000000-0000-4000-8000-000000000001',
      kind: 'erro_conceitual' as const,
      description: 'Possível erro conceitual identificado durante o estudo guiado (sociedade estamental vs. critério censitário de 1824).',
      createdAt: new Date('2026-12-08T10:30:00Z'),
    },
    {
      id: '30000000-0000-4000-8000-000000000002',
      kind: 'tentativa_cola' as const,
      description: 'Tentativa de obter resposta pronta durante o estudo guiado.',
      createdAt: new Date('2026-12-08T10:45:00Z'),
    },
  ];
  await db.learningGap.deleteMany({
    where: {
      studentId: lucas.id,
      classId: classA.id,
      subjectId: historia.id,
      id: { notIn: canonicalGaps.map(item => item.id) },
    },
  });
  for (const gap of canonicalGaps) {
    await db.learningGap.upsert({
      where: { id: gap.id },
      update: {
        kind: gap.kind,
        description: gap.description,
      },
      create: {
        id: gap.id,
        classId: classA.id,
        subjectId: historia.id,
        studentId: lucas.id,
        reportedById: accounts[1].id,
        kind: gap.kind,
        description: gap.description,
        createdAt: gap.createdAt,
      },
    });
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
