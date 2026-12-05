-- CreateEnum
CREATE TYPE "PedagogicalActionPlanStatus" AS ENUM ('aberto', 'em_andamento', 'concluido');

-- CreateTable
CREATE TABLE "PedagogicalActionPlan" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "objective" VARCHAR(2000) NOT NULL,
    "actions" VARCHAR(8000) NOT NULL,
    "responsible" VARCHAR(160) NOT NULL,
    "dueDate" DATE NOT NULL,
    "status" "PedagogicalActionPlanStatus" NOT NULL DEFAULT 'aberto',
    "createdBy" UUID NOT NULL,
    "updatedBy" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PedagogicalActionPlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PedagogicalActionPlan_classId_status_dueDate_idx" ON "PedagogicalActionPlan"("classId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "PedagogicalActionPlan_subjectId_status_idx" ON "PedagogicalActionPlan"("subjectId", "status");

-- AddForeignKey
ALTER TABLE "PedagogicalActionPlan" ADD CONSTRAINT "PedagogicalActionPlan_classId_fkey" FOREIGN KEY ("classId") REFERENCES "SchoolClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PedagogicalActionPlan" ADD CONSTRAINT "PedagogicalActionPlan_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PedagogicalActionPlan" ADD CONSTRAINT "PedagogicalActionPlan_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PedagogicalActionPlan" ADD CONSTRAINT "PedagogicalActionPlan_updatedBy_fkey" FOREIGN KEY ("updatedBy") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
