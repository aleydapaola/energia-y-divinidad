import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";
function fixture(agreement) {
  const events = [];
  const tx = {
    $executeRaw: async (_query, pair) => {
      events.push(pair);
    },
    user: { findUnique: async () => ({ id: "student" }) },
    installmentPlan: { findFirst: async () => agreement },
    order: {
      create: async () => {
        events.push("order");
        return { id: "order" };
      },
    },
  };
  const { createCourseCatalogOrder } = load("lib/checkout/course-orders.ts", {
    "@/lib/prisma": { prisma: { $transaction: (fn) => fn(tx) } },
  });
  return {
    events,
    create: (extra = {}) =>
      createCourseCatalogOrder({ userId: "student", itemId: "b,a", ...extra }),
  };
}
test("ordinary course checkout rejects personalized agreements before creating an order", async () => {
  const f = fixture({ id: "agreement" });
  await assert.rejects(f.create(), /acuerdo personalizado/);
  assert.deepEqual(f.events, ["student:a", "student:b"]);
});
test("guest course checkout cannot bypass an agreement attached to the same email", async () => {
  const f = fixture({ id: "agreement" });
  await assert.rejects(
    f.create({ userId: null, guestEmail: "student@example.test" }),
    /acuerdo personalizado/
  );
  assert.ok(!f.events.includes("order"));
});
test("ordinary checkout without an agreement continues after ordered course locks", async () => {
  const f = fixture(null);
  assert.equal((await f.create()).id, "order");
  assert.deepEqual(f.events, ["student:a", "student:b", "order"]);
});
