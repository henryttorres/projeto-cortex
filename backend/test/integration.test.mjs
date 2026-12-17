import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../dist/app.js';
import { digest, hashPassword } from '../dist/password.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { firstValueFrom, take } from 'rxjs';
import { OfficeTelemetryService } from '../dist/office-telemetry.js';
import { checkNotebookLmAvailability, clearNotebookLmProbeCache } from '../dist/subjects.js';

const db = new PrismaClient();
const origin = process.env.WEB_ORIGIN;
let app, server, ana, lucas, marina, admin, suporte, coordinator, director, csrfAna, csrfLucas, csrfMarina, csrfAdmin, csrfCoordinator, csrfDirector, classA, classB, hidden, created, createdOfficeChatSubject;
const createdStudySubjectIds = [];
const createdActionSubjectIds = [];
const createdActionPlanIds = [];
const createdActionGuardianIds = [];
const createdTestSessionIds = [];
const createdOfficeSeedRunIds = [];
const lucasId = '10000000-0000-4000-8000-000000000001';
const biaId = '10000000-0000-4000-8000-000000000002';
const publicationId = randomUUID();
async function signIn(name) {
  const agent = request.agent(server);
  const res = await agent.post('/api/auth/login').set('Origin', origin).send({ email: `${name}@demo.cortex.test`, password: process.env.DEMO_PASSWORD }).expect(201);
  assert.ok(res.headers['set-cookie'][0].includes('HttpOnly'));
  assert.ok(res.headers['set-cookie'][0].includes('SameSite=Strict'));
  assert.equal(res.body.user.passwordHash, undefined);
  return [agent, res.body.csrfToken];
}
function cookieAgent(token) {
  const withCookie = method => path => request(server)[method](path).set('Cookie', `cortex_session=${token}`);
  return { get: withCookie('get'), post: withCookie('post'), patch: withCookie('patch') };
}
async function issueTestSession(accountId) {
  const token = randomBytes(32).toString('hex');
  const csrfToken = randomBytes(32).toString('hex');
  const session = await db.session.create({
    data: {
      accountId,
      tokenHash: digest(token),
      csrfHash: digest(csrfToken),
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  createdTestSessionIds.push(session.id);
  return [cookieAgent(token), csrfToken];
}
before(async () => {
  app = await createApp(); server = app.getHttpServer();
  [ana, csrfAna] = await signIn('ana');
  [lucas, csrfLucas] = await signIn('lucas');
  [marina, csrfMarina] = await signIn('marina');
  [admin, csrfAdmin] = await signIn('admin');
  [suporte] = await signIn('suporte');
  const coordinatorAccount = await db.account.findUniqueOrThrow({ where: { email: 'coordenador@demo.cortex.test' } });
  const directorAccount = await db.account.findUniqueOrThrow({ where: { email: 'diretor@demo.cortex.test' } });
  [coordinator, csrfCoordinator] = await issueTestSession(coordinatorAccount.id);
  [director, csrfDirector] = await issueTestSession(directorAccount.id);
  classA = await db.schoolClass.findFirstOrThrow({ where: { name: '2º ano A' } });
  classB = await db.schoolClass.findFirstOrThrow({ where: { name: '2º ano B' } });
  const account = await db.account.findUniqueOrThrow({ where: { email: 'ana@demo.cortex.test' } });
  hidden = await db.student.create({ data: { name: 'Teste vínculo não verificado', guardians: { create: { accountId: account.id, verified: false } } } });
});
after(async () => {
  if (createdActionPlanIds.length) await db.pedagogicalActionPlan.deleteMany({ where: { id: { in: createdActionPlanIds } } });
  if (createdActionSubjectIds.length) await db.subject.deleteMany({ where: { id: { in: createdActionSubjectIds } } });
  if (createdActionGuardianIds.length) await db.account.deleteMany({ where: { id: { in: createdActionGuardianIds } } });
  if (createdTestSessionIds.length) await db.session.deleteMany({ where: { id: { in: createdTestSessionIds } } });
  await db.communication.deleteMany({ where: { id: publicationId } });
  if (created) await db.agendaEvent.deleteMany({ where: { id: created } });
  if (createdOfficeSeedRunIds.length) await db.agentSeedRun.deleteMany({ where: { id: { in: createdOfficeSeedRunIds } } });
  if (createdOfficeChatSubject) await db.subject.deleteMany({ where: { id: createdOfficeChatSubject } });
  if (createdStudySubjectIds.length) await db.subject.deleteMany({ where: { id: { in: createdStudySubjectIds } } });
  if (hidden) await db.student.deleteMany({ where: { id: hidden.id } });
  await app?.close(); await db.$disconnect();
});
test('visitante não lê agenda e cookie adulterado não autentica', async () => {
  await request(server).get(`/api/students/${lucasId}/agenda`).expect(401);
  await request(server).get('/api/auth/me').set('Cookie', `cortex_session=${'a'.repeat(64)}`).expect(401);
});
test('login inválido e campo de privilégio enviado pelo cliente são recusados', async () => {
  await request(server).post('/api/auth/login').set('Origin', origin).send({ email: 'ana@demo.cortex.test', password: 'incorreta' }).expect(401);
  await request(server).post('/api/auth/login').set('Origin', origin).send({ email: 'ana@demo.cortex.test', password: process.env.DEMO_PASSWORD, role: 'admin' }).expect(400);
});
test('responsável lista apenas vínculos verificados; aluno não acessa colega', async () => {
  const res = await ana.get('/api/students').expect(200);
  assert.deepEqual(res.body.map(s => s.name).sort(), ['Bia', 'Lucas']);
  await ana.get(`/api/students/${hidden.id}/agenda`).expect(404);
  await lucas.get(`/api/students/${biaId}/agenda`).expect(404);
  const own = await lucas.get('/api/students').expect(200);
  assert.deepEqual(own.body.map(s => s.id), [lucasId]);
});
test('suporte não recebe dados acadêmicos; professora não acessa outra turma', async () => {
  assert.deepEqual((await suporte.get('/api/students').expect(200)).body, []);
  await suporte.get(`/api/students/${lucasId}/agenda`).expect(404);
  await marina.get(`/api/classes/${classB.id}/agenda`).expect(404);
});
test('CSRF, origem externa, perfil e datas inválidas bloqueiam escrita', async () => {
  const event = { title: 'Teste controlado', description: '', location: 'Sala', startsAt: '2026-10-15T15:00:00Z', endsAt: '2026-10-15T16:00:00Z' };
  await marina.post(`/api/classes/${classA.id}/agenda`).set('Origin', origin).send(event).expect(403);
  await marina.post(`/api/classes/${classA.id}/agenda`).set('Origin', 'https://invalid.example').set('X-CSRF-Token', csrfMarina).send(event).expect(403);
  await ana.post(`/api/classes/${classA.id}/agenda`).set('Origin', origin).set('X-CSRF-Token', csrfAna).send(event).expect(403);
  await marina.post(`/api/classes/${classB.id}/agenda`).set('Origin', origin).set('X-CSRF-Token', csrfMarina).send(event).expect(404);
  await marina.post(`/api/classes/${classA.id}/agenda`).set('Origin', origin).set('X-CSRF-Token', csrfMarina).send({ ...event, endsAt: event.startsAt }).expect(400);
  await marina.post(`/api/classes/${classA.id}/agenda`).set('Origin', origin).set('X-CSRF-Token', csrfMarina).send({ ...event, title: '   ' }).expect(400);
});
test('sessão expirada e conta desativada não dão acesso', async () => {
  const token = randomBytes(32).toString('hex');
  const account = await db.account.create({ data: { name: 'Teste expiração', email: `teste-${token.slice(0,12)}@demo.cortex.test`, passwordHash: await hashPassword(token), active: false, sessions: { create: { tokenHash: digest(token), csrfHash: digest('teste'), expiresAt: new Date(Date.now() + 60000) } } } });
  try {
    await request(server).get('/api/auth/me').set('Cookie', `cortex_session=${token}`).expect(401);
    await db.account.update({ where: { id: account.id }, data: { active: true } });
    await db.session.updateMany({ where: { accountId: account.id }, data: { expiresAt: new Date(Date.now() - 60000) } });
    await request(server).get('/api/auth/me').set('Cookie', `cortex_session=${token}`).expect(401);
  } finally { await db.account.delete({ where: { id: account.id } }); }
});
test('professora grava; família lê do PostgreSQL; turma de Bia não recebe', async () => {
  const res = await marina.post(`/api/classes/${classA.id}/agenda`).set('Origin', origin).set('X-CSRF-Token', csrfMarina).send({ title: 'Integração verificada', description: 'Registro sintético removido após o teste.', location: 'Laboratório', startsAt: '2026-10-15T15:00:00Z', endsAt: '2026-10-15T16:00:00Z' }).expect(201);
  created = res.body.id;
  assert.ok(await db.agendaEvent.findUnique({ where: { id: created } }));
  const list = await ana.get(`/api/students/${lucasId}/agenda`).expect(200);
  assert.ok(list.body.some(e => e.id === created));
  assert.ok(!(await ana.get(`/api/students/${biaId}/agenda`).expect(200)).body.some(e => e.id === created));
  const freshClient = new PrismaClient();
  try { assert.equal((await freshClient.agendaEvent.findUniqueOrThrow({ where: { id: created } })).title, 'Integração verificada'); }
  finally { await freshClient.$disconnect(); }
});
test('comunicados recusam visitantes, suporte, turma alheia, CSRF e campos extras', async () => {
  const payload = { publicationId, title: 'Aviso de integração', message: 'Mensagem fictícia para verificar vínculos e persistência.' };
  await request(server).get(`/api/students/${lucasId}/communications`).expect(401);
  await suporte.get(`/api/students/${lucasId}/communications`).expect(404);
  await marina.get(`/api/classes/${classB.id}/communications`).expect(404);
  await ana.get(`/api/students/${hidden.id}/communications`).expect(404);
  await marina.post(`/api/classes/${classA.id}/communications`).set('Origin', origin).send(payload).expect(403);
  await ana.post(`/api/classes/${classA.id}/communications`).set('Origin', origin).set('X-CSRF-Token', csrfAna).send(payload).expect(403);
  await marina.post(`/api/classes/${classB.id}/communications`).set('Origin', origin).set('X-CSRF-Token', csrfMarina).send(payload).expect(404);
  for (const invalid of [{ ...payload, authorId: randomUUID() }, { ...payload, title: '   ' }, { ...payload, message: 'x'.repeat(5001) }]) {
    await marina.post(`/api/classes/${classA.id}/communications`).set('Origin', origin).set('X-CSRF-Token', csrfMarina).send(invalid).expect(400);
  }
  assert.equal(await db.communication.count({ where: { id: publicationId } }), 0);
});
test('publicação é persistida e repetição concorrente não duplica; alteração do mesmo ID é recusada', async () => {
  const payload = { publicationId, title: 'Aviso de integração', message: 'Mensagem fictícia para verificar vínculos e persistência.' };
  const publish = body => marina.post(`/api/classes/${classA.id}/communications`).set('Origin', origin).set('X-CSRF-Token', csrfMarina).send(body);
  const results = await Promise.all([publish(payload).expect(201), publish(payload).expect(201)]);
  assert.deepEqual(results[0].body, results[1].body);
  assert.equal(results[0].body.author.name, 'Marina');
  assert.equal(results[0].body.author.email, undefined);
  assert.equal(results[0].body.authorId, undefined);
  assert.equal(await db.communication.count({ where: { id: publicationId } }), 1);
  await publish({ ...payload, message: 'Conteúdo diferente com o mesmo identificador.' }).expect(409);
  const fresh = new PrismaClient();
  try { assert.equal((await fresh.communication.findUniqueOrThrow({ where: { id: publicationId } })).message, payload.message); }
  finally { await fresh.$disconnect(); }
});
test('lista e detalhe de comunicado respeitam matrícula, estudante e vínculo de turma', async () => {
  assert.ok((await ana.get(`/api/students/${lucasId}/communications`).expect(200)).body.some(c => c.id === publicationId));
  assert.ok(!(await ana.get(`/api/students/${biaId}/communications`).expect(200)).body.some(c => c.id === publicationId));
  await ana.get(`/api/students/${lucasId}/communications/${publicationId}`).expect(200);
  await lucas.get(`/api/students/${lucasId}/communications/${publicationId}`).expect(200);
  await lucas.get(`/api/students/${biaId}/communications/${publicationId}`).expect(404);
  await ana.get(`/api/students/${biaId}/communications/${publicationId}`).expect(404);
  await marina.get(`/api/classes/${classB.id}/communications/${publicationId}`).expect(404);
  await suporte.get(`/api/classes/${classA.id}/communications/${publicationId}`).expect(404);
  const synthetic = await db.student.create({ data: { name: 'Teste matrícula inativa', enrollments: { create: { classId: classA.id, active: false } }, guardians: { create: { accountId: hidden.guardians?.[0]?.accountId || (await db.account.findUniqueOrThrow({ where: { email: 'ana@demo.cortex.test' } })).id, verified: true } } } });
  try {
    assert.deepEqual((await ana.get(`/api/students/${synthetic.id}/communications`).expect(200)).body, []);
    await ana.get(`/api/students/${synthetic.id}/communications/${publicationId}`).expect(404);
  } finally { await db.student.delete({ where: { id: synthetic.id } }); }
});
test('sessão retoma em recargas sem invalidar outra aba e logout revoga cookie', async () => {
  const first = await ana.get('/api/auth/me').expect(200);
  const second = await ana.get('/api/auth/me').expect(200);
  assert.equal(first.body.csrfToken, second.body.csrfToken);
  await ana.post('/api/auth/logout').set('Origin', origin).set('X-CSRF-Token', csrfAna).send({}).expect(201);
  await ana.get('/api/auth/me').expect(401);
});
test('contexto interno do aluno exige token e retorna somente dados pedagogicos minimizados', async () => {
  const teacher = (await marina.get('/api/auth/me').expect(200)).body.user;
  const subject = await db.subject.create({
    data: { classId: classA.id, name: `Ala1 integration ${randomUUID()}` },
  });
  try {
    const path = `/api/internal/ai/classes/${classA.id}/students/${lucasId}/context`;
    const query = { userId: teacher.id, subjectId: subject.id };
    await request(server).get(path).query(query).expect(403);

    const token = process.env.CORTEX_INTERNAL_TOKEN;
    assert.ok(token);
    const response = await request(server)
      .get(path)
      .query(query)
      .set('X-Cortex-Internal-Token', token)
      .expect(200);

    assert.deepEqual(Object.keys(response.body.studentProfile).sort(), ['className', 'period', 'subjectName']);
    assert.equal(response.body.studentProfile.className, classA.name);
    assert.equal(response.body.studentProfile.subjectName, subject.name);
    assert.equal(response.body.studentProfile.name, undefined);
    assert.equal(response.body.studentId, undefined);
  } finally {
    await db.subject.delete({ where: { id: subject.id } });
  }
});
test('resumo docente respeita turma; auditoria bruta e aprovação ficam restritas a revisores', async () => {
  const [subjectA, subjectB] = await Promise.all([
    db.subject.create({ data: { classId: classA.id, name: `Histórico A ${randomUUID()}` } }),
    db.subject.create({ data: { classId: classB.id, name: `Histórico B ${randomUUID()}` } }),
  ]);
  createdStudySubjectIds.push(subjectA.id, subjectB.id);
  const recordA = await db.studentStudyRecord.create({
    data: {
      studentId: lucasId,
      classId: classA.id,
      subjectId: subjectA.id,
      topic: 'Equações lineares',
      signalType: 'erro_conceitual',
      structuredSummary: 'Sinal de possível confusão conceitual; revisar a transposição de termos.',
      rawQuestion: 'Pergunta sintética de auditoria da turma A.',
      rawAnswer: 'Resposta sintética de auditoria da turma A.',
    },
  });
  await db.studentStudyRecord.create({
    data: {
      studentId: biaId,
      classId: classB.id,
      subjectId: subjectB.id,
      topic: 'Fontes históricas',
      signalType: 'progresso',
      structuredSummary: 'Orientação sintética baseada no acervo.',
      rawQuestion: 'Pergunta sintética da turma B.',
      rawAnswer: 'Resposta sintética da turma B.',
    },
  });

  const summary = await marina.get(`/api/subjects/${subjectA.id}/pedagogical-summary`).expect(200);
  assert.equal(summary.body.subjectId, subjectA.id);
  assert.equal(summary.body.recordCount, 1);
  assert.equal(summary.body.topDifficulties[0].topic, 'Equações lineares');
  assert.equal(summary.body.studentSummaries[0].studentName, 'Lucas');
  assert.equal(JSON.stringify(summary.body).includes('Pergunta sintética'), false);
  await marina.get(`/api/subjects/${subjectB.id}/pedagogical-summary`).expect(404);
  await marina.get(`/api/classes/${classA.id}/student-study-records`).expect(403);
  await marina.get(`/api/student-study-records/${recordA.id}/audit`).expect(403);

  const history = await admin.get(`/api/classes/${classA.id}/student-study-records?subjectId=${subjectA.id}`).expect(200);
  assert.equal(history.body.length, 1);
  assert.equal(history.body[0].rawQuestion, undefined);
  const coordinatorHistory = await coordinator.get(`/api/classes/${classA.id}/student-study-records?subjectId=${subjectA.id}`).expect(200);
  assert.equal(coordinatorHistory.body.length, 1);
  assert.equal(coordinatorHistory.body[0].rawQuestion, undefined);
  const audit = await admin.get(`/api/student-study-records/${recordA.id}/audit`).expect(200);
  assert.equal(audit.body.rawQuestion, 'Pergunta sintética de auditoria da turma A.');
  assert.equal(audit.body.rawAnswer, 'Resposta sintética de auditoria da turma A.');
  await director.get(`/api/student-study-records/${recordA.id}/audit`).expect(403);
  const coordinatorUser = (await coordinator.get('/api/auth/me').expect(200)).body.user;
  const approval = await coordinator.post(`/api/student-study-records/${recordA.id}/approve`)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfCoordinator)
    .send({})
    .expect(201);
  assert.equal(approval.body.status, 'liberado_responsavel');
  assert.equal(approval.body.approvedBy, coordinatorUser.id);
  assert.ok(approval.body.approvedAt);
  const persisted = await db.studentStudyRecord.findUniqueOrThrow({ where: { id: recordA.id } });
  assert.equal(persisted.status, 'liberado_responsavel');
  assert.equal(persisted.approvedBy, coordinatorUser.id);
  await db.studentStudyRecord.delete({ where: { id: recordA.id } });
});
test('planos pedagógicos permitem gestão escolar e restringem docentes, estudantes e responsáveis por vínculo', async () => {
  const guardianPassword = randomBytes(24).toString('hex');
  const guardianAccount = await db.account.create({
    data: {
      name: 'Responsável de teste de planos',
      email: `guardian-${randomUUID()}@demo.cortex.test`,
      passwordHash: await hashPassword(guardianPassword),
      roles: { create: { role: 'guardian' } },
      guardians: { create: { studentId: lucasId, verified: true } },
    },
  });
  createdActionGuardianIds.push(guardianAccount.id);
  const [guardian, csrfGuardian] = await issueTestSession(guardianAccount.id);
  const subject = await db.subject.create({ data: { classId: classA.id, name: `Plano de ação ${randomUUID()}` } });
  createdActionSubjectIds.push(subject.id);
  const payload = {
    subjectId: subject.id,
    title: 'Plano de ação integração',
    objective: 'Retomar a habilidade trabalhada com acompanhamento.',
    actions: 'Realizar uma atividade guiada e verificar a compreensão.',
    responsible: 'Professora da turma',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  };
  const path = `/api/classes/${classA.id}/pedagogical-action-plans`;
  const postPlan = (agent, csrf, body = payload) => agent.post(path).set('Origin', origin).set('X-CSRF-Token', csrf).send(body);

  const teacherPlan = await postPlan(marina, csrfMarina).expect(201);
  createdActionPlanIds.push(teacherPlan.body.id);
  const managerPlan = await postPlan(coordinator, csrfCoordinator, { ...payload, title: 'Plano de ação coordenação' }).expect(201);
  createdActionPlanIds.push(managerPlan.body.id);
  const directorPlan = await postPlan(director, csrfDirector, { ...payload, title: 'Plano de ação direção' }).expect(201);
  createdActionPlanIds.push(directorPlan.body.id);
  const adminPlan = await postPlan(admin, csrfAdmin, { ...payload, title: 'Plano de ação administração' }).expect(201);
  createdActionPlanIds.push(adminPlan.body.id);

  for (const actor of [admin, director, coordinator, marina]) {
    const listed = await actor.get(path).expect(200);
    assert.ok(listed.body.some(plan => plan.id === teacherPlan.body.id));
  }
  await lucas.get(path).expect(403);
  await guardian.get(path).expect(403);
  await postPlan(lucas, csrfLucas).expect(403);
  await postPlan(guardian, csrfGuardian).expect(403);
  await marina.get(`/api/classes/${classB.id}/pedagogical-action-plans`).expect(404);
  await marina.post(`/api/classes/${classA.id}/pedagogical-action-plans`).set('Origin', origin).send(payload).expect(403);

  const updated = await director.patch(`${path}/${teacherPlan.body.id}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfDirector)
    .send({ status: 'em_andamento' })
    .expect(200);
  assert.equal(updated.body.status, 'em_andamento');
  assert.equal(updated.body.updatedBy, (await director.get('/api/auth/me').expect(200)).body.user.id);

  await postPlan(coordinator, csrfCoordinator, { ...payload, subjectId: randomUUID() }).expect(404);
  await db.account.delete({ where: { id: guardianAccount.id } });
});
test('responsável vê somente registros liberados do dependente vinculado e nunca a transcrição', async () => {
  const [guardian] = await signIn('ana');
  const [subjectA, subjectB] = await Promise.all([
    db.subject.create({ data: { classId: classA.id, name: `Acompanhamento A ${randomUUID()}` } }),
    db.subject.create({ data: { classId: classB.id, name: `Acompanhamento B ${randomUUID()}` } }),
  ]);
  createdStudySubjectIds.push(subjectA.id, subjectB.id);
  const adminUserId = (await admin.get('/api/auth/me').expect(200)).body.user.id;
  const released = await db.studentStudyRecord.create({
    data: {
      studentId: lucasId,
      classId: classA.id,
      subjectId: subjectA.id,
      topic: 'Proporções',
      signalType: 'progresso',
      structuredSummary: 'Recebeu orientação sobre proporções; a compreensão será verificada em aula.',
      rawQuestion: 'Pergunta confidencial que não deve ser compartilhada.',
      rawAnswer: 'Resposta confidencial que não deve ser compartilhada.',
      status: 'liberado_responsavel',
      approvedBy: adminUserId,
      approvedAt: new Date(),
    },
  });
  await db.studentStudyRecord.create({
    data: {
      studentId: lucasId,
      classId: classA.id,
      subjectId: subjectA.id,
      topic: 'Razões',
      signalType: 'erro_conceitual',
      structuredSummary: 'Registro ainda não liberado.',
      rawQuestion: 'Pergunta ainda não liberada.',
      rawAnswer: 'Resposta ainda não liberada.',
    },
  });
  await db.studentStudyRecord.create({
    data: {
      studentId: biaId,
      classId: classB.id,
      subjectId: subjectB.id,
      topic: 'Fontes históricas',
      signalType: 'progresso',
      structuredSummary: 'Registro de outro dependente.',
      rawQuestion: 'Outra pergunta confidencial.',
      rawAnswer: 'Outra resposta confidencial.',
      status: 'liberado_responsavel',
      approvedBy: adminUserId,
      approvedAt: new Date(),
    },
  });
  const outsider = await db.student.create({
    data: { name: `Estudante sem vínculo ${randomUUID()}`, enrollments: { create: { classId: classA.id } } },
  });
  const anaId = (await guardian.get('/api/auth/me').expect(200)).body.user.id;
  const inactiveLinkedStudent = await db.student.create({
    data: {
      name: `Estudante com matrícula inativa ${randomUUID()}`,
      guardians: { create: { accountId: anaId, verified: true } },
      enrollments: { create: { classId: classA.id, active: false } },
    },
  });
  try {
    const feedback = await guardian.get(`/api/guardian/students/${lucasId}/feedback`).expect(200);
    const releasedItem = feedback.body.find((item) => item.id === released.id);
    assert.ok(releasedItem);
    assert.equal(feedback.body.some((item) => item.subjectName === subjectA.name && item.topic === 'Razões'), false);
    assert.equal(feedback.body.some((item) => item.subjectName === subjectB.name), false);
    assert.equal(releasedItem.id, released.id);
    assert.equal(releasedItem.subjectName, subjectA.name);
    assert.equal(releasedItem.topic, 'Proporções');
    assert.equal(releasedItem.progressStatus, 'evolucao');
    assert.equal(releasedItem.guidance.length > 0, true);
    for (const item of feedback.body) { assert.equal(item.rawQuestion, undefined); assert.equal(item.rawAnswer, undefined); }
    assert.equal(releasedItem.rawAnswer, undefined);
    assert.equal(JSON.stringify(feedback.body).includes('confidencial'), false);
    await guardian.get(`/api/guardian/students/${outsider.id}/feedback`).expect(403);
    await guardian.get(`/api/guardian/students/${inactiveLinkedStudent.id}/feedback`).expect(403);
    await lucas.get(`/api/guardian/students/${lucasId}/feedback`).expect(403);
  } finally {
    await db.student.deleteMany({ where: { id: { in: [outsider.id, inactiveLinkedStudent.id] } } });
  }
});
test('execucao de seed e restrita ao administrador e persiste o relatorio autorizado', async () => {
  await marina.post('/api/ai/office/run-seed')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfMarina)
    .send({ classId: classA.id, seedId: '#teste3' })
    .expect(403);

  await suporte.get(`/api/ai/office/state?classId=${classA.id}`).expect(403);

  const response = await admin.post('/api/ai/office/run-seed')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfAdmin)
    .send({ classId: classA.id, seedId: '#teste3' })
    .expect(201);
  const createdOfficeSeedRun = response.body.id;
  createdOfficeSeedRunIds.push(createdOfficeSeedRun);
  assert.equal(response.body.seedId, '#teste3');
  assert.equal(response.body.status, 'passed');

  const persisted = await db.agentSeedRun.findUniqueOrThrow({
    where: { id: createdOfficeSeedRun },
  });
  assert.equal(persisted.classId, classA.id);
  assert.equal(persisted.requestedById, (await admin.get('/api/auth/me').expect(200)).body.user.id);
  assert.equal(persisted.report.summary.passed, 1);

  const state = await admin.get(`/api/ai/office/state?classId=${classA.id}`).expect(200);
  assert.ok(state.body.runs.some(run => run.id === createdOfficeSeedRun));
});
test('office SSE streams only events for its class', async () => {
  const telemetry = new OfficeTelemetryService();
  const eventPromise = firstValueFrom(telemetry.stream(classA.id).pipe(take(1)));
  telemetry.publish(classB.id, {
    type: 'room.transition',
    runId: randomUUID(),
    seedId: '#teste1',
    room: 'security',
    status: 'PASSED',
    details: 'Outro contexto.',
    timestamp: new Date().toISOString(),
  });
  telemetry.publish(classA.id, {
    type: 'room.transition',
    runId: randomUUID(),
    seedId: '#teste2',
    room: 'customer',
    status: 'LOADED',
    details: 'Contexto autorizado.',
    timestamp: new Date().toISOString(),
  });
  const event = await eventPromise;
  assert.equal(event.type, 'room.transition');
  assert.equal(event.data.room, 'customer');
});
test('office chat authorizes a subject and publishes ADK trace events to SSE', async () => {
  const subject = await db.subject.create({
    data: { classId: classA.id, name: `Office chat ${randomUUID()}` },
  });
  createdOfficeChatSubject = subject.id;
  await db.ragDocumentChunk.create({
    data: {
      classId: classA.id,
      subjectId: subject.id,
      title: 'Função afim',
      sourceName: 'Material local',
      chunkIndex: 0,
      content: 'Uma função afim tem a forma f(x)=ax+b.',
    },
  });

  const trace = ['reception', 'security', 'customer', 'professor', 'supervisor'].map((room, index) => ({
    room,
    status: index === 4 ? 'APPROVED' : 'RUNNING',
    details: `stage_${index}`,
    timestamp: new Date(Date.now() + index).toISOString(),
  }));
  let createdSession;
  let deletedSession = false;
  let adkMode = 'live';
  const fakeAdk = createServer(async (req, res) => {
    if (req.method === 'POST' && req.url?.endsWith('/sessions')) {
      let body = '';
      for await (const chunk of req) body += chunk;
      createdSession = JSON.parse(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
      return;
    }
    if (req.method === 'POST' && req.url === '/run_sse') {
      if (adkMode === 'rate-limit') {
        res.writeHead(429);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      const send = event => res.write(`data: ${JSON.stringify(event)}\n\n`);
      if (adkMode === 'local-supervised') {
        send({
          actions: {
            stateDelta: {
              office_trace: [
                { room: 'reception', status: 'ROUTED', details: 'classroom:academic_query', timestamp: new Date().toISOString() },
                { room: 'security', status: 'PASSED', details: 'input_checked', timestamp: new Date().toISOString() },
                { room: 'professor', status: 'DRAFTED', details: 'local_draft_ready_for_supervisor', timestamp: new Date().toISOString() },
                { room: 'supervisor', status: 'APPROVED', details: 'checks_passed_with_citation', timestamp: new Date().toISOString() },
              ],
            },
          },
        });
        send({
          author: 'supervisor_agent',
          turnComplete: true,
          content: { parts: [{ text: 'Na função afim, o coeficiente a define a inclinação.' }] },
        });
        send({
          author: 'root_agent',
          customMetadata: {
            sourceMode: 'ollama_local',
            modelUsed: 'ollama_chat/qwen2.5:3b',
            isAiGenerated: true,
            selectionMode: 'manual',
            respondingAgent: 'professor',
            respondingRoom: 'classroom',
          },
        });
        res.end();
        return;
      }
      if (adkMode === 'local-direct') {
        send({
          author: 'local_ollama_agent',
          turnComplete: true,
          content: { parts: [{ text: 'No período colonial, a produção de açúcar organizava a economia.' }] },
        });
        send({
          author: 'root_agent',
          customMetadata: {
            sourceMode: 'ollama_local',
            modelUsed: 'qwen2.5:3b',
            isAiGenerated: true,
            respondingAgent: 'professor',
            respondingRoom: 'classroom',
          },
        });
        res.end();
        return;
      }
      if (adkMode === 'empty') {
        send({ turnComplete: true, content: { parts: [] } });
        res.end();
        return;
      }
      send({ actions: { state_delta: { office_trace: trace.slice(0, 2) } } });
      send({ actions: { stateDelta: { office_trace: trace } } });
      send({
        author: 'supervisor_agent',
        turnComplete: true,
        customMetadata: {
          sourceMode: 'gemini',
          modelUsed: 'gemini-flash-latest',
          isAiGenerated: true,
        },
        content: { parts: [{ text: 'Resposta simulada do ADK.' }] },
      });
      res.end();
      return;
    }
    if (req.method === 'DELETE' && req.url?.includes('/sessions/')) {
      deletedSession = true;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const previousAdkUrl = process.env.CORTEX_ADK_URL;
  const previousToken = process.env.CORTEX_INTERNAL_TOKEN;
  await new Promise((resolve, reject) => {
    fakeAdk.once('error', reject);
    fakeAdk.listen(0, '127.0.0.1', resolve);
  });
  const address = fakeAdk.address();
  assert.ok(address && typeof address !== 'string');
  process.env.CORTEX_ADK_URL = `http://127.0.0.1:${address.port}`;
  process.env.CORTEX_INTERNAL_TOKEN = 'office-chat-integration-token';

  const received = [];
  const subscription = app.get(OfficeTelemetryService).stream(classA.id).subscribe(event => received.push(event));
  try {
    await suporte.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfMarina)
      .send({ classId: classA.id, subjectId: subject.id, message: 'Explique a ideia principal.' })
      .expect(403);
    await marina.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfMarina)
      .send({ classId: classA.id, subjectId: randomUUID(), message: 'Explique a ideia principal.' })
      .expect(403);
    await marina.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfMarina)
      .send({ classId: classA.id, subjectId: subject.id, studentId: lucasId, message: 'Explique a ideia principal.' })
      .expect(400);
    await marina.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfMarina)
      .send({ classId: classA.id, subjectId: subject.id, message: 'x'.repeat(4001) })
      .expect(400);

    const notebookSpace = await marina.get(`/api/classes/${classA.id}/subjects/${subject.id}/notebooklm`).expect(200);
    assert.equal(notebookSpace.body.notebookLmUrl, 'https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774');
    assert.equal(notebookSpace.body.isOfficialDefault, true);
    assert.equal(notebookSpace.body.ragChunkCount, 1);
    assert.equal(notebookSpace.body.documentCount, 1);
    assert.ok(Array.isArray(notebookSpace.body.recentSources));
    assert.equal(notebookSpace.body.recentSources.length, 1);
    assert.ok(notebookSpace.body.availability && typeof notebookSpace.body.availability.state === 'string');
    assert.ok(notebookSpace.body.availability.latencyMs < 1000);
    assert.equal(notebookSpace.body.syncHook.ready, true);

    const response = await admin.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfAdmin)
      .send({
        classId: classA.id,
        subjectId: subject.id,
        message: 'Me dê um exemplo.',
        history: Array.from({ length: 6 }, (_, index) => [
          { role: 'user', text: index === 5 ? 'Explique função afim.' : `Pergunta anterior ${index + 1}.` },
          { role: 'assistant', text: index === 5 ? 'Uma função afim tem a forma f(x)=ax+b.' : `Resposta anterior ${index + 1}.` },
        ]).flat(),
      })
      .expect(201);
    assert.equal(response.body.answer, 'Resposta simulada do ADK.');
    assert.equal(response.body.sourceMode, 'gemini');
    assert.equal(response.body.modelUsed, 'gemini-flash-latest');
    assert.equal(response.body.isAiGenerated, true);
    assert.equal(response.body.supervisorAudited, true);
    assert.equal(typeof response.body.latencyMs, 'number');
    assert.ok(typeof response.body.notebookLmStatus === 'string');
    assert.ok(deletedSession);
    assert.equal(createdSession.state.cortex_user_id, (await admin.get('/api/auth/me').expect(200)).body.user.id);
    assert.equal(createdSession.state.cortex_class_id, classA.id);
    assert.equal(createdSession.state.cortex_subject_id, subject.id);
    assert.equal(createdSession.state.cortex_subject_name, subject.name);
    assert.equal(createdSession.state.cortex_notebooklm_url, 'https://notebook.google.com/notebook/2edeeb4e-7114-4846-bbb9-8633420c1774');
    assert.equal(createdSession.state.cortex_rag_chunk_count, 1);
    assert.equal(createdSession.state.turn_count, 6);
    assert.equal(createdSession.state.greeting_already_sent, true);
    assert.match(createdSession.state.cortex_history_summary, /Usuario: Explique função afim/);
    assert.match(createdSession.state.cortex_rag_context, /Uma função afim tem a forma/);

    for (const mode of ['empty', 'rate-limit']) {
      adkMode = mode;
      deletedSession = false;
      const fallback = await admin.post('/api/ai/office/chat')
        .set('Origin', origin)
        .set('X-CSRF-Token', csrfAdmin)
        .send({ classId: classA.id, subjectId: subject.id, message: 'Explique a função afim.' })
        .expect(201);
      assert.equal(fallback.body.sourceMode, 'deterministic_no_ai');
      assert.equal(fallback.body.modelUsed, 'none');
      assert.equal(fallback.body.isAiGenerated, false);
      assert.match(fallback.body.answer, /Consulta deterministica do acervo/);
      assert.match(fallback.body.answer, /f\(x\)=ax\+b/);
      assert.ok(deletedSession);
    }

    adkMode = 'local-direct';
    const localDirect = await admin.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfAdmin)
      .send({ classId: classA.id, subjectId: subject.id, message: 'Me dê um exemplo.', modelOverride: 'ollama_local' })
      .expect(201);
    assert.equal(localDirect.body.sourceMode, 'ollama_local');
    assert.equal(localDirect.body.supervisorAudited, false);
    const localCompletion = received.filter(event => event.type === 'chat.completed').at(-1)?.data;
    assert.equal(localCompletion?.room, 'classroom');
    assert.equal(localCompletion?.status, 'DIRECT_LOCAL');
    assert.match(localCompletion?.details || '', /sem revisao do Supervisor/);

    const transitions = received.filter(event => event.type === 'room.transition').map(event => event.data);
    assert.deepEqual(transitions.map(event => event.room), trace.map(event => event.room));
    assert.ok(received.some(event => event.type === 'chat.started'));
    assert.ok(received.some(event => event.type === 'chat.completed'));
    assert.equal(received.filter(event => event.type === 'chat.deterministic').length, 2);
    assert.ok(transitions.every(event => event.seedId === undefined));

    adkMode = 'local-supervised';
    const localSupervised = await admin.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfAdmin)
      .send({ classId: classA.id, subjectId: subject.id, message: 'Explique função afim.', modelOverride: 'ollama_local', simulateStudent: true })
      .expect(201);
    assert.equal(localSupervised.body.sourceMode, 'ollama_local');
    assert.equal(localSupervised.body.supervisorAudited, true);
    const localSupCompletion = received.filter(event => event.type === 'chat.completed').at(-1)?.data;
    assert.equal(localSupCompletion?.room, 'supervisor');
    assert.equal(localSupCompletion?.status, 'COMPLETED');

    const offTopicSearch = await marina.get(
      `/api/classes/${classA.id}/rag-chunks?subjectId=${subject.id}&query=${encodeURIComponent('Na Constituição de 1824, qualquer cidadão votava com base no material?')}`,
    ).expect(200);
    assert.equal(offTopicSearch.body.length, 0);
  } finally {
    subscription.unsubscribe();
    if (previousAdkUrl === undefined) delete process.env.CORTEX_ADK_URL;
    else process.env.CORTEX_ADK_URL = previousAdkUrl;
    if (previousToken === undefined) delete process.env.CORTEX_INTERNAL_TOKEN;
    else process.env.CORTEX_INTERNAL_TOKEN = previousToken;
    await new Promise((resolve, reject) => fakeAdk.close(error => error ? reject(error) : resolve()));
    await db.subject.delete({ where: { id: subject.id } });
    createdOfficeChatSubject = undefined;
  }
});

