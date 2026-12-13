-- CreateEnum
CREATE TYPE "LearningGapStatus" AS ENUM ('aberta', 'em_revisao', 'resolvida');

-- CreateEnum
CREATE TYPE "RagDocumentStatus" AS ENUM ('RECEIVED', 'EXTRACTING', 'OCR_PENDING', 'CHUNKING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "StudentReviewTrackStatus" AS ENUM ('ativa', 'concluida', 'pausada');

-- AlterTable
ALTER TABLE "LearningGap" ADD COLUMN     "resolvedAt" TIMESTAMPTZ(3),
ADD COLUMN     "status" "LearningGapStatus" NOT NULL DEFAULT 'aberta',
ADD COLUMN     "topic" VARCHAR(200);

-- AlterTable
ALTER TABLE "RagDocumentChunk" ADD COLUMN     "documentId" UUID,
ADD COLUMN     "ingestMode" VARCHAR(40),
ADD COLUMN     "pageNumber" INTEGER;

-- CreateTable
CREATE TABLE "RagDocument" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "sourceName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(120) NOT NULL,
    "contentHash" VARCHAR(64) NOT NULL,
    "status" "RagDocumentStatus" NOT NULL DEFAULT 'RECEIVED',
    "totalPages" INTEGER NOT NULL DEFAULT 1,
    "lastProcessedPage" INTEGER NOT NULL DEFAULT 0,
    "errorDetail" VARCHAR(2000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RagDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentReviewTrack" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "targetTopic" VARCHAR(200) NOT NULL,
    "stateJson" JSONB NOT NULL,
    "status" "StudentReviewTrackStatus" NOT NULL DEFAULT 'ativa',
    "iterationCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "StudentReviewTrack_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RagDocument_classId_subjectId_status_updatedAt_idx" ON "RagDocument"("classId", "subjectId", "status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RagDocument_classId_subjectId_contentHash_key" ON "RagDocument"("classId", "subjectId", "contentHash");

-- CreateIndex
CREATE INDEX "StudentReviewTrack_studentId_subjectId_status_updatedAt_idx" ON "StudentReviewTrack"("studentId", "subjectId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "StudentReviewTrack_classId_subjectId_status_idx" ON "StudentReviewTrack"("classId", "subjectId", "status");

-- CreateIndex
CREATE INDEX "LearningGap_studentId_subjectId_status_idx" ON "LearningGap"("studentId", "subjectId", "status");

-- CreateIndex
CREATE INDEX "RagDocumentChunk_documentId_chunkIndex_idx" ON "RagDocumentChunk"("documentId", "chunkIndex");

-- AddForeignKey
ALTER TABLE "RagDocument" ADD CONSTRAINT "RagDocument_classId_fkey" FOREIGN KEY ("classId") REFERENCES "SchoolClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RagDocument" ADD CONSTRAINT "RagDocument_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RagDocumentChunk" ADD CONSTRAINT "RagDocumentChunk_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "RagDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentReviewTrack" ADD CONSTRAINT "StudentReviewTrack_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentReviewTrack" ADD CONSTRAINT "StudentReviewTrack_classId_fkey" FOREIGN KEY ("classId") REFERENCES "SchoolClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentReviewTrack" ADD CONSTRAINT "StudentReviewTrack_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

