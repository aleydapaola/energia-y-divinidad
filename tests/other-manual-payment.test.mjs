import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const { otherPaymentLabel } = load("lib/manual-payment.ts");
const request = (body) =>
  new Request("https://preview.test/", { method: "POST", body: JSON.stringify(body) });
const buyer = { id: "buyer", email: "buyer@example.test" };
const facts = {
  paymentMethodName: "  Aplicación TapTap Send  ",
  transactionReference: "TEST-123",
  receivedAmount: 25.5,
  verifiedInAccount: true,
};

function fixture({ beforeClaim } = {}) {
  const orders = [];
  const access = [];
  const audit = [];
  const receipts = [];
  const cartUser = { user: buyer };
  const prisma = {
    $transaction: (run) => run(prisma),
    $executeRaw: () => 1,
    user: { findUnique: ({ where }) => ({ role: where.id === "operator" ? "ADMIN" : "USER" }) },
    order: {
      create: ({ data }) => {
        const order = { ...data, id: "order-" + orders.length, user: buyer };
        orders.push(order);
        return order;
      },
      findFirst: ({ where }) =>
        orders.find(
          (order) =>
            order.id !== where.id.not &&
            where.paymentStatus.in.includes(order.paymentStatus) &&
            where.paymentMethod.in.includes(order.paymentMethod) &&
            order.metadata.transactionReference === where.metadata.equals
        ),
      findUnique: ({ where }) => orders.find((o) => o.id === where.id),
      findUniqueOrThrow: ({ where }) => orders.find((o) => o.id === where.id),
      updateMany: ({ where, data }) => {
        if (where.paymentStatus === "PENDING") {
          beforeClaim?.(orders);
        }
        const order = orders.find(
          (o) => o.id === where.id && o.paymentStatus === where.paymentStatus
        );
        if (!order) {
          return { count: 0 };
        }
        Object.assign(order, data);
        return { count: 1 };
      },
      update: ({ where, data }) =>
        Object.assign(
          orders.find((o) => o.id === where.id),
          data
        ),
    },
    entitlement: {
      findMany: () => access,
      findFirst: () => null,
      create: ({ data }) => {
        access.push(data);
        return { id: "grant" };
      },
    },
    courseProgress: { upsert: () => ({}) },
    manualPayment: { upsert: ({ create }) => receipts.push(create) },
    auditLog: { create: ({ data }) => audit.push(data) },
  };
  const dependencies = {
    "@/lib/prisma": { prisma },
    "@/lib/auth": { auth: () => cartUser },
    "@/sanity/lib/client": {
      client: {
        withConfig: () => ({
          fetch: () => [
            { _id: "course", title: "Curso", priceUSD: 30.5, published: true, status: "active" },
          ],
        }),
      },
    },
    "@/sanity/lib/queries": {},
    "@/lib/checkout/holds": { protectCheckoutPayment: () => {} },
    "@/lib/checkout/course-orders": {
      createCourseCatalogOrder: (data) => prisma.order.create({ data }),
    },
    "@/lib/checkout/hold-store": {},
    "@/lib/breb": {},
    "@/lib/paypal": {},
    "@/lib/utils": {},
    "@/lib/order-access": { allowOrderInBrowser: () => {} },
    "@/lib/discount-codes": {
      validateDiscountCode: () => ({
        valid: true,
        discountAmount: 5,
        discountCode: { _id: "coupon", code: "TEST" },
      }),
      recordDiscountUsage: () => {},
    },
    "@/lib/events/capacity": {},
    "@/lib/sanity/queries/events": {},
    "@/lib/sanity/queries/sessionConfig": {},
    "@/lib/session-scheduling": {},
    "@/lib/session-duration": {},
    "@/lib/google-calendar": {},
    "@/lib/email": { sendAdminNotificationEmail: () => {}, sendPaymentConfirmationEmail: () => {} },
  };
  dependencies["@/lib/course-access"] = load("lib/course-access.ts", dependencies);
  dependencies["@/lib/payment-processor"] = load("lib/payment-processor.ts", dependencies);
  const cart = load("app/api/checkout/cart/route.ts", dependencies);
  const confirm = load("app/api/admin/orders/[id]/confirm-payment/route.ts", {
    ...dependencies,
    "@/lib/auth": { auth: () => ({ user: { id: "operator" } }) },
  });
  return {
    orders,
    access,
    receipts,
    audit,
    create: (extra = {}) =>
      cart.POST(
        request({
          items: [{ courseId: "course", price: 1 }],
          currency: "USD",
          amount: 25.5,
          paymentMethod: "other_manual",
          discountCode: "TEST",
          ...extra,
        })
      ),
    confirm: (extra = {}, id = "order-0") =>
      confirm.POST(request({ ...facts, ...extra }), { params: Promise.resolve({ id }) }),
  };
}

