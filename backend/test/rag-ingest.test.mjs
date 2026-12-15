import assert from 'node:assert/strict';
import test from 'node:test';
import 'reflect-metadata';
import { ConflictException, InternalServerErrorException } from '@nestjs/common';
import {
  computeRagContentHash,
  eligibleRagChunkWhere,
  estimateChunkPageNumber,
  RagIngestController,
  RagIngestService,
  searchRagChunks,
  STALE_IN_FLIGHT_MS,
} from '../dist/rag-ingest.js';
import { OfficeTelemetryService } from '../dist/office-stream.service.js';

const CLASS_A = '11111111-1111-4111-8111-111111111111';
const SUBJECT_A = '22222222-2222-4222-8222-222222222222';
const teacherReq = { principal: { id: 'teacher-1', name: 'Marina', email: 'marina@demo.cortex.test', roles: ['teacher'] } };

function makeInMemoryDb({ failCommitTx = false } = {}) {
  const docs = new Map();
  const chunks = [];
  const transitions = [];
  let seq = 0;

  const keyOf = ({ classId, subjectId, contentHash }) => `${classId}:${subjectId}:${contentHash}`;
  const findDocById = id => [...docs.values()].find(d => d.id === id) || null;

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
      create: async ({ data }) => {
        const k = keyOf(data);
        if (docs.has(k)) {
          const err = new Error('Unique constraint failed');
          err.code = 'P2002';
          throw err;
        }
        const created = { id: `doc-${++seq}`, createdAt: new Date(), updatedAt: new Date(), errorDetail: null, ...data };
        docs.set(k, created);
        transitions.push(created.status);
        return created;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const [k, doc] of docs.entries()) {
          const idMatches = !where.id || doc.id === where.id;
          const statusMatches = !where.status || doc.status === where.status;
          const updatedAtMatches = !where.updatedAt || new Date(doc.updatedAt).getTime() === new Date(where.updatedAt).getTime();
          if (idMatches && statusMatches && updatedAtMatches) {
            const updated = { ...doc, ...data, updatedAt: new Date() };
            docs.set(k, updated);
            if (data.status) transitions.push(data.status);
            count += 1;
          }
        }
        return { count };
      },
    },
    ragDocumentChunk: {
      findMany: async ({ where }) => chunks.filter(chunk => {
        if (where.classId && chunk.classId !== where.classId) return false;
        if (where.subjectId && chunk.subjectId !== where.subjectId) return false;
        if (Array.isArray(where.OR)) {
          const doc = chunk.documentId ? findDocById(chunk.documentId) : null;
          return where.OR.some(cond => {
            if ('documentId' in cond && cond.documentId === null) return chunk.documentId === null;
            if (cond.document?.status) return doc?.status === cond.document.status;
            return false;
          });
        }
        return true;
      }),
      deleteMany: async ({ where }) => {
        for (let i = chunks.length - 1; i >= 0; i--) {
          if (chunks[i].documentId === where.documentId) chunks.splice(i, 1);
        }
        return { count: 0 };
      },
      create: async ({ data }) => {
        if (failCommitTx) throw new Error('Simulated PostgreSQL transaction failure');
        const created = { id: `chunk-${++seq}`, createdAt: new Date(), ...data };
        chunks.push(created);
        return created;
      },
    },
    $transaction: async fn => {
      const snapshotChunks = chunks.map(c => ({ ...c }));
      const snapshotDocs = new Map([...docs.entries()].map(([k, v]) => [k, { ...v }]));
      try {
        return await fn(db);
      } catch (err) {
        chunks.splice(0, chunks.length, ...snapshotChunks);
        docs.clear();
        for (const [k, v] of snapshotDocs.entries()) docs.set(k, v);
        throw err;
      }
    },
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

