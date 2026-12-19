import assert from 'node:assert/strict';
import test from 'node:test';
import { searchRagChunks, splitRagContent } from '../src/rag-ingest';

test('returns no chunks for conversational pings, referent-less example requests, or unrelated two-word queries', async () => {
  const chunks = [
    {
      id: '71c93254-48c0-45bb-88c4-b73f2b67cfc4',
      title: 'Constituição de 1824: Poder Moderador (art. 98)',
      sourceName: 'Material sintético de teste',
      content: 'O Poder Moderador era delegado privativamente ao Imperador.',
      chunkIndex: 0,
      createdAt: new Date('2026-12-18T12:00:00Z'),
      embeddingJson: null,
    },
    {
      id: '7b062a1e-a1d5-4fab-97d0-a738abc646bf',
      title: 'Povos Indígenas no Brasil e em Pernambuco Colonial',
      sourceName: 'Arquivo Nacional',
      content: 'A exemplo da Confederação dos Tamoios e Guerra dos Bárbaros.',
      chunkIndex: 0,
      createdAt: new Date('2026-12-18T12:00:00Z'),
      embeddingJson: null,
    },
    {
      id: '60ccc3f1-d0eb-48a7-9bb5-d698723aed77',
      title: 'Abolicionismo e Leis Abolicionistas no Brasil (1850–1888)',
      sourceName: 'Senado Federal',
      content: 'Lideranças e intelectuais negros impulsionaram a assinatura da Lei Áurea pela Princesa Isabel.',
      chunkIndex: 0,
      createdAt: new Date('2026-12-18T12:00:00Z'),
      embeddingJson: null,
    },
  ];
  const fakeDb = { ragDocumentChunk: { findMany: async () => chunks } } as any;

  for (const noise of ['teste', 'me dê um exemplo', 'o que são buracos negros?']) {
    const res = await searchRagChunks(fakeDb, { classId: 'c1', subjectId: 's1', query: noise, audience: 'student' });
    assert.equal(res.length, 0, `Esperado 0 trechos para "${noise}", recebeu ${res.length}`);
  }

  const realMatch = await searchRagChunks(fakeDb, {
    classId: 'c1',
    subjectId: 's1',
    query: 'Explique o Poder Moderador na Constituição de 1824',
    audience: 'student',
  });
  assert.equal(realMatch[0]?.id, '71c93254-48c0-45bb-88c4-b73f2b67cfc4');

  const leiAurea = await searchRagChunks(fakeDb, {
    classId: 'c1',
    subjectId: 's1',
    query: 'Lei Áurea',
    audience: 'student',
  });
  assert.equal(leiAurea[0]?.id, '60ccc3f1-d0eb-48a7-9bb5-d698723aed77');
});

test('splits source text into bounded overlapping chunks without losing tokens', () => {
  const words = Array.from({ length: 900 }, (_, index) => `conceito${index}`);
  const chunks = splitRagContent(words.join(' '));
  const preservedWords = new Set(chunks.join(' ').split(/\s+/));

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(chunk => chunk.length > 0 && chunk.length <= 1200));
  assert.ok(words.every(word => preservedWords.has(word)));
});

test('splits content with no whitespace and normalizes line endings', () => {
  const longWord = 'x'.repeat(2600);
  const chunks = splitRagContent(`${longWord}\r\n`);

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(chunk => chunk.length <= 1200));
  assert.ok(chunks.some(chunk => chunk.includes('x')));
});

test('returns no chunks for whitespace-only input', () => {
  assert.deepEqual(splitRagContent(' \r\n\t '), []);
});
