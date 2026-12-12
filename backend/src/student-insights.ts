import { Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { StudentStudyRecordStatus, StudentStudySignalType, type Role } from '@prisma/client';
import { IsOptional, IsUUID } from 'class-validator';
import { AccessService } from './access.service';
import { AuthRequest, SessionGuard } from './auth';
import { PrismaService } from './prisma.service';

const REVIEW_ROLES: readonly Role[] = ['admin', 'coordinator', 'director'];
const NUMERIC_GRADE_RE = /\bnota(?:\s+num[eé]rica|\s+liberada|\s+final)?\s*[:=]\s*(\d{1,2}(?:[.,]\d{1,2})?)\b/i;

function extractNumericGradeFromSummary(summary: string): number | null {
  const match = NUMERIC_GRADE_RE.exec(summary || '');
  if (!match) return null;
  const parsed = Number(match[1].replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

function toAccessibleGuardianSummary(summary: string, topic: string, signalType: StudentStudySignalType): string {
  const cleaned = (summary || '').trim();
  if (/^Orientação baseada no acervo sobre /i.test(cleaned)) {
    return `Participou de estudo guiado com perguntas e pistas sobre ${topic}, avançando na compreensão do conteúdo trabalhado em aula.`;
  }
  if (/^Recebeu orientação sobre /i.test(cleaned)) {
    return cleaned.replace(/;\s*a compreensão será verificada em aula\.?$/i, ', com acompanhamento da professora nas próximas aulas.');
  }
  if (/^Sinal de possível confusão conceitual/i.test(cleaned)) {
    return `Apresentou uma dúvida de base em ${topic} durante o estudo guiado; a professora retomará exemplos práticos em aula.`;
  }
  if (/^Pedido de resposta pronta/i.test(cleaned)) {
    return `Buscou concluir rapidamente uma atividade sobre ${topic}; a orientação incentivou a resolver passo a passo com autonomia.`;
  }
  if (!cleaned) {
    return signalType === StudentStudySignalType.progresso
      ? `Participou de atividade guiada em ${topic}.`
      : `Ponto de atenção registrado em ${topic} para acompanhamento em sala.`;
  }
  return cleaned
    .replace(/\bacervo(?:\s+RAG)?\b/gi, 'material da turma')
    .replace(/\bverificação pedagógica\b/gi, 'acompanhamento em aula');
}

export class StudentStudyRecordFilterDto {
  @IsOptional() @IsUUID('4') subjectId?: string;
}

@Controller() @UseGuards(SessionGuard)
export class StudentInsightsController {
  constructor(private readonly db: PrismaService, private readonly access: AccessService) {}

  private requireReviewer(req: AuthRequest) {
    if (!req.principal.roles.some(role => REVIEW_ROLES.includes(role))) {
      throw new ForbiddenException('Este perfil não pode revisar o histórico pedagógico.');
    }
  }

  private requireAdmin(req: AuthRequest) {
    if (!req.principal.roles.includes('admin')) {
      throw new ForbiddenException('A auditoria de transcrições é restrita ao administrador.');
    }
  }

  private requireSummaryReader(req: AuthRequest) {
    if (!req.principal.roles.some(role => role === 'teacher' || REVIEW_ROLES.includes(role))) {
      throw new ForbiddenException('Este perfil não pode consultar o resumo pedagógico.');
    }
  }

  @Get('classes/:classId/student-study-records')
  async listRecords(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Query() filter: StudentStudyRecordFilterDto,
    @Req() req: AuthRequest,
  ) {
    this.requireReviewer(req);
    await this.access.requireClass(classId, req.principal);
    if (filter.subjectId && !await this.db.subject.findFirst({
      where: { id: filter.subjectId, classId },
      select: { id: true },
    })) {
      throw new NotFoundException('Disciplina não encontrada nesta turma.');
    }
    const isAdmin = req.principal.roles.includes('admin');
    const items = await this.db.studentStudyRecord.findMany({
      where: { classId, ...(filter.subjectId ? { subjectId: filter.subjectId } : {}) },
      select: {
        id: true,
        studentId: true,
        topic: true,
        signalType: true,
        structuredSummary: true,
        status: true,
        approvedBy: true,
        approvedAt: true,
        createdAt: true,
        student: { select: { name: true } },
        subject: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    if (isAdmin) return items;
    return items.map(item => ({
      ...item,
      studentId: 'agregado',
      student: { name: 'Estudante matriculado' },
    }));
  }

  @Get('student-study-records/:id/audit')
  async auditRecord(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthRequest) {
    this.requireAdmin(req);
    const record = await this.db.studentStudyRecord.findUnique({
      where: { id },
      select: {
        id: true,
        topic: true,
        signalType: true,
        structuredSummary: true,
        rawQuestion: true,
        rawAnswer: true,
        createdAt: true,
      },
    });
    if (!record) throw new NotFoundException('Registro pedagógico não encontrado.');
    return record;
  }

  @Post('student-study-records/:id/approve')
  async approveForGuardians(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthRequest,
  ) {
    this.requireReviewer(req);
    const record = await this.db.studentStudyRecord.findUnique({
      where: { id },
      select: { id: true, classId: true, status: true, approvedBy: true, approvedAt: true },
    });
    if (!record) throw new NotFoundException('Registro pedagógico não encontrado.');
    await this.access.requireClass(record.classId, req.principal);
    if (record.status === StudentStudyRecordStatus.liberado_responsavel) return record;
    return this.db.studentStudyRecord.update({
      where: { id },
      data: {
        status: StudentStudyRecordStatus.liberado_responsavel,
        approvedBy: req.principal.id,
        approvedAt: new Date(),
      },
      select: { id: true, status: true, approvedBy: true, approvedAt: true },
    });
  }

  @Get('subjects/:subjectId/pedagogical-summary')
  async pedagogicalSummary(
    @Param('subjectId', ParseUUIDPipe) subjectId: string,
    @Req() req: AuthRequest,
  ) {
    this.requireSummaryReader(req);
    const subject = await this.db.subject.findUnique({
      where: { id: subjectId },
      select: { id: true, name: true, classId: true },
    });
    if (!subject) throw new NotFoundException('Disciplina não encontrada.');
    await this.access.requireClass(subject.classId, req.principal);

    const records = await this.db.studentStudyRecord.findMany({
      where: { classId: subject.classId, subjectId },
      select: {
        studentId: true,
        topic: true,
        signalType: true,
        structuredSummary: true,
        createdAt: true,
        student: { select: { name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 500,
    });
    const topicCounts = new Map<string, number>();
    const difficultyCounts = new Map<string, { topic: string; signalType: StudentStudySignalType; count: number }>();
    const students = new Map<string, {
      studentId: string;
      studentName: string;
      summaries: { topic: string; signalType: StudentStudySignalType; summary: string; createdAt: Date }[];
    }>();

    for (const record of records) {
      topicCounts.set(record.topic, (topicCounts.get(record.topic) || 0) + 1);
      if (record.signalType === StudentStudySignalType.duvida_recorrente
        || record.signalType === StudentStudySignalType.erro_conceitual
        || record.signalType === StudentStudySignalType.tentativa_cola) {
        const key = `${record.topic}\u0000${record.signalType}`;
        const current = difficultyCounts.get(key);
        difficultyCounts.set(key, {
          topic: record.topic,
          signalType: record.signalType,
          count: (current?.count || 0) + 1,
        });
      }
      const student = students.get(record.studentId) || {
        studentId: record.studentId,
        studentName: record.student.name,
        summaries: [],
      };
      student.summaries.push({
        topic: record.topic,
        signalType: record.signalType,
        summary: record.structuredSummary,
        createdAt: record.createdAt,
      });
      students.set(record.studentId, student);
    }

    const mainTopics = [...topicCounts.entries()]
      .map(([topic, count]) => ({ topic, count }))
      .sort((left, right) => right.count - left.count || left.topic.localeCompare(right.topic))
      .slice(0, 5);
    const topDifficulties = [...difficultyCounts.values()]
      .sort((left, right) => right.count - left.count || left.topic.localeCompare(right.topic))
      .slice(0, 5);
    const mostFrequentDifficulty = topDifficulties[0];
    const nextLessonFocus = mostFrequentDifficulty
      ? `Retomar ${mostFrequentDifficulty.topic} com exemplos guiados e uma checagem formativa.`
      : mainTopics[0]
        ? `Verificar a compreensão de ${mainTopics[0].topic} com uma atividade curta.`
        : 'Aguardar novos registros pedagógicos antes de sugerir um foco para a próxima aula.';

    const canSeeIndividualNames = req.principal.roles.includes('admin') || req.principal.roles.includes('teacher');
    return {
      subjectId: subject.id,
      subjectName: subject.name,
      recordCount: records.length,
      mainTopics,
      topDifficulties,
      studentSummaries: [...students.values()].map((student, idx) => ({
        studentId: canSeeIndividualNames ? student.studentId : `agregado-${idx + 1}`,
        studentName: canSeeIndividualNames ? student.studentName : 'Estudante matriculado',
        summaries: student.summaries.slice(0, 5),
      })),
      nextLessonFocus,
    };
  }

  @Get('guardian/students/:studentId/feedback')
  async guardianFeedback(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Req() req: AuthRequest,
  ) {
    if (!req.principal.roles.includes('guardian')) {
      throw new ForbiddenException('Este perfil não pode consultar o acompanhamento de responsáveis.');
    }
    const activeClassIds = await this.access.guardianStudentClasses(studentId, req.principal);
    if (!activeClassIds.length) {
      throw new ForbiddenException('Este estudante não possui vínculo ativo com este responsável.');
    }

    const records = await this.db.studentStudyRecord.findMany({
      where: {
        studentId,
        classId: { in: activeClassIds },
        status: StudentStudyRecordStatus.liberado_responsavel,
      },
      select: {
        id: true,
        topic: true,
        signalType: true,
        structuredSummary: true,
        createdAt: true,
        subject: { select: { name: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const guidance: Record<StudentStudySignalType, string> = {
      progresso: 'Reconheça o avanço e convide o estudante a explicar o raciocínio com as próprias palavras.',
      duvida_recorrente: 'Retome o tema com exemplos curtos e incentive o estudante a compartilhar dúvidas com a professora.',
      erro_conceitual: 'Revise o pré-requisito com exemplos e combine uma checagem de compreensão com a professora.',
      tentativa_cola: 'Apoie a resolução passo a passo e valorize o processo de aprendizagem.',
    };
    return records.map(record => {
      const numericGrade = extractNumericGradeFromSummary(record.structuredSummary);
      const gradeNotice = numericGrade !== null
        ? `Nota numérica liberada: ${numericGrade.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`
        : 'Nenhuma nota numérica foi liberada para esta atividade.';
      return {
        id: record.id,
        subjectName: record.subject.name,
        createdAt: record.createdAt,
        topic: record.topic,
        progressStatus: record.signalType === StudentStudySignalType.progresso ? 'evolucao' : 'ponto_de_atencao',
        structuredSummary: toAccessibleGuardianSummary(record.structuredSummary, record.topic, record.signalType),
        guidance: guidance[record.signalType],
        numericGrade,
        gradeNotice,
      };
    });
  }
}
