import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, Module } from "node:module";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function load(relative, dependencies = {}) {
  const filename = new URL("../" + relative, import.meta.url).pathname;
  const mod = new Module(filename);
  mod.require = (name) => {
    if (name in dependencies) {
      return dependencies[name];
    }
    if (name.startsWith("@/")) {
      throw new Error(`Unmocked dependency ${name}`);
    }
    return require(name);
  };
  mod._compile(
    ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    filename
  );
  return mod.exports;
}

const installments = load("lib/checkout/installments.ts");

test("installments adapt equal COP and USD schedules to the discounted total with exact penny distribution", () => {
  const copConfig = {
    enabled: true,
    intervalDays: 30,
    graceDays: 5,
    options: [
      { count: 3, amountCOP: 100000, amountUSD: 33.34, surchargePercent: 0 },
    ],
  };

  // 300,000 COP with 20% off -> 240,000 COP in 3 equal installments of 80,000 COP
  const [copExact] = installments.getAvailableInstallmentOptions(copConfig, "COP", 300000, 1, 240000);
  assert.deepEqual(copExact.installmentAmounts, [80000, 80000, 80000]);
  assert.equal(copExact.installmentAmount, 80000);
  assert.equal(copExact.totalAmount, 240000);
  assert.equal(copExact.baseAmount, 240000);
  assert.equal(copExact.surchargeAmount, 0);
  assert.equal(copExact.hasVariableAmounts, false);

  // 300,000 COP with 50,000 fixed off -> 250,000 COP in 3 installments summing exactly to 250,000
  const [copRemainder] = installments.getAvailableInstallmentOptions(copConfig, "COP", 300000, 1, 250000);
  assert.deepEqual(copRemainder.installmentAmounts, [83334, 83333, 83333]);
  assert.equal(copRemainder.installmentAmount, 83334);
  assert.equal(copRemainder.totalAmount, 250000);
  assert.equal(copRemainder.hasVariableAmounts, true);

  // $100 USD with 20% off -> $80 USD in 3 installments summing exactly to $80.00
  const [usdRemainder] = installments.getAvailableInstallmentOptions(copConfig, "USD", 100, 1, 80);
  assert.deepEqual(usdRemainder.installmentAmounts, [26.67, 26.67, 26.66]);
  assert.equal(usdRemainder.installmentAmount, 26.67);
  assert.equal(usdRemainder.totalAmount, 80);
  assert.equal(usdRemainder.surchargeAmount, 0);
});

test("installments preserve configured surcharge ratio and avoid rounding drift on zero-surcharge legacy options", () => {
  const withSurcharge = {
    enabled: true,
    options: [{ count: 2, amountUSD: 55, surchargePercent: 10 }],
  };
  const [surcharged] = installments.getAvailableInstallmentOptions(withSurcharge, "USD", 100, 1, 80);
  assert.deepEqual(surcharged.installmentAmounts, [44, 44]);
  assert.equal(surcharged.totalAmount, 88);
  assert.equal(surcharged.baseAmount, 80);
  assert.equal(surcharged.surchargeAmount, 8);
  assert.equal(surcharged.surchargePercent, 10);

  // Legacy equal option without surchargePercent where 3 * 33.34 was just ceil(100/3)
  const legacyZero = {
    enabled: true,
    options: [{ count: 3, amountUSD: 33.34 }],
  };
  const [clean] = installments.getAvailableInstallmentOptions(legacyZero, "USD", 100, 1, 90);
  assert.deepEqual(clean.installmentAmounts, [30, 30, 30]);
  assert.equal(clean.totalAmount, 90);
  assert.equal(clean.surchargeAmount, 0);
});

