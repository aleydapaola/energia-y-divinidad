CREATE TYPE "InstallmentPlanStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'PAST_DUE', 'CANCELLED');
CREATE TYPE "InstallmentStatus" AS ENUM ('PENDING', 'PAID', 'OVERDUE', 'CANCELLED');

CREATE TABLE "installment_plans" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "orderType" "OrderType" NOT NULL,
  "itemId" TEXT NOT NULL,
  "itemName" TEXT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'COP',
  "baseAmount" DECIMAL(10, 2) NOT NULL,
  "totalAmount" DECIMAL(10, 2) NOT NULL,
  "installmentAmount" DECIMAL(10, 2) NOT NULL,
  "totalInstallments" INTEGER NOT NULL,
  "paidInstallments" INTEGER NOT NULL DEFAULT 0,
  "intervalDays" INTEGER NOT NULL DEFAULT 30,
  "graceDays" INTEGER NOT NULL DEFAULT 5,
  "status" "InstallmentPlanStatus" NOT NULL DEFAULT 'ACTIVE',
  "paidThroughAt" TIMESTAMP(3),
  "entitlementId" TEXT,
  "bookingId" TEXT,
  "cancelledAt" TIMESTAMP(3),
  "cancellationReason" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "installment_plans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "installments" (
  "id" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "installmentNumber" INTEGER NOT NULL,
  "amount" DECIMAL(10, 2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'COP',
  "dueDate" TIMESTAMP(3) NOT NULL,
  "status" "InstallmentStatus" NOT NULL DEFAULT 'PENDING',
  "orderId" TEXT,
  "paidAt" TIMESTAMP(3),
  "reminderSentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "installments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "installment_plans_userId_status_idx" ON "installment_plans"("userId", "status");
CREATE INDEX "installment_plans_status_idx" ON "installment_plans"("status");
CREATE UNIQUE INDEX "installments_orderId_key" ON "installments"("orderId");
CREATE UNIQUE INDEX "installments_planId_installmentNumber_key" ON "installments"("planId", "installmentNumber");
CREATE INDEX "installments_status_dueDate_idx" ON "installments"("status", "dueDate");
CREATE INDEX "installments_planId_idx" ON "installments"("planId");

ALTER TABLE "installment_plans"
  ADD CONSTRAINT "installment_plans_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "installments"
  ADD CONSTRAINT "installments_planId_fkey"
  FOREIGN KEY ("planId") REFERENCES "installment_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "installments"
  ADD CONSTRAINT "installments_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
