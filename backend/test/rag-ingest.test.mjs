import assert from 'node:assert/strict';
import test from 'node:test';
import 'reflect-metadata';
import { computeRagContentHash, estimateChunkPageNumber, RagIngestController } from '../dist/rag-ingest.js';
import { OfficeTelemetryService } from '../dist/office-stream.service.js';

const CLASS_A = '11111111-1111-4111-8111-111111111111';
const SUBJECT_A = '22222222-2222-4222-8222-222222222222';
const teacherReq = { principal: { id: 'teacher-1', name: 'Marina', email: 'marina@demo.cortex.test', roles: ['teacher'] } };

function makeInMemoryDb() {
  const docs = new Map();
  const chunks = [];
  const transitions = [];
  let seq = 0;

  const keyOf = ({ classId, subjectId, contentHash }) => `${classId}:${subjectId}:${contentHash}`;

  const db = {
    subject: { findFirst: async () => ({ id: SUBJECT_A }) },
    ragDocument: {
      findUnique: async ({ where }) => {
        const doc = docs.get(keyOf(where.classId_subjectId_contentHash));
        if (!doc) return null;
        return {
          ...doc,
          chunks: chunks.filter(c => c.documentId === doc.id).sort((a, b) => a.chunkIndex - b.chunkIndex),
        };
      },
      upsert: async ({ where, update, create }) => {
        const k = keyOf(where.classId_subjectId_contentHash);
        const existing = docs.get(k);
        const next = existing
          ? { ...existing, ...update }
          : { id: `doc-${++seq}`, createdAt: new Date(), updatedAt: new Date(), ...create };
        docs.set(k, next);
        transitions.push(next.status);
        return next;
      },
      update: async ({ where, data }) => {
        for (const [k, doc] of docs.entries()) {
          if (doc.id === where.id) {
            const updated = { ...doc, ...data, updatedAt: new Date() };
            docs.set(k, updated);
            if (data.status) transitions.push(data.status);
            return updated;
          }
        }
        throw new Error('Doc not found');
      },
    },
    ragDocumentChunk: {
      deleteMany: async ({ where }) => {
        for (let i = chunks.length - 1; i >= 0; i--) {
          if (chunks[i].documentId === where.documentId) chunks.splice(i, 1);
        }
        return { count: 0 };
      },
      create: async ({ data }) => {
        const created = { id: `chunk-${++seq}`, createdAt: new Date(), ...data };
        chunks.push(created);
        return created;
      },
    },
    $transaction: async fn => fn(db),
  };
  return { db, docs, chunks, transitions };
}

test('uploadFile is idempotent by SHA-256 hash and transitions RECEIVED -> EXTRACTING -> CHUNKING -> COMPLETED', async () => {
  const { db, chunks, transitions } = makeInMemoryDb();
  const controller = new RagIngestController(db, { requireClass: async () => {} }, new OfficeTelemetryService(), {});
  const buf = Buffer.from('A Constituição Imperial de 1824 instituiu o Poder Moderador e eleições indiretas em dois graus com voto censitário.', 'utf8');

  const first = await controller.uploadFile(
    CLASS_A,
    { originalname: 'constituicao-1824.txt', mimetype: 'text/plain', size: buf.length, buffer: buf },
    { subjectId: SUBJECT_A, title: 'Constituição de 1824' },
    teacherReq,
  );
  assert.equal(first.status, 'COMPLETED');
  assert.equal(first.deduplicated, false);
  assert.equal(first.contentHash, computeRagContentHash(buf));
  assert.equal(first.chunks.length, 1);
  assert.equal(first.chunks[0].documentId, first.documentId);
  assert.equal(first.chunks[0].pageNumber, 1);
  assert.equal(first.chunks[0].ingestMode, 'deterministic');
  assert.deepEqual(transitions, ['RECEIVED', 'EXTRACTING', 'CHUNKING', 'COMPLETED']);

  // Re-uploading the exact same buffer must NOT duplicate chunks
  const second = await controller.uploadFile(
    CLASS_A,
    { originalname: 'constituicao-1824.txt', mimetype: 'text/plain', size: buf.length, buffer: buf },
    { subjectId: SUBJECT_A, title: 'Constituição de 1824' },
    teacherReq,
  );
  assert.equal(second.deduplicated, true);
  assert.equal(second.documentId, first.documentId);
  assert.equal(chunks.length, 1);
});

test('image upload enters OCR_PENDING when Receptor Data fails, records errorDetail, and recovers on retry without duplicating chunks', async () => {
  const { db, docs, chunks, transitions } = makeInMemoryDb();
  let failTranscribe = true;
  const ingestClient = {
    transcribeDocument: async () => {
      if (failTranscribe) throw new Error('Receptor Data indisponível (503).');
      return {
        text: 'Diagrama histórico transcrito: o Poder Moderador na Constituição de 1824 supervisionava os demais poderes.',
        sourceMode: 'gemini_lite',
        modelUsed: 'gemini-flash-lite-latest',
        isAiGenerated: true,
      };
    },
  };
  const controller = new RagIngestController(db, { requireClass: async () => {} }, new OfficeTelemetryService(), ingestClient);
  const pngBuf = Buffer.from('\x89PNG\r\n\x1a\nfakescan', 'binary');

  await assert.rejects(
    () => controller.uploadFile(
      CLASS_A,
      { originalname: 'pagina-escaneada.png', mimetype: 'image/png', size: pngBuf.length, buffer: pngBuf },
      { subjectId: SUBJECT_A, title: 'Página Escaneada' },
      teacherReq,
    ),
    /Receptor Data está indisponível/,
  );

  const [pendingDoc] = [...docs.values()];
  assert.equal(pendingDoc.status, 'OCR_PENDING');
  assert.equal(pendingDoc.lastProcessedPage, 0);
  assert.match(pendingDoc.errorDetail, /503/);
  assert.equal(chunks.length, 0);

  // Retry once Receptor Data is back -> transitions cleanly to COMPLETED on the same documentId
  failTranscribe = false;
  const recovered = await controller.uploadFile(
    CLASS_A,
    { originalname: 'pagina-escaneada.png', mimetype: 'image/png', size: pngBuf.length, buffer: pngBuf },
    { subjectId: SUBJECT_A, title: 'Página Escaneada' },
    teacherReq,
  );
  assert.equal(recovered.status, 'COMPLETED');
  assert.equal(recovered.documentId, pendingDoc.id);
  assert.equal(recovered.deduplicated, false);
  assert.equal(recovered.ingestMode, 'multimodal_ai');
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].documentId, pendingDoc.id);
  assert.equal(chunks[0].ingestMode, 'multimodal_ai');
  assert.ok(transitions.includes('OCR_PENDING'));
  assert.equal(estimateChunkPageNumber(2, 4, 2), 2);
});
