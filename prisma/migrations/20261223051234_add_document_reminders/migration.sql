-- CreateEnum
CREATE TYPE "ReminderRepeat" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY');

-- AlterTable
ALTER TABLE "states" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "document_reminders" (
    "id" TEXT NOT NULL,
    "documentVersionId" TEXT NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    "sendEmail" BOOLEAN NOT NULL DEFAULT false,
    "sendSms" BOOLEAN NOT NULL DEFAULT false,
    "sendWhatsapp" BOOLEAN NOT NULL DEFAULT false,
    "remindAt" TIMESTAMP(3)[] DEFAULT ARRAY[]::TIMESTAMP(3)[],
    "repeatEvery" "ReminderRepeat",
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "daysBefore" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "createby" TEXT,
    "updateby" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "lastSyncAt" TIMESTAMP(3),

    CONSTRAINT "document_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_reminder_logs" (
    "id" TEXT NOT NULL,
    "reminderId" TEXT NOT NULL,
    "channel" VARCHAR(20) NOT NULL,
    "recipient" VARCHAR(255) NOT NULL,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_reminder_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_reminders_documentVersionId_key" ON "document_reminders"("documentVersionId");

-- CreateIndex
CREATE INDEX "document_reminders_deletedAt_idx" ON "document_reminders"("deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "document_reminder_logs_reminderId_scheduledFor_channel_reci_key" ON "document_reminder_logs"("reminderId", "scheduledFor", "channel", "recipient");

-- AddForeignKey
ALTER TABLE "document_reminders" ADD CONSTRAINT "document_reminders_documentVersionId_fkey" FOREIGN KEY ("documentVersionId") REFERENCES "document_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_reminder_logs" ADD CONSTRAINT "document_reminder_logs_reminderId_fkey" FOREIGN KEY ("reminderId") REFERENCES "document_reminders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