test("variable custom installment schedules scale proportionally to the discounted total", () => {
  const customConfig = {
    enabled: true,
    options: [
      {
        count: 3,
        amountsCOP: [150000, 75000, 75000],
        amountsUSD: [100, 50, 50],
      },
    ],
  };

  const [copCustom] = installments.getAvailableInstallmentOptions(customConfig, "COP", 300000, 1, 250000);
  assert.deepEqual(copCustom.installmentAmounts, [125000, 62500, 62500]);
  assert.equal(copCustom.totalAmount, 250000);
  assert.equal(copCustom.surchargeAmount, 0);

  const [usdCustom] = installments.getAvailableInstallmentOptions(customConfig, "USD", 200, 1, 166.67);
  assert.deepEqual(usdCustom.installmentAmounts, [83.33, 41.67, 41.67]);
  assert.equal(usdCustom.totalAmount, 166.67);

  // 100% discount disables installments (free order)
  assert.deepEqual(installments.getAvailableInstallmentOptions(customConfig, "USD", 200, 1, 0), []);
  // Remaining amount too small to split into 3 positive minor units
  assert.deepEqual(installments.getAvailableInstallmentOptions(customConfig, "USD", 200, 1, 0.02), []);
});

test("discount codes keep USD decimals, enforce category scope and reject events", async () => {
  const codeDoc = {
    _id: "dc-1",
    code: "SOLOPRODUCTOS",
    active: true,
    discountType: "percentage",
    discountValue: 20,
    usageType: "multi_use",
    applicableCategories: ["product"],
    minPurchaseAmountUSD: 20,
  };
  const discountCodes = load("lib/discount-codes.ts", {
    "@/lib/prisma": { prisma: { discountUsage: { count: async () => 0 } } },
    "@/sanity/lib/client": { client: { fetch: async () => codeDoc } },
    "@/sanity/lib/queries": { DISCOUNT_CODE_BY_CODE_QUERY: "mock" },
  });

  assert.equal(discountCodes.calculateDiscount(25.5, "percentage", 10, "USD"), 2.55);
  assert.equal(discountCodes.calculateDiscount(95000, "percentage", 15, "COP"), 14250);

  const eventRejected = await discountCodes.validateDiscountCode({
    code: "SOLOPRODUCTOS",
    userId: "u1",
    productType: "event",
    amount: 50,
    currency: "USD",
  });
  assert.equal(eventRejected.valid, false);

  const courseRejected = await discountCodes.validateDiscountCode({
    code: "SOLOPRODUCTOS",
    userId: "u1",
    productType: "course",
    amount: 50,
    currency: "USD",
  });
  assert.equal(courseRejected.valid, false);

  const minRejected = await discountCodes.validateDiscountCode({
    code: "SOLOPRODUCTOS",
    userId: "u1",
    productType: "product",
    amount: 15,
    currency: "USD",
  });
  assert.equal(minRejected.valid, false);

  const productOk = await discountCodes.validateDiscountCode({
    code: "SOLOPRODUCTOS",
    userId: "u1",
    productType: "product",
    amount: 25.5,
    currency: "USD",
  });
  assert.equal(productOk.valid, true);
  assert.equal(productOk.discountAmount, 5.1);
  assert.equal(productOk.finalAmount, 20.4);
});

