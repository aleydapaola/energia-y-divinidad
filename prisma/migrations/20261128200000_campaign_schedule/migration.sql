ALTER TYPE "EmailCampaignStatus" ADD VALUE 'SCHEDULED';

ALTER TABLE "email_campaigns"
  ADD COLUMN "scheduledAt" TIMESTAMP(3),
  ADD COLUMN "scheduleTimeZone" TEXT,
  ADD COLUMN "scheduleRevision" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "email_campaigns_status_scheduledAt_idx"
  ON "email_campaigns" ("status", "scheduledAt");
