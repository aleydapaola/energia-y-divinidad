ALTER TABLE "users"
  ADD COLUMN "deletedAt" TIMESTAMP(3),
  ADD COLUMN "deletedBy" TEXT,
  ADD COLUMN "deletionReason" TEXT;

CREATE INDEX "users_deletedAt_idx" ON "users"("deletedAt");
