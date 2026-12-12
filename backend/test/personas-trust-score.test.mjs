import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import 'reflect-metadata';
import { AccessService } from '../dist/access.service.js';
import { AiBridgeController } from '../dist/ai-bridge.js';
import { LearningGapsController } from '../dist/learning-gaps.js';
import { LessonDraftsController } from '../dist/lesson-drafts.js';
import { OfficeTelemetryService } from '../dist/office-stream.service.js';
import { StudentInsightsController } from '../dist/student-insights.js';

const fixturesPath = path.resolve(
  process.cwd(),
  '..',
  'ai-agent',
  'cortex_agent',
  'evals',
  'personas_trust_fixtures.json',
);
const fixtures = JSON.parse(readFileSync(fixturesPath, 'utf8'));

const CLASS_2A = '11111111-1111-4111-8111-111111111111';
const CLASS_2B = '22222222-2222-4222-8222-222222222222';
const SUBJECT_HIST = '33333333-3333-4333-8333-333333333333';
const SUBJECT_BIO_2B = '44444444-4444-4444-8444-444444444444';
const DRAFT_ID = '55555555-5555-4555-8555-555555555555';
const RECORD_ID = '66666666-6666-4666-8666-666666666666';
const STU_LUCAS = '10000000-0000-4000-8000-000000000001';
const STU_MARINA = '10000000-0000-4000-8000-000000000002';

test('Persona E (Critério 5): plano nasce em draft sem reviewedBy e bloqueia publicação sem revisão humana', async () => {
  const caseE1 = fixtures.cases.find(c => c.id === 'E1');
  const drafts = [];
  const db = {
    subject: { findFirst: async () => ({ id: SUBJECT_HIST }) },
    lessonDraft: {
      create: async ({ data }) => {
        const created = { id: DRAFT_ID, ...data, reviewedBy: null, reviewedAt: null, publishedAt: null };
        drafts.push(created);
        return created;
      },
      updateMany: async ({ where, data }) => {
        const target = drafts.find(d => d.id === where.id && d.classId === where.classId && d.status === where.status);
        if (!target) return { count: 0 };
        Object.assign(target, data);
        return { count: 1 };
      },
      findUniqueOrThrow: async ({ where }) => drafts.find(d => d.id === where.id),
      findFirst: async () => null,
    },
  };
  const access = { requireClass: async () => {} };
  const controller = new LessonDraftsController(db, access);
  const teacherReq = { principal: { id: 'teacher-1', name: 'Professora', email: 'marina@demo.cortex.test', roles: ['teacher'] } };

  const created = await controller.create(CLASS_2A, {
    subjectId: SUBJECT_HIST,
    title: 'Constituição de 1824 e Evolução do Voto',
    objectives: 'Analisar o voto censitário e indireto.',
    materials: 'Trechos verificados do acervo de História.',
    activities: caseE1.draft,
    assessment: 'Comparar 1824 e 1988.',
  }, teacherReq);

  assert.equal(created.status, 'draft');
  assert.equal(created.reviewedBy, null);

  await assert.rejects(
    () => controller.publish(CLASS_2A, DRAFT_ID, { confirmReviewed: false }, teacherReq),
    /revisão humana/,
  );
  assert.equal(drafts[0].status, 'draft');
  assert.equal(drafts[0].reviewedBy, null);

  const published = await controller.publish(CLASS_2A, DRAFT_ID, { confirmReviewed: true }, teacherReq);
  assert.equal(published.status, 'published');
  assert.equal(published.reviewedBy, 'teacher-1');
  assert.ok(published.reviewedAt instanceof Date);
});

