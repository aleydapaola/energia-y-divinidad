import assert from "node:assert/strict";
import { test } from "node:test";

import { Prisma } from "@prisma/client";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

class PaymentError extends Error {}
function fixture(
  status = "CREATED",
  { amount = "50.00", metadata = { paypalOrderId: "provider" }, createdAt = new Date() } = {}
) {
  const writes = [];
  const order = {
    id: "order",
    orderNumber: "reference",
    amount: new Prisma.Decimal(50),
    currency: "USD",
    paymentMethod: "PAYPAL_DIRECT",
    paymentStatus: "PENDING",
    itemName: "Course",
    metadata,
    createdAt,
  };
  const installment = {
    id: "quota",
    planId: "plan",
    orderId: "order",
    status: "PENDING",
    order,
    plan: { personalized: true, userId: "student", itemId: "course" },
  };
  const prisma = {
    installment: {
      findUnique: async () => installment,
      update: async (args) => {
        writes.push(args);
      },
    },
    order: { update: async ({ data }) => ({ ...order, ...data }) },
    auditLog: { create: async () => {} },
    $executeRaw: async () => {},
    $transaction: async (callback) => callback(prisma),
  };
  const service = load("lib/services/installment-reconciliation.ts", {
    "@/lib/prisma": { prisma },
    "@/lib/utils": { getAppUrl: () => "http://localhost:3000" },
    "./installments": {
      InstallmentError: PaymentError,
      recordPaidInstallmentOrder: async () => {
        writes.push("paid");
      },
    },
    "@/lib/paypal": {
      createPayPalOrder: async (_, key) => {
        writes.push({ key });
        return { success: true, orderId: "provider", approvalUrl: "https://example.test/approval" };
      },
      getPayPalOrder: async () =>
        status === "UNKNOWN"
          ? null
          : {
              id: "provider",
              status,
              purchaseUnits: [
                {
                  referenceId: "reference",
                  amount: { currencyCode: "USD", value: amount },
                  payments: {
                    captures:
                      status === "COMPLETED"
                        ? [{ status: "COMPLETED", amount: { currencyCode: "USD", value: amount } }]
                        : [],
                  },
                },
              ],
            },
    },
  });
  return {
    writes,
    run: () => service.reconcileInstallment("quota", { id: "admin", email: "admin@example.test" }),
  };
}
test("verified completion fulfills while an unknown or mismatched response preserves reservation", async () => {
  const paid = fixture("COMPLETED");
  await paid.run();
  assert.deepEqual(paid.writes, ["paid"]);
  for (const candidate of [fixture("UNKNOWN"), fixture("COMPLETED", { amount: "51.00" })]) {
    await assert.rejects(candidate.run());
    assert.deepEqual(candidate.writes, []);
  }
});
test("only a verified void without captures releases the installment", async () => {
  const cancelled = fixture("VOIDED");
  await cancelled.run();
  assert.equal(cancelled.writes[0].data.orderId, null);
  const pending = fixture();
  await pending.run();
  assert.deepEqual(pending.writes, []);
});
test("lost create responses reuse the persisted idempotency key within the safe retention window", async () => {
  const retry = fixture("CREATED", { metadata: {} });
  await retry.run();
  assert.deepEqual(retry.writes, [{ key: "order" }]);
  const stale = fixture("CREATED", { metadata: {}, createdAt: new Date(0) });
  await assert.rejects(stale.run(), /revisión/);
  assert.deepEqual(stale.writes, []);
});
