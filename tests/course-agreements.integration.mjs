import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { PrismaClient } from "@prisma/client";

import { assertLocalDatabaseSafety } from "../scripts/local-database-safety.mjs";
import { assertLocalServiceSafety } from "../scripts/local-service-safety.mjs";
import { loadMembership as load } from "./helpers/membership-loader.mjs";

assertLocalDatabaseSafety(process.env);
assertLocalServiceSafety(process.env);
const prisma = new PrismaClient();
const rollback = new Error("ROLLBACK_TEST_FIXTURES");
try {
  await prisma.$transaction(
    async (tx) => {
      const id = randomUUID();
      const user = await tx.user.create({
        data: { email: `${id}@example.test`, emailVerified: new Date() },
      });
      const second = await tx.user.create({
        data: { email: `${id}-second@example.test`, emailVerified: new Date() },
      });
      const db = { ...tx, $transaction: (callback) => callback(tx) };
      const dependencies = {
        "@/lib/prisma": { prisma: db },
        "@/lib/breb": {},
        "@/lib/checkout/installments": load("lib/checkout/installments.ts"),
        "@/lib/order-access": {},
        "@/lib/paypal": {},
        "@/lib/utils": {},
      };
      const payments = load("lib/services/installments.ts", dependencies);
      const agreements = load("lib/services/course-agreements.ts", {
        "@/lib/prisma": { prisma: db },
        "@/sanity/lib/client": {
          client: { fetch: async () => ({ title: "Isolated test course" }) },
        },
        "./installment-error": payments,
      });
      const input = {
        userId: user.id,
        courseId: `fixture-${id}`,
        currency: "USD",
        total: "200",
        installments: ["80", "40", "40", "40"].map((amount) => ({ amount, dueDate: "2026-12-10" })),
      };
      const actor = { id: user.id, email: user.email };
      const guestCourseId = `guest-fixture-${id}`;
      await tx.order.create({ data: {
        orderNumber: `${id}-guest`, orderType: "COURSE", itemId: guestCourseId,
        itemName: "Isolated pending guest purchase", guestEmail: user.email,
        amount: 200, currency: "USD", paymentMethod: "PAYPAL_DIRECT", paymentStatus: "PENDING",
      } });
      await assert.rejects(agreements.saveCourseAgreement({ ...input, courseId: guestCourseId }, actor), /compra o plan anterior/);
      const first = await agreements.saveCourseAgreement(input, actor);
      const other = await agreements.saveCourseAgreement(
        {
          ...input,
          userId: second.id,
          installments: ["100", "100"].map((amount) => ({ amount, dueDate: "2026-12-12" })),
        },
        actor
      );
      assert.equal(first.totalInstallments, 4);
      assert.equal(other.totalInstallments, 2);
      const installment = await tx.installment.findFirstOrThrow({
        where: { planId: first.id },
        orderBy: { installmentNumber: "asc" },
      });
      const order = await tx.order.create({
        data: {
          userId: user.id,
          orderNumber: id,
          orderType: "COURSE",
          itemId: input.courseId,
          itemName: "Isolated test course",
          currency: "USD",
          amount: 80,
          paymentStatus: "COMPLETED",
          paymentMethod: "PAYPAL_DIRECT",
          metadata: {
            installmentPayment: {
              planId: first.id,
              installmentId: installment.id,
              installmentNumber: 1,
              totalInstallments: 4,
            },
          },
        },
      });
      await tx.installment.update({ where: { id: installment.id }, data: { orderId: order.id } });
      await payments.recordPaidInstallmentOrder(order, tx);
      await payments.recordPaidInstallmentOrder(order, tx);
      const paidBefore = await tx.installment.findUniqueOrThrow({ where: { id: installment.id } });
      assert.equal(
        (await tx.installmentPlan.findUniqueOrThrow({ where: { id: first.id } })).paidInstallments,
        1
      );
      const updated = await agreements.saveCourseAgreement(
        {
          ...input,
          planId: first.id,
          revision: first.revision,
          installments: [{ amount: "120", dueDate: "2027-01-01" }],
        },
        actor
      );
      const paidAfter = await tx.installment.findUniqueOrThrow({ where: { id: installment.id } });
      assert.deepEqual(paidAfter, paidBefore);
      assert.equal(updated.totalInstallments, 2);
      assert.equal(updated.totalAmount.toString(), "200");
      await assert.rejects(
        agreements.saveCourseAgreement(
          { ...input, planId: first.id, revision: first.revision },
          actor
        ),
        /ha cambiado/
      );
      assert.equal(await tx.auditLog.count({ where: { entityId: first.id } }), 2);
      assert.equal(
        await tx.courseProgress.count({ where: { userId: user.id, courseId: input.courseId } }),
        1
      );
      const manualInstallment = await tx.installment.findFirstOrThrow({
        where: { planId: other.id },
        orderBy: { installmentNumber: "asc" },
      });
      const manualMetadata = {
        installmentPayment: {
          planId: other.id,
          installmentId: manualInstallment.id,
          installmentNumber: 1,
          totalInstallments: 2,
        },
      };
      const manualOrder = await tx.order.create({
        data: {
          userId: second.id,
          orderNumber: `${id}-manual`,
          orderType: "COURSE",
          itemId: input.courseId,
          itemName: "Isolated manual confirmation",
          currency: "USD",
          amount: 100,
          paymentStatus: "PROCESSING",
          paymentMethod: "BREB_MANUAL",
          metadata: manualMetadata,
        },
      });
      await tx.installment.update({
        where: { id: manualInstallment.id },
        data: { orderId: manualOrder.id },
      });
      await assert.rejects(payments.recordPaidInstallmentOrder(manualOrder, tx), /conciliación/);
      await tx.order.update({
        where: { id: manualOrder.id },
        data: {
          metadata: {
            ...manualMetadata,
            manuallyConfirmedBy: actor.id,
            transactionReference: `fixture-${id}`,
            amountMatches: true,
            receivedAmount: 100,
          },
        },
      });
      await payments.recordPaidInstallmentOrder(manualOrder, tx);
      assert.equal(
        (await tx.installment.findUniqueOrThrow({ where: { id: manualInstallment.id } })).status,
        "PAID"
      );
      const freeCourseId = `private-free-${id}`;
      const source = { fetch: async () => ({ _id: freeCourseId, title: "Isolated private course", isFree: true }), withConfig() { return this; } };
      const invitations = load("lib/services/course-invitations.ts", {
        "@/lib/prisma": { prisma: db }, "@/sanity/lib/client": { client: source },
      });
      const invitation = await invitations.createCourseInvitation(freeCourseId, user.email, actor);
      await assert.rejects(invitations.acceptCourseInvitation(invitation.token, second.id), /correo/);
      const suspendedAt = new Date("2026-11-01T00:00:00Z");
      await tx.courseEnrollment.create({ data: { userId: user.id, courseId: freeCourseId, suspendedAt } });
      await invitations.acceptCourseInvitation(invitation.token, user.id);
      await invitations.acceptCourseInvitation(invitation.token, user.id);
      const enrollment = await tx.courseEnrollment.findUniqueOrThrow({ where: { userId_courseId: { userId: user.id, courseId: freeCourseId } } });
      assert.deepEqual(enrollment.suspendedAt, suspendedAt);
      assert.equal(await tx.entitlement.count({ where: { userId: user.id, resourceId: freeCourseId } }), 1);
      assert.equal(await tx.courseProgress.count({ where: { userId: user.id, courseId: freeCourseId } }), 1);
      const revoked = await invitations.createCourseInvitation(freeCourseId, user.email, actor);
      await tx.courseInvitation.update({ where: { id: revoked.id }, data: { revokedAt: new Date() } });
      await assert.rejects(invitations.acceptCourseInvitation(revoked.token, user.id), /correo/);
      const expired = await invitations.createCourseInvitation(freeCourseId, user.email, actor);
      await tx.courseInvitation.update({ where: { id: expired.id }, data: { expiresAt: new Date(0) } });
      await assert.rejects(invitations.acceptCourseInvitation(expired.token, user.id), /correo/);
      console.log("Preview invitation integration passed: verified owner, repeat acceptance, preserved suspension/progress, revoked and expired rejection.");
      console.log(
        "Preview integration passed: distinct plans, paid installment immutability, renegotiation, stale revision, idempotent fulfillment, audit and progress."
      );
      throw rollback;
    },
    { timeout: 30000 }
  );
} catch (error) {
  if (error !== rollback) {
    throw error;
  }
} finally {
  await prisma.$disconnect();
}
console.log("All test fixtures rolled back.");

