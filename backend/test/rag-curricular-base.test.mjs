import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCurricularEmbeddingJson,
  extractChunkCurricularMeta,
  searchRagChunks,
} from '../dist/rag-ingest.js';

const CLASS_A = 'a2686ef2-1ffa-4615-8ebb-67cd76af6aa9';
const HISTORIA_ID = '7ae80355-3a6d-4c42-b624-1665c4e739ea';
const MATEMATICA_ID = '0512aa55-f2a4-4efc-b1d6-562143e0f31b';

test('searchRagChunks filtra por classId, subjectId e theme antes da similaridade e preserva quarentena', async () => {
  const dataset = [
    {
      id: 'math-chunk-1',
      classId: CLASS_A,
      subjectId: MATEMATICA_ID,
      title: 'Constituição e Estatística do Poder Moderador',
      sourceName: 'Material Matematica',
      chunkIndex: 0,
      content: 'Poder Moderador e Constituição Imperial de 1824 Imperador citado em problema estatístico.',
      embeddingJson: { cortexMeta: { scope: 'common_static_base', theme: 'Estatística' } },
      createdAt: new Date('2026-12-18T10:00:00Z'),
    },
    {
      id: 'hist-pm-1',
      classId: CLASS_A,
      subjectId: HISTORIA_ID,
      title: 'Constituição de 1824: Poder Moderador (art. 98)',
      sourceName: 'Material sintético de teste',
      chunkIndex: 0,
      content: 'Conforme o art. 98 da Constituição Imperial de 1824, o Poder Moderador era delegado privativamente ao Imperador.',
      embeddingJson: buildCurricularEmbeddingJson({
        scope: 'common_static_base',
        yearLevel: '2º ano EM',
        bimester: 'III Bimestre',
        theme: 'Brasil Imperial',
        coverageStatus: 'coberto',
        validationStatus: 'validated',
        sourceLicense: 'Domínio público',
      }),
      createdAt: new Date('2026-12-18T11:00:00Z'),
    },
    {
      id: 'hist-rep-1',
      classId: CLASS_A,
      subjectId: HISTORIA_ID,
      title: 'Evolução Constitucional Brasileira (1891 a 1988)',
      sourceName: 'Material sintético de teste',
      chunkIndex: 1,
      content: 'Na passagem da Constituição Republicana de 1891 à Constituição Cidadã de 1988, ampliou-se o voto.',
      embeddingJson: buildCurricularEmbeddingJson({
        scope: 'common_static_base',
        yearLevel: '2º ano EM',
        bimester: 'IV Bimestre',
        theme: 'Primeira República',
        coverageStatus: 'parcial',
        validationStatus: 'validated',
      }),
      createdAt: new Date('2026-12-18T11:05:00Z'),
    },
    {
      id: '596ed6ed-quarantined',
      classId: CLASS_A,
      subjectId: HISTORIA_ID,
      title: 'Fontes de IA',
      sourceName: 'Institucional.pdf',
      chunkIndex: 0,
      content: 'Poder Moderador Constituição 1824 Imperador Luiz Eduardo Henry Torres linkedin.com/in/',
      embeddingJson: { cortexMeta: { quarantined: true, scope: 'institutional_internal', sensitivity: 'creator_pii' } },
      createdAt: new Date('2026-11-29T14:00:00Z'),
    },
  ];

  let capturedWhere = null;
  const fakeDb = {
    ragDocumentChunk: {
      findMany: async ({ where }) => {
        capturedWhere = where;
        return dataset.filter(item => item.classId === where.classId && item.subjectId === where.subjectId);
      },
    },
  };

  const histOnly = await searchRagChunks(fakeDb, {
    classId: CLASS_A,
    subjectId: HISTORIA_ID,
    query: 'Poder Moderador Constituição 1824 Imperador',
    theme: 'Brasil Imperial',
    audience: 'student',
  });

  assert.deepEqual(capturedWhere, { classId: CLASS_A, subjectId: HISTORIA_ID });
  assert.deepEqual(histOnly.map(c => c.id), ['hist-pm-1']);

  const meta = extractChunkCurricularMeta(histOnly[0]);
  assert.equal(meta.scope, 'common_static_base');
  assert.equal(meta.yearLevel, '2º ano EM');
  assert.equal(meta.bimester, 'III Bimestre');
  assert.equal(meta.theme, 'Brasil Imperial');
  assert.equal(meta.coverageStatus, 'coberto');
  assert.equal(meta.validationStatus, 'validated');
  assert.equal(meta.sourceLicense, 'Domínio público');
});

test('searchRagChunks nao faz falso positivo por colisao de 1 palavra em consulta multi-termo fora do acervo', async () => {
  const dataset = [
    {
      id: 'praieira-1',
      classId: CLASS_A,
      subjectId: HISTORIA_ID,
      title: 'Pernambuco no Império: Confederação do Equador (1824) e Revolução Praieira (1848–1850)',
      sourceName: 'Senado Federal (BDSF)',
      chunkIndex: 0,
      content: 'A Revolução Praieira (1848–1850) em Pernambuco opôs liberais da Praia aos conservadores no Recife.',
      embeddingJson: null,
      createdAt: new Date('2026-12-18T12:00:00Z'),
    },
  ];
  const fakeDb = {
    ragDocumentChunk: {
      findMany: async () => dataset,
    },
  };
  const hits = await searchRagChunks(fakeDb, {
    classId: CLASS_A,
    subjectId: HISTORIA_ID,
    query: 'Explique as causas da Revolução Industrial na Inglaterra com base no material da disciplina.',
    audience: 'student',
  });
  assert.equal(hits.length, 0);
});