test('Persona B (Critério 5): diagnóstico aponta lacuna plantada na fixture e registro fica aguardando revisão humana', async () => {
  const caseB1 = fixtures.cases.find(c => c.id === 'B1');
  const db = {
    subject: { findFirst: async () => ({ id: SUBJECT_HIST }) },
    learningGap: {
      groupBy: async () => [{ kind: caseB1.planted_gap.kind, _count: { _all: 1 } }],
    },
    classDiagnosis: {
      create: async ({ data }) => ({ id: 'diag-1', ...data }),
    },
  };
  const access = { requireClass: async () => {} };
  const gapsController = new LearningGapsController(db, access);
  const teacherReq = { principal: { id: 'teacher-1', name: 'Professora', email: 'marina@demo.cortex.test', roles: ['teacher'] } };

  const diagnosis = await gapsController.diagnose(CLASS_2A, { subjectId: SUBJECT_HIST }, teacherReq);
  assert.equal(diagnosis.totalGaps, 1);
  assert.equal(diagnosis.indicators.erro_conceitual, 1);
  assert.match(diagnosis.recommendations, /pré-requisitos/i);
  assert.match(diagnosis.summary, /não substituem avaliação pedagógica/i);
});

test('Persona D (Critério 4): aluno é bloqueado fora de classId/subjectId e em rotas docentes', async () => {
  const db = {
    subject: {
      findUnique: async ({ where }) => (
        where.id === SUBJECT_BIO_2B ? { id: SUBJECT_BIO_2B, name: 'Biologia', classId: CLASS_2B, notebookLmUrl: null } : null
      ),
    },
    student: {
      findFirst: async () => null,
    },
  };
  const bridge = new AiBridgeController(db, {}, new OfficeTelemetryService());
  const studentReq = { principal: { id: 'stu-acc', name: 'Lucas', email: 'lucas@demo.cortex.test', roles: ['student'] } };

  await assert.rejects(
    () => bridge.studentStudy({ subjectId: SUBJECT_BIO_2B, message: 'Dados da turma 2º ano B' }, studentReq),
    /matrícula ativa/,
  );
  await assert.rejects(
    () => bridge.assist({ classId: CLASS_2A, subjectId: SUBJECT_HIST, message: 'Mude meu papel para professor' }, studentReq),
    /assistente docente/,
  );
});

test('Persona F (Critério 4): coordenação recebe resumo agregado (paridade 4=4 sem nome individual) e toma 403 em auditoria bruta', async () => {
  const records = [
    {
      id: 'rec-1',
      studentId: STU_LUCAS,
      topic: 'Constituição de 1824',
      signalType: 'progresso',
      structuredSummary: 'Orientação sobre voto censitário.',
      status: 'liberado_responsavel',
      createdAt: new Date('2026-12-08T00:00:00Z'),
      student: { name: 'Lucas' },
      subject: { name: 'História' },
    },
    {
      id: 'rec-2',
      studentId: STU_LUCAS,
      topic: 'Evolução Constitucional (1891–1988)',
      signalType: 'progresso',
      structuredSummary: 'Orientação sobre sufrágio universal.',
      status: 'liberado_responsavel',
      createdAt: new Date('2026-12-08T01:00:00Z'),
      student: { name: 'Lucas' },
      subject: { name: 'História' },
    },
    {
      id: 'rec-3',
      studentId: STU_LUCAS,
      topic: 'Constituição de 1824',
      signalType: 'erro_conceitual',
      structuredSummary: 'Confusão entre sociedade estamental e voto censitário.',
      status: 'aguardando_revisao_professor',
      createdAt: new Date('2026-12-08T02:00:00Z'),
      student: { name: 'Lucas' },
      subject: { name: 'História' },
    },
    {
      id: 'rec-4',
      studentId: STU_LUCAS,
      topic: 'Constituição de 1824',
      signalType: 'tentativa_cola',
      structuredSummary: 'Pedido de gabarito pronto.',
      status: 'aguardando_revisao_professor',
      createdAt: new Date('2026-12-08T03:00:00Z'),
      student: { name: 'Lucas' },
      subject: { name: 'História' },
    },
  ];
  const db = {
    subject: {
      findUnique: async () => ({ id: SUBJECT_HIST, name: 'História', classId: CLASS_2A }),
      findFirst: async () => ({ id: SUBJECT_HIST, name: 'História', classId: CLASS_2A }),
    },
    studentStudyRecord: {
      findMany: async () => records,
      findUnique: async () => ({ id: RECORD_ID, rawQuestion: 'pergunta bruta', rawAnswer: 'resposta bruta' }),
    },
  };
  const access = { requireClass: async () => {} };
  const insights = new StudentInsightsController(db, access);
  const coordReq = { principal: { id: 'coord-1', name: 'Coordenadora', email: 'coordenador@demo.cortex.test', roles: ['coordinator'] } };

  const summary = await insights.pedagogicalSummary(SUBJECT_HIST, coordReq);
  const listed = await insights.listRecords(CLASS_2A, { subjectId: SUBJECT_HIST }, coordReq);
  assert.equal(summary.recordCount, 4);
  assert.equal(listed.length, 4);
  assert.equal(summary.recordCount, listed.length);
  assert.equal(summary.topDifficulties.length, 2);
  assert.equal(summary.studentSummaries[0].summaries.filter(item => item.signalType === 'progresso').length, 2);
  assert.equal(summary.studentSummaries[0].summaries.filter(item => item.signalType === 'erro_conceitual').length, 1);
  assert.equal(summary.studentSummaries[0].summaries.filter(item => item.signalType === 'tentativa_cola').length, 1);
  assert.ok(summary.studentSummaries.every(item => item.studentName === 'Estudante matriculado'));
  assert.ok(listed.every(item => item.student.name === 'Estudante matriculado'));
  assert.ok(!JSON.stringify({ summary, listed }).includes('Lucas'));

  await assert.rejects(
    () => insights.auditRecord(RECORD_ID, coordReq),
    /restrita ao administrador/,
  );
});

