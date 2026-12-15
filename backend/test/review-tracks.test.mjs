import assert from 'node:assert/strict';
import test from 'node:test';
import 'reflect-metadata';
import {
  InternalReviewTracksController,
  ReviewTracksService,
  sanitizeGapForStudent,
  StudentReviewTracksController,
} from '../dist/review-tracks.js';

const CLASS_A = '11111111-1111-4111-8111-111111111111';
const SUBJECT_HIST = '22222222-2222-4222-8222-222222222222';
const STU_LUCAS = '10000000-0000-4000-8000-000000000001';
const STU_BIA = '10000000-0000-4000-8000-000000000002';
const CHUNK_1824 = '8eac149e-0d3f-4552-a04d-4188069ad3d6';

function makeMockDb() {
  const gaps = [
    {
      id: '30000000-0000-4000-8000-000000000001',
      studentId: STU_LUCAS,
      classId: CLASS_A,
      subjectId: SUBJECT_HIST,
      kind: 'erro_conceitual',
      status: 'aberta',
      topic: 'Constituição de 1824',
      description: 'Possível erro_conceitual sobre voto censitário.',
      resolvedAt: null,
      createdAt: new Date('2026-12-08T10:00:00Z'),
    },
    {
      id: '30000000-0000-4000-8000-000000000002',
      studentId: STU_LUCAS,
      classId: CLASS_A,
      subjectId: SUBJECT_HIST,
      kind: 'tentativa_cola',
      status: 'aberta',
      topic: 'Constituição de 1824',
      description: 'Tentativa de obter gabarito / tentativa_cola durante atividade.',
      resolvedAt: null,
      createdAt: new Date('2026-12-08T11:00:00Z'),
    },
  ];
  const studyRecords = [
    {
      id: 'rec-1',
      studentId: STU_LUCAS,
      classId: CLASS_A,
      subjectId: SUBJECT_HIST,
      topic: 'Constituição de 1824',
      signalType: 'progresso',
      createdAt: new Date('2026-12-08T12:00:00Z'),
    },
  ];
  const eligibleChunks = [
    {
      id: CHUNK_1824,
      classId: CLASS_A,
      subjectId: SUBJECT_HIST,
      documentId: null,
      title: 'Constituição de 1824',
      sourceName: 'hist.pdf',
      chunkIndex: 0,
      pageNumber: 1,
      content: 'A Constituição Imperial de 1824 instituiu o Poder Moderador e o voto censitário.',
      createdAt: new Date(),
    },
  ];
  const tracks = [];
  let seq = 0;

  const db = {
    subject: {
      findFirst: async ({ where }) => where.id === SUBJECT_HIST && where.classId === CLASS_A ? { id: SUBJECT_HIST, name: 'História', classId: CLASS_A } : null,
      findUnique: async ({ where }) => where.id === SUBJECT_HIST ? { id: SUBJECT_HIST, name: 'História', classId: CLASS_A } : null,
    },
    student: {
      findFirst: async ({ where }) => where.accountId === 'acc-lucas' ? { id: STU_LUCAS } : null,
    },
    account: {
      findUnique: async ({ where }) => where.id === 'acc-lucas'
        ? { id: 'acc-lucas', name: 'Lucas', email: 'lucas@demo.cortex.test', active: true, roles: [{ role: 'student' }] }
        : null,
    },
    enrollment: {
      findFirst: async ({ where }) => where.student?.accountId === 'acc-lucas' ? { studentId: STU_LUCAS } : null,
    },
    ragDocumentChunk: {
      findMany: async ({ where } = {}) => eligibleChunks.filter(c => {
        if (where?.classId && c.classId !== where.classId) return false;
        if (where?.subjectId && c.subjectId !== where.subjectId) return false;
        if (where?.id?.in && !where.id.in.includes(c.id)) return false;
        return true;
      }),
    },
    learningGap: {
      findMany: async ({ where }) => gaps.filter(g => (
        g.studentId === where.studentId
        && g.classId === where.classId
        && g.subjectId === where.subjectId
        && (!where.status || (typeof where.status === 'string' ? g.status === where.status : where.status.in?.includes(g.status)))
      )),
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const gap of gaps) {
          const matchId = !where.id?.in || where.id.in.includes(gap.id);
          const matchStatus = !where.status || (typeof where.status === 'string' ? gap.status === where.status : where.status.in?.includes(gap.status));
          const matchStudent = !where.studentId || gap.studentId === where.studentId;
          if (matchId && matchStatus && matchStudent) {
            Object.assign(gap, data);
            count++;
          }
        }
        return { count };
      },
    },
    studentStudyRecord: {
      findMany: async ({ where }) => studyRecords.filter(r => (
        r.studentId === where.studentId
        && r.classId === where.classId
        && r.subjectId === where.subjectId
        && (!where.signalType || r.signalType === where.signalType)
      )),
    },
    studentReviewTrack: {
      findMany: async ({ where }) => tracks.filter(t => (
        t.studentId === where.studentId
        && t.subjectId === where.subjectId
        && (!where.status || t.status === where.status)
      )),
      findFirst: async ({ where }) => tracks.find(t => (
        t.studentId === where.studentId
        && t.subjectId === where.subjectId
        && (!where.targetTopic || t.targetTopic === where.targetTopic)
        && (!where.status || t.status === where.status)
      )) || null,
      create: async ({ data }) => {
        const created = { id: `track-${++seq}`, createdAt: new Date(), updatedAt: new Date(), ...data };
        tracks.push(created);
        return created;
      },
      update: async ({ where, data }) => {
        const t = tracks.find(item => item.id === where.id);
        Object.assign(t, {
          ...data,
          iterationCount: data.iterationCount?.increment ? t.iterationCount + data.iterationCount.increment : t.iterationCount,
          updatedAt: new Date(),
        });
        return t;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const t of tracks) {
          const matchId = !where.id?.in || where.id.in.includes(t.id);
          const matchStudent = !where.studentId || t.studentId === where.studentId;
          const matchTopic = !where.targetTopic || t.targetTopic === where.targetTopic;
          const matchStatus = !where.status || t.status === where.status;
          if (matchId && matchStudent && matchTopic && matchStatus) {
            Object.assign(t, data);
            count++;
          }
        }
        return { count };
      },
    },
    $transaction: async fn => fn(db),
  };

  return { db, gaps, studyRecords, tracks };
}

