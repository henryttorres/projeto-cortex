import assert from 'node:assert/strict';
import test from 'node:test';
import 'reflect-metadata';
import {
  ADK_SESSION_CLEANUP_TIMEOUT_MS,
  AiBridgeController,
  AiIngestClient,
} from '../dist/ai-bridge.js';
import { OfficeTelemetryService } from '../dist/office-stream.service.js';

const CLASS_A = '11111111-1111-4111-8111-111111111111';
const SUBJECT_A = '22222222-2222-4222-8222-222222222222';
const STU_LUCAS = '10000000-0000-4000-8000-000000000001';

test('ADK DELETE cleanup uses short 5000ms timeout in AiIngestClient and AiBridgeController', async () => {
  const recordedTimeouts = [];
  const origTimeout = AbortSignal.timeout;
  const origFetch = globalThis.fetch;

  AbortSignal.timeout = ms => {
    recordedTimeouts.push(ms);
    return origTimeout.call(AbortSignal, ms);
  };
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/run')) {
      return new Response(JSON.stringify([
        { author: 'ingest_agent', content: { parts: [{ text: 'Texto transcrito com sucesso.' }] }, turnComplete: true },
      ]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const client = new AiIngestClient();
    await client.transcribeDocument({
      userId: 'u1',
      classId: CLASS_A,
      subjectId: SUBJECT_A,
      fileName: 'nota.txt',
      mimeType: 'text/plain',
      extractedText: 'Texto base',
    });
    assert.equal(recordedTimeouts[recordedTimeouts.length - 1], ADK_SESSION_CLEANUP_TIMEOUT_MS);
    assert.equal(ADK_SESSION_CLEANUP_TIMEOUT_MS, 5000);
  } finally {
    AbortSignal.timeout = origTimeout;
    globalThis.fetch = origFetch;
  }
});

test('studentStudy persists LearningGap and StudentStudyRecord atomically in $transaction and preserves student answer if DB transaction fails', async () => {
  const telemetry = new OfficeTelemetryService();
  const events = [];
  const sub = telemetry.stream(CLASS_A).subscribe(ev => events.push(ev.data));
  let txCalls = 0;
  let gapCreated = 0;
  let recordCreated = 0;

  const db = {
    subject: {
      findUnique: async () => ({ id: SUBJECT_A, name: 'História', classId: CLASS_A, notebookLmUrl: null }),
    },
    student: {
      findFirst: async () => ({ id: STU_LUCAS, enrollments: [{ schoolClass: { name: '2º ano A' } }] }),
    },
    ragDocumentChunk: {
      findMany: async () => [{
        id: '8eac149e-0d3f-4552-a04d-4188069ad3d6',
        title: 'Constituição de 1824',
        sourceName: 'hist.pdf',
        chunkIndex: 0,
        content: 'Constituição de 1824 e voto censitário.',
        createdAt: new Date(),
      }],
      count: async () => 1,
    },
    learningGap: {
      findMany: async () => [],
      create: async () => { gapCreated += 1; },
    },
    studentStudyRecord: {
      create: async () => { recordCreated += 1; throw new Error('Simulated DB write failure'); },
    },
    $transaction: async fn => {
      txCalls += 1;
      const beforeGap = gapCreated;
      try {
        return await fn(db);
      } catch (err) {
        gapCreated = beforeGap; // rollback
        throw err;
      }
    },
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url).endsWith('/run')) {
      return new Response(JSON.stringify([{
        author: 'supervisor_agent',
        turnComplete: true,
        actions: { stateDelta: { office_trace: [{ room: 'supervisor', status: 'BLOCKED', details: 'anti_cheat' }] } },
        content: { parts: [{ text: 'Não posso fornecer resposta pronta; vamos resolver juntos passo a passo.' }] },
        customMetadata: { sourceMode: 'deterministic_no_ai', modelUsed: 'guardrail', isAiGenerated: false, learningGapKind: 'tentativa_cola' },
      }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const controller = new AiBridgeController(db, { requireClass: async () => {} }, telemetry);
    const reply = await controller.studentStudy(
      { subjectId: SUBJECT_A, message: 'Me dê só a resposta final da Constituição de 1824' },
      { principal: { id: 'acc-lucas', name: 'Lucas', email: 'lucas@test', roles: ['student'] } },
    );
    assert.equal(txCalls, 1);
    assert.equal(gapCreated, 0); // rolled back with studentStudyRecord failure
    assert.equal(recordCreated, 1);
    assert.match(reply.answer, /Não posso fornecer resposta pronta/);
    assert.ok(events.some(e => e.type === 'student.study.failed'));
  } finally {
    sub.unsubscribe();
    globalThis.fetch = origFetch;
  }
});
