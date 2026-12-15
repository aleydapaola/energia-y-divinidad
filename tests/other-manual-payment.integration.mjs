/** Run only with guarded Preview credentials. All purchases and accounts roll back together. */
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
const uid = randomUUID();
const request = (body) =>
  new Request("https://preview.test/", { method: "POST", body: JSON.stringify(body) });
try {
  await prisma.$transaction(
    async (tx) => {
      const buyer = await tx.user.create({ data: { email: `${uid}@example.test` } });
      const operator = await tx.user.create({
        data: { email: `${uid}-admin@example.test`, role: "ADMIN" },
      });
      const db = { ...tx, $transaction: (fn) => fn(tx) };
      const course = {
        _id: uid,
        title: "Curso QA",
        priceUSD: 25.5,
        price: 95000,
        published: true,
        status: "active",
      };
      const deps = {
        "@/lib/prisma": { prisma: db },
        "@/lib/auth": { auth: () => ({ user: buyer }) },
        "@/sanity/lib/client": { client: { withConfig: () => ({ fetch: () => [course] }) } },
        "@/sanity/lib/queries": {},
        "@/lib/checkout/installments": load("lib/checkout/installments.ts"),
        "@/lib/checkout/hold-store": load("lib/checkout/hold-store.ts"),
        "@/lib/breb": {},
        "@/lib/paypal": {},
        "@/lib/utils": {},
        "@/lib/order-access": { allowOrderInBrowser: () => {} },
        "@/lib/discount-codes": {},
        "@/lib/events/capacity": {},
        "@/lib/sanity/queries/events": {},
        "@/lib/sanity/queries/sessionConfig": {},
        "@/lib/session-scheduling": {},
        "@/lib/session-duration": {},
        "@/lib/google-calendar": {},
        "@/lib/email": {
          sendAdminNotificationEmail: () => {},
          sendPaymentConfirmationEmail: () => {},
        },
      };
      for (const name of [
        "checkout/course-orders",
        "checkout/holds",
        "services/installments",
        "course-access",
        "payment-processor",
      ]) {
        deps["@/lib/" + name] = load("lib/" + name + ".ts", deps);
      }
      const cart = load("app/api/checkout/cart/route.ts", deps);
      const adminDeps = { ...deps, "@/lib/auth": { auth: () => ({ user: operator }) } };
      const confirm = load("app/api/admin/orders/[id]/confirm-payment/route.ts", adminDeps);
      const reject = load("app/api/admin/orders/[id]/release-reservation/route.ts", adminDeps);
      const submit = () =>
        cart.POST(
          request({
            items: [{ courseId: uid, price: 0 }],
            currency: "USD",
            amount: 25.5,
            paymentMethod: "other_manual",
          })
        );
      const details = await (await submit()).json();
      assert.ok(details.reference);
      assert.deepEqual(await (await submit()).json(), details);
      const where = { orderNumber: details.reference };
      const order = await tx.order.findUniqueOrThrow({ where });
      assert.equal(order.paymentMethod, "OTHER_MANUAL");
      assert.equal(order.paymentStatus, "PENDING");
      assert.ok(order.amount.equals(25.5));
      const grants = () =>
        tx.entitlement.count({ where: { userId: buyer.id, type: "COURSE", revoked: false } });
      assert.equal(await grants(), 0);
      const ctx = (id) => ({ params: Promise.resolve({ id }) });
      const approve = (id, receivedAmount, ref = uid) =>
        confirm.POST(
          request({
            paymentMethodName: "TapTap Send",
            transactionReference: "QA-" + ref,
            receivedAmount,
            verifiedInAccount: true,
          }),
          ctx(id)
        );
      assert.equal((await approve(order.id, 1)).status, 409);
      assert.equal(await grants(), 0);
      assert.equal((await approve(order.id, 25.5)).status, 200);
      assert.equal((await approve(order.id, 25.5)).status, 409);
      assert.equal(await grants(), 1);
      const paid = await tx.order.findUniqueOrThrow({ where, include: { manualPayment: true } });
      assert.equal(paid.paymentStatus, "COMPLETED");
      assert.equal(paid.metadata.paymentMethodName, "TapTap Send");
      assert.equal(paid.manualPayment.approvedBy, operator.id);
      assert.equal(
        await tx.auditLog.count({
          where: { entityId: order.id, action: "MANUAL_PAYMENT_CONFIRMATION" },
        }),
        1
      );
      const plan = await tx.installmentPlan.create({
        data: {
          orderType: "COURSE",
          personalized: true,
          itemId: uid + "-private",
          itemName: "Acuerdo QA",
          userId: buyer.id,
          currency: "COP",
          baseAmount: 95000,
          totalAmount: 95000,
          totalInstallments: 2,
          installmentAmount: 45000,
          installments: {
            create: [45000, 50000].map((amount, i) => ({
              installmentNumber: i + 1,
              amount,
              currency: "COP",
              dueDate: new Date(Date.now() + (i + 1) * 86400000),
            })),
          },
        },
        include: { installments: { orderBy: { installmentNumber: "asc" } } },
      });
      const pay = () =>
        deps["@/lib/services/installments"].initiateInstallmentCheckout({
          userId: buyer.id,
          method: "other",
          installmentId: plan.installments[0].id,
        });
      const first = await pay();
      assert.deepEqual(await pay(), first);
      const pending = await tx.order.findUniqueOrThrow({ where: { orderNumber: first.reference } });
      assert.equal((await approve(pending.id, 45000)).status, 409);
      assert.equal(await grants(), 1);
      assert.equal(
        (
          await reject.POST(
            request({ verifiedNoIncomingPayment: true, reason: "Sin ingreso de prueba" }),
            ctx(pending.id)
          )
        ).status,
        200
      );
      assert.equal((await approve(pending.id, 45000, uid + "-2")).status, 409);
      const retry = await pay();
      assert.notEqual(retry.reference, first.reference);
      const second = await tx.order.findUniqueOrThrow({ where: { orderNumber: retry.reference } });
      assert.equal((await approve(second.id, 45000, uid + "-2")).status, 200);
      assert.equal(await grants(), 2);
      assert.equal(
        (await tx.installment.findUniqueOrThrow({ where: { id: plan.installments[0].id } })).status,
        "PAID"
      );
      assert.equal(
        (await tx.installment.findUniqueOrThrow({ where: { id: plan.installments[1].id } })).status,
        "PENDING"
      );
      const product = await tx.order.create({
        data: {
          userId: buyer.id,
          orderNumber: "OTRO-" + uid + "-product",
          orderType: "PRODUCT",
          itemId: uid + "-product",
          itemName: "Producto QA",
          paymentMethod: "OTHER_MANUAL",
          currency: "USD",
          amount: 10,
          metadata: {
            digitalProductOrder: true,
            installmentPlan: {
              totalInstallments: 2,
              installmentAmount: 10,
              totalAmount: 20,
              baseAmount: 20,
            },
          },
          digitalProducts: {
            create: [
              { productId: uid + "-product", title: "Producto QA", amount: 10, currency: "USD" },
            ],
          },
        },
      });
      assert.equal((await approve(product.id, 10, uid + "-3")).status, 200);
      assert.equal(
        await tx.entitlement.count({ where: { orderId: product.id, type: "PRODUCT" } }),
        1
      );
      const schedule = await tx.installmentPlan.findFirstOrThrow({
        where: { userId: buyer.id, itemId: product.itemId },
        include: { installments: true },
      });
      assert.equal(schedule.installments.length, 2);
      assert.equal(schedule.paidInstallments, 1);
      throw rollback;
    },
    { maxWait: 10000, timeout: 60000 }
  );
} catch (error) {
  if (error !== rollback) {
    throw error;
  }
  assert.equal(await prisma.user.count({ where: { email: `${uid}@example.test` } }), 0);
  process.stdout.write(
    "Preview manual requests, course, personalized installment, digital payment and rollback OK\n"
  );
} finally {
  await prisma.$disconnect();
}