// Two independent database transactions must reserve only one provider attempt.
const concurrencyDb = new PrismaClient();
const concurrencyId = randomUUID();
let fixtureUser;
let fixturePlan;
try {
  fixtureUser = await concurrencyDb.user.create({
    data: { email: `${concurrencyId}-race@example.test`, emailVerified: new Date() },
  });
  fixturePlan = await concurrencyDb.installmentPlan.create({
    data: {
      userId: fixtureUser.id,
      itemId: `race-${concurrencyId}`,
      itemName: "Isolated concurrency fixture",
      orderType: "COURSE",
      personalized: true,
      currency: "USD",
      baseAmount: 200,
      totalAmount: 200,
      installmentAmount: 0,
      totalInstallments: 1,
      installments: {
        create: {
          installmentNumber: 1,
          amount: 200,
          currency: "USD",
          dueDate: new Date("2027-01-01"),
        },
      },
    },
    include: { installments: true },
  });
  let arrivals = 0;
  let release;
  const barrier = new Promise((resolve) => {
    release = resolve;
  });
  const db = {
    installment: {
      findUnique: async (args) => {
        const snapshot = await concurrencyDb.installment.findUnique(args);
        if (++arrivals === 2) {
          release();
        }
        await barrier;
        return snapshot;
      },
    },
    order: concurrencyDb.order,
    $transaction: concurrencyDb.$transaction.bind(concurrencyDb),
  };
  let providerCalls = 0;
  const payments = load("lib/services/installments.ts", {
    "@/lib/prisma": { prisma: db },
    "@/lib/breb": {},
    "@/lib/checkout/installments": load("lib/checkout/installments.ts"),
    "@/lib/order-access": { allowOrderInBrowser: async () => {} },
    "@/lib/utils": { getAppUrl: () => "http://localhost:3000" },
    "@/lib/paypal": {
      isPayPalConfigured: () => true,
      createPayPalOrder: async () => {
        providerCalls++;
        return {
          success: true,
          orderId: `fixture-${concurrencyId}`,
          approvalUrl: "https://example.test/approval",
        };
      },
    },
  });
  const input = {
    installmentId: fixturePlan.installments[0].id,
    userId: fixtureUser.id,
    method: "paypal",
  };
  const results = await Promise.allSettled([
    payments.initiateInstallmentCheckout(input),
    payments.initiateInstallmentCheckout(input),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(providerCalls, 1);
  assert.equal(await concurrencyDb.order.count({ where: { userId: fixtureUser.id } }), 1);
  console.log(
    "Preview concurrency passed: two simultaneous checkouts, one stored order and one simulated provider call."
  );
} finally {
  if (fixtureUser) {
    await concurrencyDb.$transaction(async (tx) => {
      if (fixturePlan) {
        await tx.installment.deleteMany({ where: { planId: fixturePlan.id } });
        await tx.installmentPlan.delete({ where: { id: fixturePlan.id } });
      }
      await tx.order.deleteMany({ where: { userId: fixtureUser.id } });
      await tx.user.delete({ where: { id: fixtureUser.id } });
    });
  }
  await concurrencyDb.$disconnect();
}
console.log("Only the generated concurrency fixtures were removed.");