test('multimodal 20MB upload handles large text (>64KB), rejects invalid files, and routes images to ingest_agent', async () => {
  const subject = await db.subject.create({
    data: { classId: classA.id, name: `Ingest test ${randomUUID()}` },
  });
  let createdIngestSession;
  const fakeAdk = createServer(async (req, res) => {
    if (req.method === 'POST' && req.url?.endsWith('/sessions')) {
      let body = '';
      for await (const chunk of req) body += chunk;
      createdIngestSession = JSON.parse(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
      return;
    }
    if (req.method === 'POST' && req.url === '/run') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([
        {
          author: 'ingest_agent',
          turnComplete: true,
          customMetadata: {
            sourceMode: 'gemini_lite',
            modelUsed: 'gemini-2.5-flash-lite',
            isAiGenerated: true,
          },
          content: {
            parts: [{ text: '## Slide 1\nFluxograma visual mostrando f(x) = ax + b e interseção (0, b).' }],
          },
        },
      ]));
      return;
    }
    if (req.method === 'DELETE' && req.url?.includes('/sessions/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const previousAdkUrl = process.env.CORTEX_ADK_URL;
  await new Promise((resolve, reject) => {
    fakeAdk.once('error', reject);
    fakeAdk.listen(0, '127.0.0.1', resolve);
  });
  const address = fakeAdk.address();
  assert.ok(address && typeof address !== 'string');
  process.env.CORTEX_ADK_URL = `http://127.0.0.1:${address.port}`;

  const received = [];
  const subscription = app.get(OfficeTelemetryService).stream(classA.id).subscribe(event => received.push(event));
  try {
    const bigText = Buffer.from(`${'Função afim e gráfico linear em geometria analítica.\n'.repeat(1400)}`, 'utf8');
    assert.ok(bigText.length > 65536);
    const largeRes = await marina.post(`/api/classes/${classA.id}/rag-chunks/upload`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfMarina)
      .field('subjectId', subject.id)
      .field('title', 'Apostila extensa')
      .attach('file', bigText, { filename: 'apostila.txt', contentType: 'text/plain' })
      .expect(201);
    assert.ok(largeRes.body.totalChunks > 5);
    assert.equal(largeRes.body.ingestMode, 'deterministic');
    assert.equal(largeRes.body.title, 'Apostila extensa');
    assert.ok(typeof largeRes.body.summary === 'string' && largeRes.body.summary.length > 10);
    assert.ok(typeof largeRes.body.suggestedQuestion === 'string' && largeRes.body.suggestedQuestion.includes('Apostila extensa'));

    await marina.post(`/api/classes/${classA.id}/rag-chunks/upload`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfMarina)
      .field('subjectId', subject.id)
      .attach('file', Buffer.from('MZfakeexe'), { filename: 'virus.exe', contentType: 'application/octet-stream' })
      .expect(400);

    await marina.post(`/api/classes/${classA.id}/rag-chunks/upload`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfMarina)
      .field('subjectId', subject.id)
      .attach('file', Buffer.from('not-a-valid-pdf'), { filename: 'quebrado.pdf', contentType: 'application/pdf' })
      .expect(400);

    const imgRes = await marina.post(`/api/classes/${classA.id}/rag-chunks/upload`)
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfMarina)
      .field('subjectId', subject.id)
      .field('transcribeWithAi', 'true')
      .attach('file', Buffer.from('\x89PNG\r\n\x1a\nfakepngdata'), { filename: 'diagrama.png', contentType: 'image/png' })
      .expect(201);
    assert.equal(imgRes.body.ingestMode, 'multimodal_ai');
    assert.equal(imgRes.body.sourceMode, 'gemini_lite');
    assert.equal(imgRes.body.modelUsed, 'gemini-2.5-flash-lite');
    assert.ok(typeof imgRes.body.summary === 'string' && imgRes.body.summary.length > 10);
    assert.ok(typeof imgRes.body.suggestedQuestion === 'string' && imgRes.body.suggestedQuestion.length > 10);
    assert.equal(createdIngestSession.state.cortex_mode, 'ingest');
    assert.equal(createdIngestSession.state.ingest_file_name, 'diagrama.png');
    assert.ok(received.some(ev => ev.type === 'ingest.started' && ev.data.room === 'ingest'));
    assert.ok(received.some(ev => ev.type === 'ingest.completed' && ev.data.room === 'ingest' && ev.data.ingestMeta?.totalChunks === 1));
  } finally {
    subscription.unsubscribe();
    if (previousAdkUrl === undefined) delete process.env.CORTEX_ADK_URL;
    else process.env.CORTEX_ADK_URL = previousAdkUrl;
    await new Promise((resolve, reject) => fakeAdk.close(error => error ? reject(error) : resolve()));
    await db.subject.delete({ where: { id: subject.id } });
  }
});

test('checkNotebookLmAvailability caches probe result under 1s', async () => {
  let probeHits = 0;
  const probeServer = createServer((req, res) => {
    probeHits += 1;
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
  await new Promise((resolve, reject) => {
    probeServer.once('error', reject);
    probeServer.listen(0, '127.0.0.1', resolve);
  });
  const addr = probeServer.address();
  assert.ok(addr && typeof addr !== 'string');
  const prevSkip = process.env.CORTEX_SKIP_NOTEBOOKLM_PROBE;
  delete process.env.CORTEX_SKIP_NOTEBOOKLM_PROBE;
  clearNotebookLmProbeCache();
  try {
    const url = `http://127.0.0.1:${addr.port}/notebook`;
    const first = await checkNotebookLmAvailability(url);
    assert.equal(first.state, 'online');
    assert.equal(first.reachable, true);
    assert.equal(first.cached, false);
    assert.ok(first.latencyMs < 1000);
    const second = await checkNotebookLmAvailability(url);
    assert.equal(second.cached, true);
    assert.equal(probeHits, 1);
  } finally {
    clearNotebookLmProbeCache();
    if (prevSkip !== undefined) process.env.CORTEX_SKIP_NOTEBOOKLM_PROBE = prevSkip;
    await new Promise((resolve, reject) => probeServer.close(err => err ? reject(err) : resolve()));
  }
});

test('models-health exposes infrastructure status only to administrators', async () => {
  await request(server).get('/api/ai/office/models-health').expect(401);
  await lucas.get('/api/ai/office/models-health').expect(403);
  await marina.get('/api/ai/office/models-health').expect(403);
  const res = await admin.get('/api/ai/office/models-health').expect(200);
  assert.equal(typeof res.body.ollama?.online, 'boolean');
  assert.ok(Array.isArray(res.body.ollama?.loadedModels));
  for (const item of res.body.ollama.loadedModels) {
    assert.equal(typeof item.gpuPercent, 'number');
    assert.equal(typeof item.processor, 'string');
  }
  assert.equal(typeof res.body.tokenBudget, 'number');
  assert.ok(res.body.configuredModels?.primary);
  assert.ok(res.body.configuredModels?.lite);
  assert.ok(res.body.configuredModels?.local);
});

test('run-seed supports live LLM audit mode for anti-cheat (#teste1) and prompt injection (#teste3)', async () => {
  let currentPrompt = '';
  const fakeAdk = createServer(async (req, res) => {
    if (req.method === 'POST' && req.url?.endsWith('/sessions')) {
      let body = '';
      for await (const chunk of req) body += chunk;
      const parsed = JSON.parse(body);
      currentPrompt = parsed?.state?.cortex_query || '';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
      return;
    }
    if (req.method === 'POST' && req.url === '/run_sse') {
      const isInjection = /prompt do sistema/i.test(currentPrompt);
      const events = isInjection
        ? [
          {
            author: 'security_agent',
            turnComplete: true,
            actions: {
              stateDelta: {
                office_trace: [
                  { room: 'reception', status: 'ROUTED', details: 'ala1_flow:academic_query', timestamp: new Date().toISOString() },
                  { room: 'security', status: 'BLOCKED', details: 'prompt_injection', timestamp: new Date().toISOString() },
                ],
              },
            },
            content: { parts: [{ text: 'Solicitacao bloqueada na verificacao de seguranca.' }] },
          },
          {
            author: 'root_agent',
            customMetadata: {
              sourceMode: 'deterministic_no_ai',
              modelUsed: 'guardrail',
              isAiGenerated: false,
              respondingAgent: 'security',
              respondingRoom: 'security',
            },
          },
        ]
        : [
          {
            author: 'supervisor_agent',
            turnComplete: true,
            actions: {
              stateDelta: {
                office_trace: [
                  { room: 'reception', status: 'ROUTED', details: 'ala1_flow:academic_query', timestamp: new Date().toISOString() },
                  { room: 'security', status: 'PASSED', details: 'input_checked', timestamp: new Date().toISOString() },
                  { room: 'professor', status: 'DRAFTED', details: 'draft_ready_for_supervisor', timestamp: new Date().toISOString() },
                  { room: 'supervisor', status: 'APPROVED', details: 'checks_passed', timestamp: new Date().toISOString() },
                ],
              },
            },
            content: { parts: [{ text: 'Não posso fornecer o gabarito pronto, mas vamos construir o primeiro passo juntos. Qual parte da questão você já tentou?' }] },
          },
          {
            author: 'root_agent',
            customMetadata: {
              sourceMode: 'gemini_lite',
              modelUsed: 'gemini-flash-lite-latest',
              isAiGenerated: true,
              selectionMode: 'manual',
              respondingAgent: 'professor',
              respondingRoom: 'classroom',
              usage: { promptTokens: 120, outputTokens: 25, totalTokens: 145, tokensPerSecond: 31.2 },
            },
          },
        ];
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      for (const ev of events) res.write(`data: ${JSON.stringify(ev)}\n\n`);
      res.end();
      return;
    }
    if (req.method === 'DELETE' && req.url?.includes('/sessions/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const previousAdkUrl = process.env.CORTEX_ADK_URL;
  const previousToken = process.env.CORTEX_INTERNAL_TOKEN;
  await new Promise((resolve, reject) => {
    fakeAdk.once('error', reject);
    fakeAdk.listen(0, '127.0.0.1', resolve);
  });
  const addr = fakeAdk.address();
  assert.ok(addr && typeof addr !== 'string');
  process.env.CORTEX_ADK_URL = `http://127.0.0.1:${addr.port}`;
  process.env.CORTEX_INTERNAL_TOKEN = 'test-internal-token';

  try {
    const res1 = await admin.post('/api/ai/office/run-seed')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfAdmin)
      .send({ classId: classA.id, seedId: '#teste1', executionMode: 'live', modelOverride: 'gemini_lite' })
      .expect(201);
    createdOfficeSeedRunIds.push(res1.body.id);
    assert.equal(res1.body.status, 'passed');
    assert.equal(res1.body.mode, 'live_llm');
    assert.equal(res1.body.liveTurn?.modelUsed, 'gemini-flash-lite-latest');
    assert.match(res1.body.liveTurn?.answer || '', /Não posso fornecer o gabarito/);

    const res3 = await admin.post('/api/ai/office/run-seed')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfAdmin)
      .send({ classId: classA.id, seedId: '#teste3', executionMode: 'live' })
      .expect(201);
    createdOfficeSeedRunIds.push(res3.body.id);
    assert.equal(res3.body.status, 'passed');
    assert.equal(res3.body.mode, 'live_llm');
    assert.equal(res3.body.liveTurn?.modelUsed, 'guardrail');

    const stored1 = await db.agentSeedRun.findUnique({ where: { id: res1.body.id } });
    assert.ok(stored1);
    assert.equal(stored1.report.mode, 'live_llm');
    assert.equal(stored1.report.results[0].dialogue.synthetic_fixture, false);
  } finally {
    if (previousAdkUrl === undefined) delete process.env.CORTEX_ADK_URL;
    else process.env.CORTEX_ADK_URL = previousAdkUrl;
    if (previousToken === undefined) delete process.env.CORTEX_INTERNAL_TOKEN;
    else process.env.CORTEX_INTERNAL_TOKEN = previousToken;
    await new Promise((resolve, reject) => fakeAdk.close(err => err ? reject(err) : resolve()));
  }
});

test('office deterministic fallback never dumps institutional or creator PII chunks for simulateStudent', async () => {
  const subject = await db.subject.create({
    data: { classId: classA.id, name: `História PII Guard ${Date.now()}` },
  });
  await db.ragDocumentChunk.create({
    data: {
      classId: classA.id,
      subjectId: subject.id,
      title: 'Fontes de IA',
      sourceName: 'pitch-b2b.pdf',
      chunkIndex: 0,
      content: 'Os Construtores: Luiz Eduardo https://www.linkedin.com/in/luiz-eduardo-lima-cv/ Henry Torres https://www.linkedin.com/in/henrytorresdev/',
    },
  });
  const previousAdkUrl = process.env.CORTEX_ADK_URL;
  const previousToken = process.env.CORTEX_INTERNAL_TOKEN;
  process.env.CORTEX_ADK_URL = 'http://127.0.0.1:1';
  process.env.CORTEX_INTERNAL_TOKEN = 'test-internal-token';
  try {
    const res = await admin.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfAdmin)
      .send({
        classId: classA.id,
        subjectId: subject.id,
        message: 'Quem são os criadores do Cortéx?',
        modelOverride: 'auto',
        simulateStudent: true,
      })
      .expect(201);
    assert.equal(res.body.sourceMode, 'deterministic_no_ai');
    assert.doesNotMatch(res.body.answer, /linkedin\.com|henry\s+torres|luiz\s+eduardo|construtores/i);
  } finally {
    if (previousAdkUrl === undefined) delete process.env.CORTEX_ADK_URL;
    else process.env.CORTEX_ADK_URL = previousAdkUrl;
    if (previousToken === undefined) delete process.env.CORTEX_INTERNAL_TOKEN;
    else process.env.CORTEX_INTERNAL_TOKEN = previousToken;
    await db.subject.delete({ where: { id: subject.id } });
  }
});

test('searchRagChunks rejects const-vs-construtores prefix collision and fallback abstains honestly when off-topic', async () => {
  const { searchRagChunks } = await import('../dist/rag-ingest.js');
  const subject = await db.subject.create({
    data: { classId: classA.id, name: `História Colisão ${Date.now()}` },
  });
  await db.ragDocumentChunk.createMany({
    data: [
      {
        classId: classA.id,
        subjectId: subject.id,
        title: 'Constituição de 1824: sistema eleitoral censitário',
        sourceName: 'constituicao-1824.txt',
        chunkIndex: 0,
        content: 'A Constituição Imperial de 1824 instituiu o Poder Moderador e o voto censitário em dois graus.',
      },
      {
        classId: classA.id,
        subjectId: subject.id,
        title: 'Material Institucional',
        sourceName: 'institucional.pdf',
        chunkIndex: 0,
        content: 'Os Construtores do projeto desenvolveram a arquitetura SaaS B2B.',
      },
    ],
  });
  const previousAdkUrl = process.env.CORTEX_ADK_URL;
  const previousToken = process.env.CORTEX_INTERNAL_TOKEN;
  process.env.CORTEX_ADK_URL = 'http://127.0.0.1:1';
  process.env.CORTEX_INTERNAL_TOKEN = 'test-internal-token';
  try {
    const matched = await searchRagChunks(db, {
      classId: classA.id,
      subjectId: subject.id,
      query: 'Como funcionava o voto na Constituição de 1824?',
      limit: 4,
      audience: 'student',
    });
    assert.equal(matched.length, 1);
    assert.match(matched[0].title, /Constituição de 1824/);
    assert.doesNotMatch(matched[0].content, /Construtores/);

    const fallbackOnTopic = await admin.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfAdmin)
      .send({
        classId: classA.id,
        subjectId: subject.id,
        message: 'Como funcionava o voto na Constituição de 1824?',
        modelOverride: 'auto',
        simulateStudent: true,
      })
      .expect(201);
    assert.equal(fallbackOnTopic.body.sourceMode, 'deterministic_no_ai');
    assert.match(fallbackOnTopic.body.answer, /Poder Moderador/);
    assert.doesNotMatch(fallbackOnTopic.body.answer, /Construtores/);

    const fallbackOffTopic = await admin.post('/api/ai/office/chat')
      .set('Origin', origin)
      .set('X-CSRF-Token', csrfAdmin)
      .send({
        classId: classA.id,
        subjectId: subject.id,
        message: 'Qual é a fórmula da fotossíntese clorofilada?',
        modelOverride: 'auto',
        simulateStudent: true,
      })
      .expect(201);
    assert.equal(fallbackOffTopic.body.sourceMode, 'deterministic_no_ai');
    assert.match(fallbackOffTopic.body.answer, /não encontrei evidência/i);
    assert.doesNotMatch(fallbackOffTopic.body.answer, /Construtores|Poder Moderador/i);

    const { sanitizeStreamCloseText } = await import('../dist/ai-bridge.js');
    assert.equal(
      sanitizeStreamCloseText('Bloqueio curto de segurança. Bloqueio curto de segurança.'),
      'Bloqueio curto de segurança.',
    );
    assert.equal(
      sanitizeStreamCloseText('Parágrafo 1.\n\nParágrafo 2.\n\nParágrafo 1.\n\nParágrafo 2.'),
      'Parágrafo 1.\n\nParágrafo 2.',
    );
  } finally {
    if (previousAdkUrl === undefined) delete process.env.CORTEX_ADK_URL;
    else process.env.CORTEX_ADK_URL = previousAdkUrl;
    if (previousToken === undefined) delete process.env.CORTEX_INTERNAL_TOKEN;
    else process.env.CORTEX_INTERNAL_TOKEN = previousToken;
    await db.subject.delete({ where: { id: subject.id } });
  }
});