test('concurrent duplicate upload while in-flight returns 409 Conflict without resetting status or duplicating chunks', async () => {
  const { db, docs, chunks } = makeInMemoryDb();
  let releaseTranscribe;
  const transcribeStarted = new Promise(resolve => {
    releaseTranscribe = resolve;
  });
  let finishFirst;
  const firstCanFinish = new Promise(resolve => {
    finishFirst = resolve;
  });

  const ingestClient = {
    transcribeDocument: async () => {
      releaseTranscribe();
      await firstCanFinish;
      return {
        text: 'Conteúdo transcrito sobre a Constituição de 1891 e o fim do voto censitário.',
        sourceMode: 'gemini_lite',
        modelUsed: 'gemini-flash-lite-latest',
        isAiGenerated: true,
      };
    },
  };
  const service = new RagIngestService(db);
  const controller = new RagIngestController(db, { requireClass: async () => {} }, new OfficeTelemetryService(), ingestClient, service);
  const buf = Buffer.from('Texto denso de teste para simular upload concorrente com transcribeWithAi ativo.', 'utf8');

  // Primeiro upload entra em EXTRACTING -> OCR_PENDING (aguardando Receptor Data)
  const firstPromise = controller.uploadFile(
    CLASS_A,
    { originalname: 'concorrente.txt', mimetype: 'text/plain', size: buf.length, buffer: buf },
    { subjectId: SUBJECT_A, title: 'Material Concorrente', transcribeWithAi: 'true' },
    teacherReq,
  );
  await transcribeStarted;

  // Forca status EXTRACTING para validar bloqueio 409 de estados em voo (RECEIVED/EXTRACTING/CHUNKING)
  const [inFlightDoc] = [...docs.values()];
  inFlightDoc.status = 'EXTRACTING';

  await assert.rejects(
    () => controller.uploadFile(
      CLASS_A,
      { originalname: 'concorrente.txt', mimetype: 'text/plain', size: buf.length, buffer: buf },
      { subjectId: SUBJECT_A, title: 'Material Concorrente', transcribeWithAi: 'true' },
      teacherReq,
    ),
    err => err instanceof ConflictException && err.getStatus() === 409,
  );

  // Restaura OCR_PENDING para o primeiro concluir com segurança
  inFlightDoc.status = 'OCR_PENDING';
  finishFirst();
  const completed = await firstPromise;
  assert.equal(completed.status, 'COMPLETED');
  assert.equal(chunks.length, 1);
});

test('transaction failure during CHUNKING transitions RagDocument to FAILED with errorDetail, publishes SSE ingest.failed, and returns clean HTTP 500', async () => {
  const { db, docs, chunks, transitions } = makeInMemoryDb({ failCommitTx: true });
  const telemetry = new OfficeTelemetryService();
  const events = [];
  const sub = telemetry.stream(CLASS_A).subscribe(ev => events.push(ev.data));
  const service = new RagIngestService(db);
  const controller = new RagIngestController(db, { requireClass: async () => {} }, telemetry, {}, service);
  const buf = Buffer.from('Constituição de 1988 garantiu sufrágio universal sem exigência de renda mínima.', 'utf8');

  try {
    await assert.rejects(
      () => controller.uploadFile(
        CLASS_A,
        { originalname: 'falha-chunking.txt', mimetype: 'text/plain', size: buf.length, buffer: buf },
        { subjectId: SUBJECT_A, title: 'Falha em Chunking' },
        teacherReq,
      ),
      err => err instanceof InternalServerErrorException && /Não foi possível concluir a indexação/.test(err.message),
    );
  } finally {
    sub.unsubscribe();
  }

  const [failedDoc] = [...docs.values()];
  assert.equal(failedDoc.status, 'FAILED');
  assert.match(failedDoc.errorDetail, /Simulated PostgreSQL transaction failure/);
  assert.equal(chunks.length, 0);
  assert.deepEqual(transitions, ['RECEIVED', 'EXTRACTING', 'CHUNKING', 'FAILED']);
  assert.ok(events.some(e => e.type === 'ingest.failed' && e.status === 'ALERT'));
});

