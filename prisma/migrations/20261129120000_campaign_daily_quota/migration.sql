ALTER TABLE "email_campaign_recipients" ADD COLUMN "quotaReservedAt" TIMESTAMP(3);
CREATE INDEX "email_campaign_recipients_quotaReservedAt_idx" ON "email_campaign_recipients"("quotaReservedAt");

CREATE TABLE "campaign_resend_usage" (
    "utcDay" TEXT NOT NULL,
    "dailyUsed" INTEGER NOT NULL,
    "monthlyRemaining" INTEGER NOT NULL,
    "monthlyResetsAt" TIMESTAMP(3) NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "campaign_resend_usage_pkey" PRIMARY KEY ("utcDay")
);