test("oneTimeCheckout applies discount to the full session/pack total and adapts installments", async () => {
  const createdOrders = [];
  const paypalCalls = [];
  const installmentConfig = {
    enabled: true,
    intervalDays: 30,
    graceDays: 5,
    options: [{ count: 3, amountUSD: 150, surchargePercent: 0 }],
  };

  const { oneTimeCheckout } = load("lib/checkout/one-time-checkout.ts", {
    "next/server": { NextResponse: { json: Response.json } },
    "@/lib/auth": { auth: async () => ({ user: { id: "u1", email: "user@example.test", name: "Ana" } }) },
    "@/lib/breb": { getBrebConfiguration: () => ({ enabled: true, simulation: true }) },
    "@/lib/checkout/catalog-quote": {
      quoteCatalogItem: async () => ({
        amount: 150,
        baseAmount: 450,
        installmentConfig,
        productId: "session-canalizacion",
        productName: "Pack de 8 Sesiones",
        orderType: "SESSION",
        metadata: {
          productType: "pack",
          installmentPlan: {
            totalInstallments: 3,
            installmentNumber: 1,
            installmentAmount: 150,
            installmentAmounts: [150, 150, 150],
            totalAmount: 450,
            baseAmount: 450,
            intervalDays: 30,
            graceDays: 5,
          },
        },
      }),
    },
    "@/lib/checkout/discounts": {
      applyCheckoutDiscount: async ({ amount, discountCode }) => {
        assert.equal(amount, 450, "discount must be calculated on the full catalog total, not 1 installment");
        if (discountCode === "PACK20") {
          return {
            finalAmount: 360,
            discountAmount: 90,
            discountCodeId: "dc-pack20",
            discountCode: "PACK20",
            originalAmount: 450,
          };
        }
        return {
          finalAmount: 0,
          discountAmount: 450,
          discountCodeId: "dc-free",
          discountCode: "GRATIS100",
          originalAmount: 450,
        };
      },
    },
    "@/lib/checkout/installments": installments,
    "@/lib/checkout/holds": {
      createHeldCheckoutOrder: async (data) => {
        const order = { id: `ord-${createdOrders.length + 1}`, ...data };
        createdOrders.push(order);
        return order;
      },
      releaseUnpaidCheckoutHold: async () => {},
    },
    "./payment-methods": load("lib/checkout/payment-methods.ts"),
    "@/lib/events/capacity": { assertEventCapacity: async () => {} },
    "@/lib/order-access": { allowOrderInBrowser: async () => {} },
    "@/lib/payment-processor": { processApprovedPayment: async () => ({ success: true }) },
    "@/lib/paypal": {
      isPayPalConfigured: () => true,
      createPayPalOrder: async (payload) => {
        paypalCalls.push(payload);
        return { success: true, orderId: "PP-1", approvalUrl: "https://sandbox.paypal.test/ok" };
      },
    },
    "@/lib/prisma": { prisma: { order: { update: async () => {} } } },
    "@/lib/rate-limit": { applyRateLimit: () => null },
    "@/lib/session-scheduling": { assertSessionTimeAvailable: async () => {}, schedulingConfig: async () => ({}) },
    "@/lib/utils": { getAppUrl: () => "https://preview.test" },
  });

  // 20% discount on $450 pack -> $360 total -> 3 adapted installments of $120
  const res = await oneTimeCheckout(
    {
      json: async () => ({
        productType: "pack",
        productId: "session-canalizacion",
        currency: "USD",
        amount: 150,
        installmentCount: 3,
        discountCode: "PACK20",
        expectedFinalAmount: 120,
      }),
    },
    "paypal"
  );
  assert.equal(res.status, 200);
  assert.equal(createdOrders.length, 1);
  assert.equal(createdOrders[0].amount, 120);
  assert.equal(createdOrders[0].originalAmount, 450);
  assert.equal(createdOrders[0].discountAmount, 90);
  assert.equal(createdOrders[0].discountCode, "PACK20");
  assert.deepEqual(createdOrders[0].metadata.installmentPlan.installmentAmounts, [120, 120, 120]);
  assert.equal(createdOrders[0].metadata.installmentPlan.totalAmount, 360);
  assert.equal(createdOrders[0].metadata.installmentPlan.baseAmount, 360);
  assert.equal(paypalCalls[0].amount, 120);

  // 100% discount on pack with installmentCount still sent -> FREE order with no installmentPlan
  const freeRes = await oneTimeCheckout(
    {
      json: async () => ({
        productType: "pack",
        productId: "session-canalizacion",
        currency: "USD",
        amount: 150,
        installmentCount: 3,
        discountCode: "GRATIS100",
        expectedFinalAmount: 0,
      }),
    },
    "paypal"
  );
  assert.equal(freeRes.status, 200);
  const freeJson = await freeRes.json();
  assert.equal(freeJson.freeOrder, true);
  assert.equal(createdOrders[1].amount, 0);
  assert.equal(createdOrders[1].paymentMethod, "FREE");
  assert.equal(createdOrders[1].metadata.installmentPlan, undefined);
});

