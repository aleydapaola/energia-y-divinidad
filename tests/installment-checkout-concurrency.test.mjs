import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

function checkoutFixture({ reservationCount = 1, order = null } = {}) {
  const calls = [];
  const installment = {
    id: "quota",
    planId: "plan",
    orderId: order?.id ?? null,
    installmentNumber: 2,
    status: "PENDING",
    amount: 50,
    currency: "USD",
    dueDate: new Date("2026-12-10T00:00:00Z"),
    order,
    plan: {
      id: "plan",
      userId: "student",
      status: "ACTIVE",
      totalInstallments: 4,
      itemName: "Course",
      itemId: "course",
      orderType: "COURSE",
      user: { email: "student@example.test", name: "Student", deletedAt: null },
    },
  };
  const tx = {
    order: { create: async () => ({ id: "new-order" }) },
    installment: {
      updateMany: async (args) => {
        calls.push(args);
        return { count: reservationCount };
      },
    },
  };
  const prisma = {
    installment: { findUnique: async () => installment },
    order: { update: async () => ({}) },
    $transaction: async (callback) => callback(tx),
  };
  const service = load("lib/services/installments.ts", {
    "@/lib/prisma": { prisma },
    "@/lib/breb": {},
    "@/lib/checkout/installments": {},
    "@/lib/order-access": { allowOrderInBrowser: async () => {} },
    "@/lib/utils": { getAppUrl: () => "http://localhost:3000" },
    "@/lib/paypal": {
      isPayPalConfigured: () => true,
      createPayPalOrder: async () => {
        calls.push("gateway");
        return { success: true, orderId: "provider", approvalUrl: "https://example.test/approve" };
      },
    },
  });
  return {
    calls,
    run: () =>
      service.initiateInstallmentCheckout({
        installmentId: "quota",
        userId: "student",
        method: "paypal",
      }),
  };
}

test("a losing reservation cannot reach the payment provider", async () => {
  const fixture = checkoutFixture({ reservationCount: 0 });
  await assert.rejects(fixture.run(), { code: "INSTALLMENT_CONFLICT" });
  assert.equal(fixture.calls.includes("gateway"), false);
  assert.equal(fixture.calls[0].where.orderId, null);
  assert.deepEqual(fixture.calls[0].where.status.in, ["PENDING", "OVERDUE"]);
});

test("a successful reservation reaches the provider once", async () => {
  const fixture = checkoutFixture();
  assert.equal((await fixture.run()).approvalUrl, "https://example.test/approve");
  assert.equal(fixture.calls.filter((call) => call === "gateway").length, 1);
});

test("pending initialization, processing and completed orders prevent another checkout", async () => {
  for (const paymentStatus of ["PENDING", "PROCESSING", "COMPLETED"]) {
    const fixture = checkoutFixture({
      order: { id: "existing", paymentStatus, paymentMethod: "PAYPAL_DIRECT", metadata: {} },
    });
    await assert.rejects(fixture.run(), { code: "PAYMENT_IN_PROGRESS" });
    assert.deepEqual(fixture.calls, []);
  }
});