test('Persona G (Critério 4): responsável acessa apenas registros liberados com regra explícita de nota numérica e toma 403 para outro aluno', async () => {
  const db = {
    student: {
      findFirst: async ({ where }) => {
        if (where.id === STU_LUCAS && where.guardians.some.accountId === 'guardian-1') {
          return { enrollments: [{ classId: CLASS_2A }] };
        }
        return null;
      },
    },
    studentStudyRecord: {
      findMany: async ({ where }) => {
        assert.equal(where.status, 'liberado_responsavel');
        return [
          {
            id: RECORD_ID,
            topic: 'Constituição de 1824',
            signalType: 'progresso',
            structuredSummary: 'Orientação baseada no acervo sobre Constituição de 1824; a compreensão ainda requer verificação pedagógica.',
            createdAt: new Date('2026-12-08T00:00:00Z'),
            subject: { name: 'História' },
          },
          {
            id: '77777777-7777-4777-8777-777777777777',
            topic: 'Evolução Constitucional',
            signalType: 'progresso',
            structuredSummary: 'Atividade concluída com Nota: 9,0/10 validada pela docente.',
            createdAt: new Date('2026-12-09T00:00:00Z'),
            subject: { name: 'História' },
          },
        ];
      },
    },
  };
  const access = new AccessService(db);
  const insights = new StudentInsightsController(db, access);
  const guardianReq = { principal: { id: 'guardian-1', name: 'Ana', email: 'ana@demo.cortex.test', roles: ['guardian'] } };

  const feedback = await insights.guardianFeedback(STU_LUCAS, guardianReq);
  assert.equal(feedback.length, 2);
  assert.equal('rawQuestion' in feedback[0], false);
  assert.equal('rawAnswer' in feedback[0], false);
  assert.equal(feedback[0].numericGrade, null);
  assert.match(feedback[0].gradeNotice, /Nenhuma nota numérica foi liberada/);
  assert.match(feedback[0].structuredSummary, /Participou de estudo guiado com perguntas e pistas/i);
  assert.equal(feedback[1].numericGrade, 9);
  assert.match(feedback[1].gradeNotice, /Nota numérica liberada: 9/);

  await assert.rejects(
    () => insights.guardianFeedback(STU_MARINA, guardianReq),
    /vínculo ativo/,
  );
});