test("a discounted course request becomes one audited sale and unlocks the course only after verification", async () => {
  const f = fixture();
  assert.equal((await f.create({ amount: 1 })).status, 409);
  assert.equal(f.orders.length, 0);
  const created = await (await f.create()).json();
  assert.match(created.redirectUrl, /^\/pago\/otro-medio\?ref=OTRO-/);
  const order = f.orders[0];
  assert.equal(order.paymentStatus, "PENDING");
  assert.equal(order.amount, 25.5);
  assert.equal(order.originalAmount, 30.5);
  assert.equal(order.paymentMethod, "OTHER_MANUAL");
  assert.equal(otherPaymentLabel(order), "Otro medio de pago");
  for (const [data, status] of [
    [{ paymentMethodName: undefined }, 400],
    [{ paymentMethodName: "  " }, 400],
    [{ paymentMethodName: "<invalid>" }, 400],
    [{ verifiedInAccount: false }, 400],
    [{ receivedAmount: 24, amountDiscrepancyReason: "partial" }, 409],
    [{ receivedAmount: 25.501 }, 409],
    [{ transactionReference: "" }, 400],
  ]) {
    assert.equal((await f.confirm(data)).status, status);
    assert.equal(order.paymentStatus, "PENDING");
    assert.equal(f.access.length + f.audit.length + f.receipts.length, 0);
  }
  assert.equal((await f.confirm()).status, 200);
  assert.equal(order.paymentStatus, "COMPLETED");
  assert.equal(order.metadata.paymentMethodName, "Aplicación TapTap Send");
  assert.equal(otherPaymentLabel(order), "Otro medio · Aplicación TapTap Send");
  assert.equal(f.receipts[0].approvedBy, "operator");
  assert.equal(f.receipts[0].paymentMethod, "OTHER_MANUAL");
  assert.equal(f.audit[0].metadata.paymentMethodName, order.metadata.paymentMethodName);
  assert.equal(f.access[0].resourceId, "course");
  assert.equal(f.access[0].userId, buyer.id);
  assert.equal(f.access[0].orderId, order.id);
  const completed = await f.confirm();
  assert.equal(completed.status, 409);
  assert.match((await completed.json()).error, /ya no está pendiente.*Actualiza la página/);
  assert.equal(f.access.length, 1);
  assert.equal(f.audit.length, 1);
  assert.equal(f.receipts.length, 1);
  assert.equal(f.orders.length, 1);
});

test("an existing transfer cannot be counted again through the other payment option", async () => {
  const f = fixture();
  await f.create();
  f.orders.push({
    id: "old",
    paymentMethod: "BREB_MANUAL",
    paymentStatus: "COMPLETED",
    metadata: { transactionReference: facts.transactionReference },
  });
  const duplicate = await f.confirm();
  assert.equal(duplicate.status, 409);
  assert.match((await duplicate.json()).error, /número de operación ya está vinculado/);
  assert.equal(f.orders[0].paymentStatus, "PENDING");
  assert.equal(f.access.length, 0);
});

test("Bre-B distinguishes a duplicate reference from a concurrent order status change", async () => {
  const f = fixture({
    beforeClaim: ([order]) => {
      order.paymentStatus = "CANCELLED";
    },
  });
  await f.create();
  f.orders[0].paymentMethod = "BREB_MANUAL";
  f.orders.push({
    id: "another-order",
    paymentMethod: "OTHER_MANUAL",
    paymentStatus: "PROCESSING",
    metadata: { transactionReference: "Global66" },
  });

  const duplicate = await f.confirm({ transactionReference: "Global66" });
  assert.equal(duplicate.status, 409);
  assert.match((await duplicate.json()).error, /número de operación ya está vinculado/);
  assert.equal(f.orders[0].paymentStatus, "PENDING");

  const changed = await f.confirm({ transactionReference: "BREB-QA-20261217" });
  assert.equal(changed.status, 409);
  assert.match((await changed.json()).error, /El pedido cambió.*Actualiza la página/);
  assert.equal(f.orders[0].paymentStatus, "CANCELLED");
  assert.equal(f.access.length + f.audit.length + f.receipts.length, 0);
});