test("checkoutDigitalProducts applies discount over full total and adapts installments", async () => {
  const createdOrders = [];
  const paypalCalls = [];
  const installmentConfig = {
    enabled: true,
    intervalDays: 30,
    graceDays: 5,
    options: [{ count: 3, amountCOP: 100000, surchargePercent: 0 }],
  };

  const { checkoutDigitalProducts } = load("lib/checkout/digital-products.ts", {
    "next/server": { NextResponse: { json: Response.json } },
    "@/lib/breb": { getBrebConfiguration: () => ({ enabled: true, simulation: true }) },
    "@/lib/checkout/catalog-quote": {
      quoteCatalogItem: async () => ({
        amount: 100000,
        baseAmount: 300000,
        installmentConfig,
        productId: "prod-1",
        productName: "Guía completa",
        orderType: "PRODUCT",
        metadata: {
          productType: "product",
          installmentPlan: {
            totalInstallments: 3,
            installmentNumber: 1,
            installmentAmount: 100000,
            installmentAmounts: [100000, 100000, 100000],
            totalAmount: 300000,
            baseAmount: 300000,
            intervalDays: 30,
            graceDays: 5,
          },
        },
      }),
    },
    "@/lib/checkout/discounts": {
      applyCheckoutDiscount: async ({ amount }) => {
        assert.equal(amount, 300000, "product discount must apply to the full catalog price");
        return {
          finalAmount: 250000,
          discountAmount: 50000,
          discountCodeId: "dc-50k",
          discountCode: "MENOS50K",
          originalAmount: 300000,
        };
      },
    },
    "@/lib/checkout/installments": installments,
    "./payment-methods": load("lib/checkout/payment-methods.ts"),
    "@/lib/order-access": { allowOrderInBrowser: async () => {} },
    "@/lib/payment-processor": { processApprovedPayment: async () => ({ success: true }) },
    "@/lib/paypal": {
      isPayPalConfigured: () => true,
      createPayPalOrder: async (payload) => {
        paypalCalls.push(payload);
        return { success: true, orderId: "PP-2", approvalUrl: "https://sandbox.paypal.test/ok" };
      },
    },
    "@/lib/prisma": {
      prisma: {
        user: { findUnique: async () => ({ email: "buyer@example.test", emailVerified: new Date() }) },
        $transaction: async (fn) =>
          fn({
            $executeRaw: async () => {},
            entitlement: { findFirst: async () => null },
            order: {
              findFirst: async () => null,
              create: async ({ data }) => {
                const order = { id: "ord-prod-1", createdAt: new Date(), ...data };
                createdOrders.push(order);
                return order;
              },
            },
          }),
      },
    },
    "@/lib/utils": { getAppUrl: () => "https://preview.test" },
  });

  const res = await checkoutDigitalProducts({
    method: "other",
    currency: "COP",
    email: "buyer@example.test",
    userId: "u1",
    body: {
      productId: "prod-1",
      amount: 100000,
      installmentCount: 3,
      discountCode: "MENOS50K",
      expectedFinalAmount: 83334,
    },
  });
  assert.equal(res.status, 200);
  assert.equal(createdOrders.length, 1);
  assert.equal(createdOrders[0].amount, 83334);
  assert.equal(createdOrders[0].originalAmount, 300000);
  assert.equal(createdOrders[0].discountAmount, 50000);
  assert.equal(createdOrders[0].discountCode, "MENOS50K");
  assert.deepEqual(createdOrders[0].metadata.installmentPlan.installmentAmounts, [83334, 83333, 83333]);
  assert.equal(createdOrders[0].metadata.installmentPlan.totalAmount, 250000);
  assert.equal(createdOrders[0].metadata.installmentPlan.baseAmount, 250000);
});

