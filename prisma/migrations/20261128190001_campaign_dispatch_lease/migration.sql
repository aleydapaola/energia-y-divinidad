ALTER TABLE "email_campaign_recipients"
  ADD COLUMN "dispatchToken" TEXT,
  ADD COLUMN "dispatchSnapshot" JSONB,
  ADD COLUMN "firstAttemptAt" TIMESTAMP(3),
  ADD COLUMN "attemptCount" INTEGER NOT NULL DEFAULT 0;

-- The old worker could call Resend without setting the recipient result.
-- Keep rows with evidence of an earlier attempt out of the new retry path.
UPDATE "email_campaign_recipients" AS recipient
SET "status" = 'REVIEW_REQUIRED',
    "errorMessage" = 'Revisar el registro del envío anterior antes de volver a enviar',
    "nextAttemptAt" = NULL
WHERE recipient."status" = 'QUEUED'
  AND EXISTS (
    SELECT 1 FROM "email_logs" AS log
    WHERE log."template" = 'admin_campaign'
      AND log."entityType" = 'email_campaign'
      AND log."entityId" = recipient."campaignId"
      AND log."metadata"->>'recipientId' = recipient."id"
  );

UPDATE "email_campaigns" AS campaign
SET "status" = 'FAILED',
    "failedAt" = CURRENT_TIMESTAMP,
    "errorMessage" = 'Revisar los intentos anteriores de la campaña'
WHERE campaign."status" IN ('QUEUED', 'SENDING')
  AND EXISTS (
    SELECT 1 FROM "email_campaign_recipients" AS recipient
    WHERE recipient."campaignId" = campaign."id" AND recipient."status" = 'REVIEW_REQUIRED'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "email_campaign_recipients" AS recipient
    WHERE recipient."campaignId" = campaign."id" AND recipient."status" = 'QUEUED'
  );

ALTER TABLE "email_campaigns" ADD COLUMN "submissionKey" TEXT;
CREATE UNIQUE INDEX "email_campaigns_submissionKey_key" ON "email_campaigns" ("submissionKey");
