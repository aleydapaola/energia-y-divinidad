import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

class InvitationError extends Error {}
function fixture(overrides = {}, userOverrides = {}) {
  const invitation = {
    id: "invitation",
    courseId: "course",
    email: "student@example.test",
    expiresAt: new Date(Date.now() + 60000),
    acceptedAt: null,
    acceptedBy: null,
    revokedAt: null,
    ...overrides,
  };
  const user = {
    email: "student@example.test",
    emailVerified: new Date(),
    deletedAt: null,
    ...userOverrides,
  };
  const prisma = {
    courseInvitation: { findUnique: async () => invitation },
    user: { findUnique: async () => user },
  };
  return load("lib/services/course-invitations.ts", {
    "@/lib/prisma": { prisma },
    "@/sanity/lib/client": {},
    "./installment-error": { InstallmentError: InvitationError },
  });
}
const token = "a".repeat(43);
test("a valid invitation belongs to the verified matching identity", async () => {
  assert.equal((await fixture().inspectCourseInvitation(token, "student")).courseId, "course");
});
test("revoked, expired, stolen, unverified and deactivated invitations are rejected", async () => {
  for (const [invite, user] of [
    [{ revokedAt: new Date() }, {}],
    [{ expiresAt: new Date(0) }, {}],
    [{ acceptedAt: new Date(), acceptedBy: "another" }, {}],
    [{}, { email: "another@example.test" }],
    [{}, { emailVerified: null }],
    [{}, { deletedAt: new Date() }],
  ]) {
    await assert.rejects(fixture(invite, user).inspectCourseInvitation(token, "student"), /correo/);
  }
  await assert.rejects(fixture().inspectCourseInvitation("bad", "student"), /disponible/);
});
test("accepted invitations remain available to their owner after original expiry", async () => {
  assert.equal(
    (
      await fixture({
        acceptedAt: new Date(),
        acceptedBy: "student",
        expiresAt: new Date(0),
      }).inspectCourseInvitation(token, "student")
    ).acceptedBy,
    "student"
  );
});
test("invitation storage uses a stable hash distinct from the bearer token", () => {
  const hash = fixture().invitationHash(token);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.notEqual(hash, token);
});
test("manual suspension takes precedence before any entitlement or membership lookup", async () => {
  const course = load("lib/course-access.ts", {
    "@/lib/prisma": {
      prisma: { courseEnrollment: { findUnique: async () => ({ suspendedAt: new Date() }) } },
    },
    "@/sanity/lib/client": {},
    "@/sanity/lib/queries": {},
  });
  assert.deepEqual(await course.canAccessCourse("student", "course"), {
    hasAccess: false,
    reason: "no_access",
  });
});
test("canViewPrivateCourse blocks suspended enrollments and ignores revoked/expired entitlements", async () => {
  const make = ({ enrollment, entitlement, invitation }) =>
    load("lib/services/course-invitations.ts", {
      "@/lib/prisma": {
        prisma: {
          user: {
            findUnique: async () => ({
              deletedAt: null,
              emailVerified: new Date(),
              role: "USER",
            }),
          },
          courseEnrollment: { findUnique: async () => enrollment },
          entitlement: {
            findFirst: async ({ where }) => {
              if (!entitlement) {
                return null;
              }
              if (where.revoked === false && entitlement.revoked) {
                return null;
              }
              if (entitlement.expiresAt && entitlement.expiresAt <= new Date()) {
                return null;
              }
              return entitlement;
            },
          },
          courseInvitation: { findFirst: async () => invitation },
        },
      },
      "@/sanity/lib/client": {},
      "./installment-error": { InstallmentError: InvitationError },
    });

  // Suspended enrollment blocks even if invitation and active entitlement exist
  assert.equal(
    await make({
      enrollment: { suspendedAt: new Date() },
      entitlement: { revoked: false, expiresAt: null },
      invitation: { acceptedAt: new Date(), revokedAt: null },
    }).canViewPrivateCourse("student", "academy.private-1"),
    false
  );

  // Revoked entitlement without enrollment/invitation is blocked
  assert.equal(
    await make({
      enrollment: null,
      entitlement: { revoked: true, expiresAt: null },
      invitation: null,
    }).canViewPrivateCourse("student", "academy.private-1"),
    false
  );

  // Active non-suspended enrollment is allowed
  assert.equal(
    await make({
      enrollment: { suspendedAt: null },
      entitlement: null,
      invitation: null,
    }).canViewPrivateCourse("student", "academy.private-1"),
    true
  );
});
