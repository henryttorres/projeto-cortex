import assert from 'node:assert/strict';
import test from 'node:test';
import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import { AiInternalController } from '../dist/ai-bridge.js';
import {
  InternalReviewTracksController,
  ReviewTracksService,
  StudentReviewTracksController,
} from '../dist/review-tracks.js';
import { ServiceController } from '../dist/teams.js';
import { SubjectsController } from '../dist/subjects.js';

const CLASS_A = '11111111-1111-4111-8111-111111111111';
const SUBJECT_A = '22222222-2222-4222-8222-222222222222';
const STU_LUCAS = '10000000-0000-4000-8000-000000000001';
const STU_OTHER = '10000000-0000-4000-8000-000000000099';
const CHUNK_1 = '8eac149e-0d3f-4552-a04d-4188069ad3d6';

test('AiInternalController blocks student on diagnosis (403) and scopes learningGaps to own studentId', async () => {
  let lastGapWhere = null;
  const db = {
    account: {
      findUnique: async ({ where }) => {
        if (where.id === 'acc-student') {
          return { id: 'acc-student', name: 'Lucas', email: 'lucas@test', active: true, roles: [{ role: 'student' }] };
        }
        return { id: 'acc-teacher', name: 'Marina', email: 'marina@test', active: true, roles: [{ role: 'teacher' }] };
      },
    },
    enrollment: {
      findFirst: async () => ({ studentId: STU_LUCAS }),
    },
    subject: {
      findFirst: async () => ({ id: SUBJECT_A }),
    },
    learningGap: {
      findMany: async ({ where }) => {
        lastGapWhere = where;
        return [{ kind: 'duvida_recorrente', description: 'Dúvida', createdAt: new Date() }];
      },
    },
    classDiagnosis: {
      findFirst: async () => ({ summary: 'Resumo docente', recommendations: 'Rec', indicators: {}, createdAt: new Date() }),
    },
  };
  const ctrl = new AiInternalController(db, { requireClass: async () => {} });

  await assert.rejects(
    () => ctrl.diagnosis(CLASS_A, { userId: 'acc-student', subjectId: SUBJECT_A }),
    err => err instanceof ForbiddenException && err.getStatus() === 403,
  );
  const staffDiag = await ctrl.diagnosis(CLASS_A, { userId: 'acc-teacher', subjectId: SUBJECT_A });
  assert.equal(staffDiag.summary, 'Resumo docente');

  await ctrl.learningGaps(CLASS_A, { userId: 'acc-student', subjectId: SUBJECT_A });
  assert.equal(lastGapWhere.studentId, STU_LUCAS);

  await ctrl.learningGaps(CLASS_A, { userId: 'acc-teacher', subjectId: SUBJECT_A });
  assert.equal('studentId' in lastGapWhere, false);
});

test('InternalReviewTracksController verifies active enrollment for studentId even when called by staff', async () => {
  const db = {
    account: {
      findUnique: async () => ({ id: 'acc-teacher', name: 'Marina', email: 'm@test', active: true, roles: [{ role: 'teacher' }] }),
    },
    enrollment: {
      findFirst: async ({ where }) => where.studentId === STU_LUCAS ? { studentId: STU_LUCAS } : null,
    },
    subject: {
      findFirst: async () => ({ id: SUBJECT_A }),
    },
  };
  const ctrl = new InternalReviewTracksController(db, { requireClass: async () => {} }, {});

  await assert.rejects(
    () => ctrl.reviewContext(CLASS_A, STU_OTHER, { userId: 'acc-teacher', subjectId: SUBJECT_A }),
    /matrícula ativa/,
  );
});

test('ServiceController blocks non-staff (student) on queue and command with 403', async () => {
  const db = { ticket: { findMany: async () => [] } };
  const ctrl = new ServiceController(db);
  const studentReq = { principal: { id: 'acc-student', name: 'Lucas', email: 'lucas@test', roles: ['student'] } };
  const supportReq = { principal: { id: 'acc-support', name: 'Suporte', email: 'sup@test', roles: ['support'] } };

  await assert.rejects(() => ctrl.queue(studentReq), err => err instanceof ForbiddenException);
  await assert.rejects(
    () => ctrl.command('11111111-1111-4111-8111-111111111111', { requestId: '22222222-2222-4222-8222-222222222222', version: 0, action: 'escalate', message: 'msg', value: 'coordinator' }, studentReq),
    err => err instanceof ForbiddenException,
  );
  const ok = await ctrl.queue(supportReq);
  assert.deepEqual(ok.items, []);
});