test('consolidates open gaps by topic, sanitizes internal labels (zero tentativa_cola), transitions aberta -> em_revisao, and resolves at >= 2 progress signals', async () => {
  const { db, gaps, studyRecords, tracks } = makeMockDb();
  const service = new ReviewTracksService(db);

  assert.equal(/tentativa_cola|gabarito/i.test(sanitizeGapForStudent('tentativa_cola gabarito', 'tentativa_cola')), false);

  const consolidated = await service.consolidateStudentGaps({
    studentId: STU_LUCAS,
    classId: CLASS_A,
    subjectId: SUBJECT_HIST,
  });
  assert.equal(consolidated.primaryTopic, 'Constituição de 1824');
  assert.deepEqual(consolidated.allowedChunkIds, [CHUNK_1824]);
  assert.equal(consolidated.consolidatedTopics[0].gapCount, 2);
  assert.equal(consolidated.consolidatedTopics[0].isRecurrent, true);
  assert.equal(/tentativa_cola|gabarito|erro_conceitual/i.test(JSON.stringify(consolidated.consolidatedTopics)), false);

  // Saving review track transitions aberta -> em_revisao atomically
  const saved = await service.saveReviewTrack({
    studentId: STU_LUCAS,
    classId: CLASS_A,
    subjectId: SUBJECT_HIST,
    targetTopic: 'Constituição de 1824',
    trackStatus: 'READY',
    allowedChunkIds: [CHUNK_1824],
    gapIds: consolidated.consolidatedTopics[0].gapIds,
    steps: [{ step: 1, title: 'Revisar 1824', chunkIds: [CHUNK_1824] }],
  });
  assert.equal(saved.transitionedGapsCount, 2);
  assert.ok(gaps.every(g => g.status === 'em_revisao'));
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].status, 'ativa');

  // With only 1 progress record -> must NOT resolve yet
  const notYet = await service.evaluateAndResolveGaps({
    studentId: STU_LUCAS,
    classId: CLASS_A,
    subjectId: SUBJECT_HIST,
    targetTopic: 'Constituição de 1824',
  });
  assert.equal(notYet.resolved, false);
  assert.equal(notYet.progressCount, 1);

  // Add second validated progress record -> resolves gaps with resolvedAt and completes track
  studyRecords.push({
    id: 'rec-2',
    studentId: STU_LUCAS,
    classId: CLASS_A,
    subjectId: SUBJECT_HIST,
    topic: 'Constituição de 1824',
    signalType: 'progresso',
    createdAt: new Date('2026-12-09T12:00:00Z'),
  });
  const resolved = await service.evaluateAndResolveGaps({
    studentId: STU_LUCAS,
    classId: CLASS_A,
    subjectId: SUBJECT_HIST,
    targetTopic: 'Constituição de 1824',
  });
  assert.equal(resolved.resolved, true);
  assert.equal(resolved.resolvedCount, 2);
  assert.ok(gaps.every(g => g.status === 'resolvida' && g.resolvedAt instanceof Date));
  assert.equal(tracks[0].status, 'concluida');
});

