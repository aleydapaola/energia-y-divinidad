-- CreateEnum
CREATE TYPE "EmailDeliveryStatus" AS ENUM ('DELIVERED', 'BOUNCED', 'COMPLAINED', 'DELAYED');

-- AlterTable
ALTER TABLE "email_campaign_recipients"
ADD COLUMN "deliveryStatus" "EmailDeliveryStatus",
ADD COLUMN "deliveredAt" TIMESTAMP(3),
ADD COLUMN "bouncedAt" TIMESTAMP(3),
ADD COLUMN "deliveryEventAt" TIMESTAMP(3),
ADD COLUMN "deliveryDetail" TEXT;

-- CreateIndex
CREATE INDEX "email_campaign_recipients_providerMessageId_idx" ON "email_campaign_recipients"("providerMessageId");

-- CreateTable
CREATE TABLE "resend_webhook_events" (
    "id" TEXT NOT NULL,
    "svixId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "eventCreatedAt" TIMESTAMP(3) NOT NULL,
    "detail" TEXT,
    "reconciledAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resend_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "resend_webhook_events_svixId_key" ON "resend_webhook_events"("svixId");

-- CreateIndex
CREATE INDEX "resend_webhook_events_providerMessageId_reconciledAt_idx" ON "resend_webhook_events"("providerMessageId", "reconciledAt");