test('StudentReviewTracksController omits gapIds, sourceMode, modelUsed and internal IDs from student payload', async () => {
  const tracks = [];
  const db = {
    subject: {
      findFirst: async () => ({ id: SUBJECT_A, name: 'História', classId: CLASS_A }),
      findUnique: async () => ({ id: SUBJECT_A, name: 'História', classId: CLASS_A }),
    },
    student: {
      findFirst: async () => ({ id: STU_LUCAS }),
    },
    ragDocumentChunk: {
      findMany: async () => [{
        id: CHUNK_1,
        classId: CLASS_A,
        subjectId: SUBJECT_A,
        documentId: null,
        title: 'Constituição de 1824',
        sourceName: 'hist.pdf',
        chunkIndex: 0,
        pageNumber: 1,
        content: 'Poder Moderador e voto censitário.',
        createdAt: new Date(),
      }],
    },
    learningGap: {
      findMany: async () => [{
        id: '30000000-0000-4000-8000-000000000001',
        studentId: STU_LUCAS,
        classId: CLASS_A,
        subjectId: SUBJECT_A,
        kind: 'tentativa_cola',
        status: 'aberta',
        topic: 'Constituição de 1824',
        description: 'Tentativa de cola',
        createdAt: new Date(),
      }],
      updateMany: async () => ({ count: 1 }),
    },
    studentStudyRecord: { findMany: async () => [] },
    studentReviewTrack: {
      findFirst: async () => null,
      findMany: async () => tracks,
      create: async ({ data }) => {
        const created = { id: 'track-1', updatedAt: new Date(), ...data };
        tracks.push(created);
        return created;
      },
    },
    $transaction: async fn => fn(db),
  };

  const service = new ReviewTracksService(db);
  const ctrl = new StudentReviewTracksController(db, service);
  const studentReq = { principal: { id: 'acc-student', name: 'Lucas', email: 'lucas@test', roles: ['student'] } };

  const posted = await ctrl.requestTrack(SUBJECT_A, {}, studentReq);
  assert.equal('studentId' in posted.track, false);
  assert.equal('gapIds' in posted.track.stateJson, false);
  assert.equal('sourceMode' in posted.track.stateJson, false);
  assert.equal('modelUsed' in posted.track.stateJson, false);
  assert.equal('gapIds' in posted.consolidatedTopics[0], false);
  assert.equal(posted.track.stateJson.trackStatus, 'FALLBACK_DETERMINISTIC');

  const fetched = await ctrl.getTrack(SUBJECT_A, studentReq);
  assert.equal('studentId' in fetched.activeTrack, false);
  assert.equal('gapIds' in fetched.activeTrack.stateJson, false);
  assert.equal('sourceMode' in fetched.activeTrack.stateJson, false);
  assert.equal('modelUsed' in fetched.activeTrack.stateJson, false);
});

test('SubjectsController.list counts only COMPLETED or legacy (documentId=null) ragChunks', async () => {
  let capturedInclude = null;
  const db = {
    subject: {
      findMany: async ({ include }) => {
        capturedInclude = include;
        return [{ id: SUBJECT_A, name: 'História', notebookLmUrl: null, _count: { ragChunks: 2 } }];
      },
    },
  };
  const ctrl = new SubjectsController(db, { requireClass: async () => {} });
  const list = await ctrl.list(CLASS_A, { principal: { id: 't1', name: 'M', email: 'm@t', roles: ['teacher'] } });
  assert.equal(list[0].ragChunkCount, 2);
  assert.deepEqual(
    capturedInclude._count.select.ragChunks.where.OR,
    [{ documentId: null }, { document: { status: 'COMPLETED' } }],
  );
});
