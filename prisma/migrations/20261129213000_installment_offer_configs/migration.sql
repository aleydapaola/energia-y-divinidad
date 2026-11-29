-- CreateTable
CREATE TABLE "installment_offer_configs" (
    "id" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "intervalDays" INTEGER NOT NULL DEFAULT 30,
    "graceDays" INTEGER NOT NULL DEFAULT 5,
    "optionsJson" JSONB NOT NULL DEFAULT '[]',
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "installment_offer_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "installment_offer_configs_itemType_itemKey_key" ON "installment_offer_configs"("itemType", "itemKey");

-- CreateIndex
CREATE INDEX "installment_offer_configs_itemType_enabled_idx" ON "installment_offer_configs"("itemType", "enabled");