test('stale in-flight document older than STALE_IN_FLIGHT_MS is reclaimed atomically without 409 deadlock', async () => {
  const { db, docs, chunks } = makeInMemoryDb();
  const buf = Buffer.from('A Constituição de 1891 instituiu a República federativa no Brasil.', 'utf8');
  const hash = computeRagContentHash(buf);
  const staleDate = new Date(Date.now() - STALE_IN_FLIGHT_MS - 10_000);
  docs.set(`${CLASS_A}:${SUBJECT_A}:${hash}`, {
    id: 'doc-stale',
    classId: CLASS_A,
    subjectId: SUBJECT_A,
    title: 'Stale',
    sourceName: 'stale.txt',
    mimeType: 'text/plain',
    contentHash: hash,
    status: 'EXTRACTING',
    totalPages: 1,
    lastProcessedPage: 0,
    errorDetail: null,
    createdAt: staleDate,
    updatedAt: staleDate,
  });

  const service = new RagIngestService(db);
  const controller = new RagIngestController(db, { requireClass: async () => {} }, new OfficeTelemetryService(), {}, service);
  const recovered = await controller.uploadFile(
    CLASS_A,
    { originalname: 'stale.txt', mimetype: 'text/plain', size: buf.length, buffer: buf },
    { subjectId: SUBJECT_A, title: 'Recuperado após crash' },
    teacherReq,
  );
  assert.equal(recovered.status, 'COMPLETED');
  assert.equal(recovered.documentId, 'doc-stale');
  assert.equal(chunks.length, 1);
});

test('searchRagChunks returns only COMPLETED and legacy (documentId=null) chunks within (classId, subjectId)', async () => {
  const { db, docs, chunks } = makeInMemoryDb();
  const OTHER_CLASS = '99999999-9999-4999-8999-999999999999';

  docs.set('completed', { id: 'doc-completed', classId: CLASS_A, subjectId: SUBJECT_A, status: 'COMPLETED' });
  docs.set('failed', { id: 'doc-failed', classId: CLASS_A, subjectId: SUBJECT_A, status: 'FAILED' });
  docs.set('ocr', { id: 'doc-ocr', classId: CLASS_A, subjectId: SUBJECT_A, status: 'OCR_PENDING' });
  docs.set('other', { id: 'doc-other', classId: OTHER_CLASS, subjectId: SUBJECT_A, status: 'COMPLETED' });

  chunks.push(
    { id: 'c-completed', classId: CLASS_A, subjectId: SUBJECT_A, documentId: 'doc-completed', title: 'Constituição 1824', sourceName: 'ok.txt', chunkIndex: 0, content: 'Poder Moderador aprovado na Constituição de 1824.', createdAt: new Date() },
    { id: 'c-legacy', classId: CLASS_A, subjectId: SUBJECT_A, documentId: null, title: 'Seed Legada', sourceName: 'seed.txt', chunkIndex: 0, content: 'Voto censitário da Constituição de 1824.', createdAt: new Date() },
    { id: 'c-failed', classId: CLASS_A, subjectId: SUBJECT_A, documentId: 'doc-failed', title: 'Falho', sourceName: 'fail.txt', chunkIndex: 0, content: 'Constituição de 1824 em documento falho.', createdAt: new Date() },
    { id: 'c-ocr', classId: CLASS_A, subjectId: SUBJECT_A, documentId: 'doc-ocr', title: 'OCR Pendente', sourceName: 'ocr.png', chunkIndex: 0, content: 'Constituição de 1824 aguardando OCR.', createdAt: new Date() },
    { id: 'c-other-class', classId: OTHER_CLASS, subjectId: SUBJECT_A, documentId: 'doc-other', title: 'Outra Turma', sourceName: 'other.txt', chunkIndex: 0, content: 'Constituição de 1824 de outra turma.', createdAt: new Date() },
  );

  const where = eligibleRagChunkWhere(CLASS_A, SUBJECT_A);
  assert.deepEqual(where.OR, [{ documentId: null }, { document: { status: 'COMPLETED' } }]);

  const found = await searchRagChunks(db, { classId: CLASS_A, subjectId: SUBJECT_A, query: 'Constituição 1824' });
  const ids = found.map(c => c.id).sort();
  assert.deepEqual(ids, ['c-completed', 'c-legacy']);
});
