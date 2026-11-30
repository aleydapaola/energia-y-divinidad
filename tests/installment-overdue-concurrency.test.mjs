import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

function fixture(current) {
  const events = [];
  const candidate = { id: "plan", userId: "student", itemId: "course", personalized: true };
  const tx = {
    $executeRaw: async () => {
      events.push("lock");
    },
    installmentPlan: {
      findUnique: async () => {
        events.push("read");
        return current;
      },
      updateMany: async () => {
        events.push("past-due");
        return { count: 1 };
      },
    },
    entitlement: {
      update: async () => {
        throw new Error("Personalized access must not expire");
      },
    },
  };
  const prisma = {
    installment: { updateMany: async () => ({ count: 0 }) },
    installmentPlan: { findMany: async () => [candidate] },
    $transaction: async (callback) => callback(tx),
  };
  const { syncOverdueInstallments } = load("lib/services/installments.ts", {
    "@/lib/prisma": { prisma },
    "@/lib/breb": {},
    "@/lib/checkout/installments": load("lib/checkout/installments.ts"),
    "@/lib/order-access": {},
    "@/lib/paypal": {},
    "@/lib/utils": {},
  });
  return { events, run: () => syncOverdueInstallments(new Date("2026-12-10")) };
}
const overdue = {
  id: "plan",
  personalized: true,
  status: "ACTIVE",
  graceDays: 0,
  entitlementId: "access",
  paidThroughAt: new Date("2026-12-01"),
  installments: [{ dueDate: new Date("2026-12-01") }],
};

test("overdue scan cannot overwrite a concurrently completed or renegotiated agreement", async () => {
  for (const current of [
    { ...overdue, status: "COMPLETED" },
    { ...overdue, installments: [] },
  ]) {
    const f = fixture(current);
    assert.equal((await f.run()).markedPastDue, 0);
    assert.deepEqual(f.events, ["lock", "read"]);
  }
});
test("an overdue agreement is marked under lock without changing access", async () => {
  const f = fixture(overdue);
  assert.equal((await f.run()).markedPastDue, 1);
  assert.deepEqual(f.events, ["lock", "read", "past-due"]);
});