test("cart checkout route applies discount to full course total and adapts installments", async () => {
  const createdOrders = [];
  const recordedUsages = [];
  const entitlements = [];

  const { POST } = load("app/api/checkout/cart/route.ts", {
    "next/server": { NextResponse: { json: Response.json } },
    "@/lib/auth": {
      auth: async () => ({ user: { id: "u1", email: "student@example.test" } }),
    },
    "@/lib/breb": { getBrebConfiguration: () => ({ enabled: true, simulation: true }) },
    "@/lib/course-access": {
      createCourseEntitlement: async (payload) => {
        entitlements.push(payload);
      },
    },
    "@/lib/discount-codes": {
      validateDiscountCode: async ({ code, amount }) => {
        assert.equal(amount, 200, "course discount must apply to the full subtotal");
        if (code === "CURSO25") {
          return {
            valid: true,
            discountAmount: 50,
            finalAmount: 150,
            discountCode: { _id: "dc-c25", code: "CURSO25" },
          };
        }
        return {
          valid: true,
          discountAmount: 200,
          finalAmount: 0,
          discountCode: { _id: "dc-c100", code: "BECA100" },
        };
      },
      recordDiscountUsage: async (payload) => {
        recordedUsages.push(payload);
      },
    },
    "@/lib/checkout/installments": installments,
    "@/lib/services/installment-config": {
      getInstallmentOfferConfig: async () => ({
        enabled: true,
        intervalDays: 30,
        graceDays: 5,
        options: [{ count: 2, amountUSD: 110, surchargePercent: 10 }],
      }),
    },
    "@/lib/checkout/course-orders": {
      createCourseCatalogOrder: async (data) => {
        const order = { id: `ord-c-${createdOrders.length + 1}`, ...data };
        createdOrders.push(order);
        return order;
      },
    },
    "@/lib/order-access": { allowOrderInBrowser: async () => {} },
    "@/lib/paypal": {
      createPayPalOrder: async ({ amount }) => ({
        success: true,
        orderId: "PP-C1",
        approvalUrl: `https://sandbox.paypal.test/pay?amount=${amount}`,
      }),
    },
    "@/lib/prisma": {
      prisma: {
        entitlement: { findMany: async () => [] },
        order: { update: async () => {} },
      },
    },
    "@/lib/utils": { getAppUrl: () => "https://preview.test" },
    "@/sanity/lib/client": {
      client: {
        withConfig: () => ({
          fetch: async () => [
            {
              _id: "course-1",
              title: "Formación de prueba",
              slug: { current: "formacion" },
              price: 800000,
              priceUSD: 200,
              status: "active",
              published: true,
              visibility: "public",
            },
          ],
        }),
      },
    },
    "@/sanity/lib/queries": { COURSES_BY_IDS_QUERY: "mock" },
  });

  // $200 course, 25% off ($50) -> $150 base, +10% surcharge = $165 total -> 2 cuotas of $82.50
  const res = await POST(
    new Request("https://preview.test/api/checkout/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ courseId: "course-1", courseName: "Formación de prueba", price: 200 }],
        currency: "USD",
        paymentMethod: "paypal_direct",
        amount: 82.5,
        discountCode: "CURSO25",
        installmentCount: 2,
      }),
    })
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.match(body.approvalUrl, /amount=82\.5$/);
  assert.equal(createdOrders[0].amount, 82.5);
  assert.equal(createdOrders[0].originalAmount, 200);
  assert.equal(createdOrders[0].discountAmount, 50);
  assert.deepEqual(createdOrders[0].metadata.installmentPlan.installmentAmounts, [82.5, 82.5]);
  assert.equal(createdOrders[0].metadata.installmentPlan.totalAmount, 165);
  assert.equal(createdOrders[0].metadata.installmentPlan.baseAmount, 150);

  // 100% discount even with installmentCount: 2 -> FREE order with no installment plan
  const freeRes = await POST(
    new Request("https://preview.test/api/checkout/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ courseId: "course-1", courseName: "Formación de prueba", price: 200 }],
        currency: "USD",
        paymentMethod: "FREE",
        discountCode: "BECA100",
        installmentCount: 2,
      }),
    })
  );
  assert.equal(freeRes.status, 200);
  const freeBody = await freeRes.json();
  assert.equal(freeBody.freeOrder, true);
  assert.equal(createdOrders[1].amount, 0);
  assert.equal(createdOrders[1].metadata.installmentPlan, undefined);
  assert.equal(entitlements.length, 1);
  assert.equal(recordedUsages.length, 1);
});