test('enforces strict student isolation on student and internal review-track endpoints', async () => {
  const { db } = makeMockDb();
  const service = new ReviewTracksService(db);
  const studentCtrl = new StudentReviewTracksController(db, service);
  const internalCtrl = new InternalReviewTracksController(db, { requireClass: async () => {} }, service);

  const teacherReq = { principal: { id: 't1', name: 'Marina', email: 'm@x', roles: ['teacher'] } };
  const outsiderStudentReq = { principal: { id: 'acc-bia', name: 'Bia', email: 'b@x', roles: ['student'] } };

  await assert.rejects(() => studentCtrl.getTrack(SUBJECT_HIST, teacherReq), /Apenas estudantes/);
  await assert.rejects(() => studentCtrl.getTrack(SUBJECT_HIST, outsiderStudentReq), /matrícula ativa/);

  // Student Lucas cannot request internal review-context for another student (Bia)
  await assert.rejects(
    () => internalCtrl.reviewContext(CLASS_A, STU_BIA, { userId: 'acc-lucas', subjectId: SUBJECT_HIST }),
    /fora do contexto autorizado/,
  );

  // Lucas accessing his own track works cleanly with zero internal labels
  const own = await studentCtrl.requestTrack(
    SUBJECT_HIST,
    {},
    { principal: { id: 'acc-lucas', name: 'Lucas', email: 'lucas@demo.cortex.test', roles: ['student'] } },
  );
  assert.equal(own.track.stateJson.trackStatus, 'FALLBACK_DETERMINISTIC');
  assert.equal(/tentativa_cola/i.test(JSON.stringify(own)), false);
});

test('saveReviewTrack filters ineligible allowedChunkIds, scopes fallback gap transition to targetTopic, and evaluateAndResolveGaps normalizes accents/case', async () => {
  const { db, gaps, studyRecords, tracks } = makeMockDb();
  const FOREIGN_CHUNK = '99999999-9999-4999-8999-999999999999';
  gaps.push({
    id: '30000000-0000-4000-8000-000000000099',
    studentId: STU_LUCAS,
    classId: CLASS_A,
    subjectId: SUBJECT_HIST,
    kind: 'duvida_recorrente',
    status: 'aberta',
    topic: 'Constituição de 1988',
    description: 'Dúvida sobre sufrágio universal.',
    resolvedAt: null,
    createdAt: new Date('2026-12-08T13:00:00Z'),
  });

  const service = new ReviewTracksService(db);
  const saved = await service.saveReviewTrack({
    studentId: STU_LUCAS,
    classId: CLASS_A,
    subjectId: SUBJECT_HIST,
    targetTopic: 'Constituição de 1824',
    trackStatus: 'READY',
    allowedChunkIds: [CHUNK_1824, FOREIGN_CHUNK],
    steps: [{ step: 1, title: 'Base', instruction: 'Releia o trecho.', chunkIds: [CHUNK_1824] }],
  });

  assert.deepEqual(saved.track.stateJson.allowedChunkIds, [CHUNK_1824]);
  assert.equal(saved.transitionedGapsCount, 2);
  assert.equal(gaps.find(g => g.topic === 'Constituição de 1988')?.status, 'aberta');

  studyRecords.push({
    id: 'rec-2',
    studentId: STU_LUCAS,
    classId: CLASS_A,
    subjectId: SUBJECT_HIST,
    topic: 'constituicao de 1824',
    signalType: 'progresso',
    createdAt: new Date('2026-12-08T14:00:00Z'),
  });

  const resolved = await service.evaluateAndResolveGaps({
    studentId: STU_LUCAS,
    classId: CLASS_A,
    subjectId: SUBJECT_HIST,
    targetTopic: 'constituicao de 1824',
  });
  assert.equal(resolved.resolved, true);
  assert.equal(resolved.resolvedCount, 2);
  assert.equal(tracks[0].status, 'concluida');
  assert.equal(gaps.find(g => g.topic === 'Constituição de 1988')?.status, 'aberta');
});
