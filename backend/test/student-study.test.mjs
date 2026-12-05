import assert from 'node:assert/strict';
import test from 'node:test';
import 'reflect-metadata';
import { AiBridgeController } from '../dist/ai-bridge.js';

const CLASS_A = '11111111-1111-4111-8111-111111111111';
const SUBJECT_A = '22222222-2222-4222-8222-222222222222';
const SUBJECT_B = '33333333-3333-4333-8333-333333333333';
const chunk = { id: 'c1', title: 'Frações', sourceName: 'fracoes.pdf', chunkIndex: 0, content: 'Fração representa partes de um todo.', createdAt: new Date() };

function makeController() {
  const db = {
    subject: {
      findUnique: async ({ where }) => where.id === SUBJECT_A
        ? { id: SUBJECT_A, name: 'Matemática', classId: CLASS_A, notebookLmUrl: null }
        : where.id === SUBJECT_B ? { id: SUBJECT_B, name: 'Outra', classId: 'other-class', notebookLmUrl: null } : null,
    },
    student: {
      findFirst: async ({ where }) => where.accountId === 'acc-1' && where.enrollments.some.classId === CLASS_A ? { id: 'stu-1' } : null,
    },
    ragDocumentChunk: { findMany: async () => [chunk] },
  };
  return new AiBridgeController(db, {});
}

const student = { principal: { id: 'acc-1', name: 'A', email: 'a@x', roles: ['student'] } };

test('enrolled student gets scoped answer without infra fields', async () => {
  process.env.CORTEX_INTERNAL_TOKEN = 'test-token';
  const realFetch = globalThis.fetch;
  let runState;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (init.method === 'DELETE') return new Response('{}', { status: 200 });
    if (u.endsWith('/sessions')) { runState = JSON.parse(init.body).state; return new Response('{}', { status: 200 }); }
    return Response.json([{
      turnComplete: true,
      content: { parts: [{ text: 'O que representa o denominador? [Fonte id=c1]' }] },
      customMetadata: { sourceMode: 'gemini', modelUsed: 'gemini-2.5-flash', isAiGenerated: true },
    }]);
  };
  try {
    const result = await makeController().studentStudy({ subjectId: SUBJECT_A, message: 'Explique frações' }, student);
    assert.deepEqual(Object.keys(result).sort(), ['answer', 'blocked', 'chunksCount', 'citations', 'notebookLmUrl', 'sourceMode']);
    assert.equal(result.chunksCount, 1);
    assert.equal(result.blocked, false);
    assert.equal(runState.cortex_profile, 'student');
    assert.equal(runState.cortex_student_id, 'stu-1');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('student is blocked on another class subject and on teacher routes', async () => {
  const controller = makeController();
  await assert.rejects(() => controller.studentStudy({ subjectId: SUBJECT_B, message: 'Oi tutor' }, student), /matrícula ativa/);
  await assert.rejects(() => controller.studentStudy({ subjectId: '44444444-4444-4444-8444-444444444444', message: 'Oi tutor' }, student), /matrícula ativa/);
  await assert.rejects(() => controller.assist({ classId: CLASS_A, subjectId: SUBJECT_A, message: 'plano' }, student), /assistente docente/);
  await assert.rejects(() => controller.ingestTranscribe({ classId: CLASS_A, subjectId: SUBJECT_A, message: 'texto' }, student), /Receptor Data/);
  const teacher = { principal: { id: 't', name: 'T', email: 't@x', roles: ['teacher'] } };
  await assert.rejects(() => controller.studentStudy({ subjectId: SUBJECT_A, message: 'Oi tutor' }, teacher), /estudantes/);
});
