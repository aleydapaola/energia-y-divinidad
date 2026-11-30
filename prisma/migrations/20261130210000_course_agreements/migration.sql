ALTER TABLE "installment_plans" ADD COLUMN "personalized" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX "one_personalized_course_agreement" ON "installment_plans" ("userId", "itemId")
  WHERE "personalized" = true AND "orderType" = 'COURSE' AND "status" <> 'CANCELLED';
CREATE TABLE "course_enrollments" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "courseId" TEXT NOT NULL,
  "suspendedAt" TIMESTAMP(3),
  "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "course_enrollments_userId_courseId_key" ON "course_enrollments"("userId", "courseId");
CREATE TABLE "course_invitations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "courseId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "acceptedAt" TIMESTAMP(3),
  "acceptedBy" TEXT,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "course_invitations_tokenHash_key" ON "course_invitations"("tokenHash");
CREATE INDEX "course_invitations_courseId_email_idx" ON "course_invitations"("courseId", "email");
