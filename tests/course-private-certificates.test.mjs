import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";
function fixture(visibility) {
  const { verifyCertificate } = load("lib/certificates.ts", {
    "./quizzes": {},
    "@/lib/prisma": { prisma: {
      certificate: { findUnique: async () => ({ userId: "owner", courseId: "private-course", studentName: "Student", courseName: "Private title" }) },
      user: { findFirst: async () => ({ role: "USER" }) },
    } },
    "@/sanity/lib/client": { client: { withConfig: () => ({ fetch: async () => ({ visibility }) }) } },
  });
  return (userId) => verifyCertificate("number", userId);
}
test("private certificate numbers do not disclose the formation or student publicly", async () => {
  const verify = fixture("private");
  assert.deepEqual(await verify(), { valid: false });
  assert.deepEqual(await verify("another-student"), { valid: false });
  const own = await verify("owner");
  assert.equal(own.valid, true);
  assert.equal(own.certificate.courseName, "Private title");
  assert.equal(own.certificate.userId, undefined);
});
test("existing public certificate verification remains available", async () => {
  assert.equal((await fixture("public")()).valid, true);
});
