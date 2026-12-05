-- CreateEnum
CREATE TYPE "StudentStudySignalType" AS ENUM ('progresso', 'duvida_recorrente', 'erro_conceitual', 'tentativa_cola');

-- CreateEnum
CREATE TYPE "StudentStudyRecordStatus" AS ENUM ('registrado', 'revisado', 'liberado_responsavel');

-- CreateTable
CREATE TABLE "StudentStudyRecord" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "topic" VARCHAR(200) NOT NULL,
    "signalType" "StudentStudySignalType" NOT NULL,
    "structuredSummary" VARCHAR(2000) NOT NULL,
    "rawQuestion" TEXT NOT NULL,
    "rawAnswer" TEXT NOT NULL,
    "status" "StudentStudyRecordStatus" NOT NULL DEFAULT 'registrado',
    "approvedBy" UUID,
    "approvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentStudyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudentStudyRecord_classId_subjectId_createdAt_idx" ON "StudentStudyRecord"("classId", "subjectId", "createdAt");

-- CreateIndex
CREATE INDEX "StudentStudyRecord_studentId_subjectId_createdAt_idx" ON "StudentStudyRecord"("studentId", "subjectId", "createdAt");

-- CreateIndex
CREATE INDEX "StudentStudyRecord_status_createdAt_idx" ON "StudentStudyRecord"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "StudentStudyRecord" ADD CONSTRAINT "StudentStudyRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentStudyRecord" ADD CONSTRAINT "StudentStudyRecord_classId_fkey" FOREIGN KEY ("classId") REFERENCES "SchoolClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentStudyRecord" ADD CONSTRAINT "StudentStudyRecord_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentStudyRecord" ADD CONSTRAINT "StudentStudyRecord_approvedBy_fkey" FOREIGN KEY ("approvedBy") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
