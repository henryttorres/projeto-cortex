import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PedagogicalActionPlanStatus, type Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { AccessService } from './access.service';
import { AuthRequest, SessionGuard } from './auth';
import { PrismaService } from './prisma.service';

const ACTION_PLAN_ROLES: readonly Role[] = ['admin', 'director', 'coordinator', 'teacher'];
const ACTION_PLAN_STATUSES = Object.values(PedagogicalActionPlanStatus);

function trimmedText(value: unknown) {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreatePedagogicalActionPlanDto {
  @IsUUID('4') subjectId!: string;
  @Transform(({ value }) => trimmedText(value))
  @IsString() @MinLength(3) @MaxLength(160) title!: string;
  @Transform(({ value }) => trimmedText(value))
  @IsString() @MinLength(3) @MaxLength(2000) objective!: string;
  @Transform(({ value }) => trimmedText(value))
  @IsString() @MinLength(3) @MaxLength(8000) actions!: string;
  @Transform(({ value }) => trimmedText(value))
  @IsString() @MinLength(2) @MaxLength(160) responsible!: string;
  @IsDateString() dueDate!: string;
}

export class UpdatePedagogicalActionPlanDto {
  @IsOptional() @IsIn(ACTION_PLAN_STATUSES) status?: PedagogicalActionPlanStatus;
  @IsOptional() @Transform(({ value }) => trimmedText(value))
  @IsString() @MinLength(3) @MaxLength(160) title?: string;
  @IsOptional() @Transform(({ value }) => trimmedText(value))
  @IsString() @MinLength(3) @MaxLength(2000) objective?: string;
  @IsOptional() @Transform(({ value }) => trimmedText(value))
  @IsString() @MinLength(3) @MaxLength(8000) actions?: string;
  @IsOptional() @Transform(({ value }) => trimmedText(value))
  @IsString() @MinLength(2) @MaxLength(160) responsible?: string;
  @IsOptional() @IsDateString() dueDate?: string;
}

@Controller('classes')
@UseGuards(SessionGuard)
export class PedagogicalActionPlansController {
  constructor(private readonly db: PrismaService, private readonly access: AccessService) {}

  private requirePlanRole(req: AuthRequest) {
    if (!req.principal.roles.some(role => ACTION_PLAN_ROLES.includes(role))) {
      throw new ForbiddenException('Este perfil não pode acessar planos de ação pedagógicos.');
    }
  }

  private async authorizeClass(classId: string, req: AuthRequest) {
    this.requirePlanRole(req);
    await this.access.requireClass(classId, req.principal);
  }

  @Get(':classId/pedagogical-action-plans')
  async list(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Req() req: AuthRequest,
  ) {
    await this.authorizeClass(classId, req);
    return this.db.pedagogicalActionPlan.findMany({
      where: { classId },
      include: { subject: { select: { id: true, name: true } } },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
    });
  }

  @Post(':classId/pedagogical-action-plans')
  async create(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Body() dto: CreatePedagogicalActionPlanDto,
    @Req() req: AuthRequest,
  ) {
    await this.authorizeClass(classId, req);
    const subject = await this.db.subject.findFirst({
      where: { id: dto.subjectId, classId },
      select: { id: true },
    });
    if (!subject) throw new NotFoundException('Disciplina não encontrada nesta turma.');
    return this.db.pedagogicalActionPlan.create({
      data: {
        classId,
        subjectId: subject.id,
        title: dto.title,
        objective: dto.objective,
        actions: dto.actions,
        responsible: dto.responsible,
        dueDate: new Date(dto.dueDate),
        createdBy: req.principal.id,
      },
      include: { subject: { select: { id: true, name: true } } },
    });
  }

  @Patch(':classId/pedagogical-action-plans/:id')
  async update(
    @Param('classId', ParseUUIDPipe) classId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePedagogicalActionPlanDto,
    @Req() req: AuthRequest,
  ) {
    await this.authorizeClass(classId, req);
    const plan = await this.db.pedagogicalActionPlan.findFirst({
      where: { id, classId },
      select: { id: true },
    });
    if (!plan) throw new NotFoundException('Plano de ação não encontrado nesta turma.');

    return this.db.pedagogicalActionPlan.update({
      where: { id: plan.id },
      data: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(dto.title ? { title: dto.title } : {}),
        ...(dto.objective ? { objective: dto.objective } : {}),
        ...(dto.actions ? { actions: dto.actions } : {}),
        ...(dto.responsible ? { responsible: dto.responsible } : {}),
        ...(dto.dueDate ? { dueDate: new Date(dto.dueDate) } : {}),
        updatedBy: req.principal.id,
      },
      include: { subject: { select: { id: true, name: true } } },
    });
  }
}
