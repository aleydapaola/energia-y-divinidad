/* eslint-disable require-await -- Isolated Prisma and gateway test doubles. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const calc = load("lib/checkout/installments.ts");

test("course fulfillment resumes an existing entitlement and links its database ID to the plan", async () => {
  const order = {
    id: "order_1",
    userId: "buyer_1",
    user: { email: "buyer@example.test", name: "Test buyer" },
    orderType: "COURSE",
    itemId: "sanity-course-id",
    paymentMethod: "BREB_MANUAL",
    paymentStatus: "PROCESSING",
    metadata: {
      courseIds: ["sanity-course-id"],
      items: [{ id: "sanity-course-id", name: "Test course" }],
      installmentPlan: { totalInstallments: 3 },
    },
  };
  let planCreated = false;
  let planWrites = 0;
  const tx = {
    installment: { findUnique: async () => (planCreated ? { id: "installment_1" } : null) },
    entitlement: { findFirst: async () => ({ id: "entitlement_1" }) },
  };
  const prisma = {
    order: { findUnique: async () => order },
    $transaction: async (callback) => callback({ ...tx, $executeRaw: async () => {} }),
  };
  const course = load("lib/course-access.ts", {
    "@/lib/prisma": { prisma },
    "@/sanity/lib/client": {},
    "@/sanity/lib/queries": {},
  });
  const deps = Object.fromEntries(
    [
      "checkout/hold-store",
      "discount-codes",
      "email",
      "events/capacity",
      "google-calendar",
      "sanity/queries/events",
      "sanity/queries/sessionConfig",
      "session-duration",
      "session-scheduling",
    ].map((name) => [`@/lib/${name}`, {}])
  );
  const { processApprovedPayment } = load("lib/payment-processor.ts", {
    ...deps,
    "@/lib/email": { sendAdminNotificationEmail: async () => {} },
    "@/lib/prisma": { prisma },
    "@/lib/course-access": course,
    "@/lib/services/installments": {
      createInstallmentPlanFromFirstOrder: async ({ entitlementId }, transaction) => {
        assert.equal(entitlementId, "entitlement_1");
        assert.equal(transaction.entitlement, tx.entitlement);
        planWrites++;
        planCreated = true;
        return { id: "plan_1" };
      },
    },
  });
  const verifiedOrder = { ...order, paymentStatus: "COMPLETED" };
  const result = await processApprovedPayment(verifiedOrder, { skipEmail: true });
  assert.equal(result.success, true, result.error);
  assert.deepEqual(result.createdResources, [
    { type: "entitlement", id: "entitlement_1" },
    { type: "installment_plan", id: "plan_1" },
  ]);
  assert.equal((await processApprovedPayment(verifiedOrder, { skipEmail: true })).success, true);
  assert.equal(planWrites, 1);
});

test("configurable installment counts and amounts calculate totals, surcharges and reject disabled plans", () => {
  const config = {
    enabled: true,
    intervalDays: 30,
    graceDays: 5,
    options: [
      { count: 2, amountCOP: 220000, amountUSD: 60, label: "2 cuotas mensuales" },
      { count: 3, amountCOP: 160000, amountUSD: 45 },
    ],
  };

  const copOptions = calc.getAvailableInstallmentOptions(config, "COP", 400000);
  assert.equal(copOptions.length, 2);
  assert.equal(copOptions[0].count, 2);
  assert.equal(copOptions[0].installmentAmount, 220000);
  assert.equal(copOptions[0].totalAmount, 440000);
  assert.equal(copOptions[0].surchargeAmount, 40000);
  assert.equal(copOptions[0].surchargePercent, 10);

  assert.equal(copOptions[1].count, 3);
  assert.equal(copOptions[1].installmentAmount, 160000);
  assert.equal(copOptions[1].totalAmount, 480000);
  assert.equal(copOptions[1].surchargeAmount, 80000);
  assert.equal(copOptions[1].surchargePercent, 20);

  // USD options with seat multiplier (2 seats on an event)
  const usdTwoSeats = calc.resolveSelectedInstallmentOption(config, "USD", 200, 2, 2);
  assert.equal(usdTwoSeats.installmentAmount, 120);
  assert.equal(usdTwoSeats.totalAmount, 240);
  assert.equal(usdTwoSeats.surchargeAmount, 40);

  // Single payment returns null
  assert.equal(calc.resolveSelectedInstallmentOption(config, "USD", 100, 1), null);

  // Unconfigured installment count rejected
  assert.throws(
    () => calc.resolveSelectedInstallmentOption(config, "COP", 400000, 4),
    /no está disponible/
  );

  // Disabled config yields empty options
  assert.deepEqual(
    calc.getAvailableInstallmentOptions({ ...config, enabled: false }, "COP", 400000),
    []
  );
});

test("installment plan lifecycle: first payment, subsequent payments, completion and cancellation preserving paid access", async () => {
  const startedAt = new Date("2026-12-01T12:00:00.000Z");
  const plans = new Map();
  const installments = new Map();
  const entitlements = new Map([
    [
      "ent_1",
      {
        id: "ent_1",
        userId: "user_1",
        expiresAt: null,
        revoked: false,
        revokedAt: null,
        revokedReason: null,
      },
    ],
  ]);
  const auditLogs = [];

  let idSeq = 1;
  const prisma = {
    installment: {
      findUnique: async ({ where, include }) => {
        for (const item of installments.values()) {
          if (
            (where.id && item.id === where.id) ||
            (where.orderId && item.orderId === where.orderId)
          ) {
            if (include?.plan) {
              const plan = plans.get(item.planId);
              const planInstallments = Array.from(installments.values())
                .filter((x) => x.planId === plan.id)
                .sort((a, b) => a.installmentNumber - b.installmentNumber);
              return { ...item, plan: { ...plan, installments: planInstallments } };
            }
            return item;
          }
        }
        return null;
      },
      update: async ({ where, data }) => {
        const next = { ...installments.get(where.id), ...data };
        installments.set(where.id, next);
        return next;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const [id, item] of installments.entries()) {
          if (item.planId === where.planId && where.status.in.includes(item.status)) {
            installments.set(id, { ...item, ...data });
            count++;
          }
        }
        return { count };
      },
    },
    installmentPlan: {
      create: async ({ data }) => {
        const planId = `plan_${idSeq++}`;
        const createdInstallments = data.installments.create.map((inst) => {
          const item = { id: `inst_${idSeq++}`, planId, ...inst };
          installments.set(item.id, item);
          return item;
        });
        const plan = {
          id: planId,
          ...data,
          createdAt: startedAt,
          installments: createdInstallments,
        };
        plans.set(planId, plan);
        return plan;
      },
      findUnique: async ({ where }) => {
        const plan = plans.get(where.id);
        if (!plan) {
          return null;
        }
        const planInstallments = Array.from(installments.values())
          .filter((x) => x.planId === plan.id)
          .sort((a, b) => a.installmentNumber - b.installmentNumber);
        return { ...plan, installments: planInstallments };
      },
      update: async ({ where, data }) => {
        const next = { ...plans.get(where.id), ...data };
        plans.set(where.id, next);
        const planInstallments = Array.from(installments.values())
          .filter((x) => x.planId === next.id)
          .sort((a, b) => a.installmentNumber - b.installmentNumber);
        return { ...next, installments: planInstallments };
      },
    },
    entitlement: {
      update: async ({ where, data }) => {
        const next = { ...entitlements.get(where.id), ...data };
        entitlements.set(where.id, next);
        return next;
      },
    },
    auditLog: {
      create: async ({ data }) => {
        auditLogs.push(data);
        return data;
      },
    },
    $transaction: async (fn) => fn(prisma),
  };

  const service = load("lib/services/installments.ts", {
    "@/lib/checkout/installments": calc,
    "@/lib/breb": { getBrebConfiguration: () => ({ enabled: true, simulation: true }) },
    "@/lib/order-access": { allowOrderInBrowser: async () => {} },
    "@/lib/paypal": {
      createPayPalOrder: async () => ({ success: false }),
      isPayPalConfigured: () => true,
    },
    "@/lib/prisma": { prisma },
    "@/lib/utils": { getAppUrl: () => "https://preview.energiaydivinidad.com" },
  });

  // 1. First order paid -> creates 3-installment plan and grants access through paid period + grace
  const plan = await service.createInstallmentPlanFromFirstOrder({
    order: {
      id: "ord_1",
      orderType: "COURSE",
      itemId: "course_1",
      itemName: "Formación Canalización",
      currency: "USD",
      metadata: {
        installmentPlan: {
          totalInstallments: 3,
          installmentNumber: 1,
          installmentAmount: 115,
          totalAmount: 345,
          baseAmount: 300,
          intervalDays: 30,
          graceDays: 5,
        },
      },
    },
    userId: "user_1",
    entitlementId: "ent_1",
    startedAt,
  });

  assert.equal(plan.paidInstallments, 1);
  assert.equal(plan.installments.length, 3);
  assert.equal(plan.installments[0].status, "PAID");
  assert.equal(plan.installments[1].status, "PENDING");
  assert.equal(plan.paidThroughAt.toISOString(), "2026-12-31T12:00:00.000Z");
  // While active, entitlement has paidThroughAt + graceDays (5 days)
  assert.equal(entitlements.get("ent_1").expiresAt.toISOString(), "2027-01-05T12:00:00.000Z");

  // 2. User pays installment 2 -> paidThroughAt advances to +60 days
  const inst2 = plan.installments[1];
  const afterSecond = await service.recordPaidInstallmentOrder({
    id: "ord_2",
    metadata: {
      installmentPayment: {
        planId: plan.id,
        installmentId: inst2.id,
        installmentNumber: 2,
        totalInstallments: 3,
      },
    },
  });
  assert.equal(afterSecond.paidInstallments, 2);
  assert.equal(afterSecond.status, "ACTIVE");
  assert.equal(afterSecond.paidThroughAt.toISOString(), "2027-01-30T12:00:00.000Z");

  // 3. User cancels before installment 3 ("se da de baja"):
  //    - installment 3 is cancelled
  //    - entitlement is NOT revoked; expiresAt is set to exact paidThroughAt (2027-01-30)
  const cancelled = await service.cancelInstallmentPlan({
    planId: plan.id,
    actorUserId: "user_1",
    actorEmail: "alumna@example.test",
    isAdmin: false,
    reason: "No puedo continuar el tercer mes",
  });
  assert.equal(cancelled.status, "CANCELLED");
  assert.equal(cancelled.installments[0].status, "PAID");
  assert.equal(cancelled.installments[1].status, "PAID");
  assert.equal(cancelled.installments[2].status, "CANCELLED");
  assert.equal(entitlements.get("ent_1").revoked, false);
  assert.equal(entitlements.get("ent_1").expiresAt.toISOString(), "2027-01-30T12:00:00.000Z");
  assert.equal(auditLogs.length, 1);
  assert.equal(auditLogs[0].action, "cancel");
});

test("paying final installment marks plan COMPLETED and makes entitlement permanent", async () => {
  const startedAt = new Date("2026-12-01T12:00:00.000Z");
  const plan = {
    id: "plan_full",
    userId: "user_2",
    totalInstallments: 2,
    paidInstallments: 1,
    intervalDays: 30,
    graceDays: 5,
    status: "ACTIVE",
    paidThroughAt: new Date("2026-12-31T12:00:00.000Z"),
    entitlementId: "ent_2",
    createdAt: startedAt,
  };
  const instList = [
    { id: "i_1", planId: "plan_full", installmentNumber: 1, status: "PAID", orderId: "ord_a" },
    { id: "i_2", planId: "plan_full", installmentNumber: 2, status: "PENDING", orderId: null },
  ];
  const entitlement = {
    id: "ent_2",
    expiresAt: new Date("2027-01-05T12:00:00.000Z"),
    revoked: true,
  };

  const prisma = {
    installment: {
      findUnique: async () => ({ ...instList[1], plan: { ...plan, installments: instList } }),
      update: async ({ data }) => Object.assign(instList[1], data),
    },
    installmentPlan: {
      findUnique: async () => plan,
      update: async ({ data }) => Object.assign(plan, data),
    },
    entitlement: {
      update: async ({ data }) => Object.assign(entitlement, data),
    },
    $transaction: async (fn) => fn(prisma),
  };

  const service = load("lib/services/installments.ts", {
    "@/lib/checkout/installments": calc,
    "@/lib/breb": { getBrebConfiguration: () => ({ enabled: true, simulation: true }) },
    "@/lib/order-access": { allowOrderInBrowser: async () => {} },
    "@/lib/paypal": {
      createPayPalOrder: async () => ({ success: false }),
      isPayPalConfigured: () => true,
    },
    "@/lib/prisma": { prisma },
    "@/lib/utils": { getAppUrl: () => "https://preview.energiaydivinidad.com" },
  });

  const updated = await service.recordPaidInstallmentOrder({
    id: "ord_b",
    metadata: {
      installmentPayment: {
        planId: "plan_full",
        installmentId: "i_2",
        installmentNumber: 2,
        totalInstallments: 2,
      },
    },
  });

  assert.equal(updated.status, "COMPLETED");
  assert.equal(updated.paidInstallments, 2);
  assert.equal(updated.paidThroughAt, null);
  assert.equal(entitlement.expiresAt, null);
  assert.equal(entitlement.revoked, false);
});

test("installment offer config validation, suggestions and no-below-cash rule", () => {
  // Default suggestion (0% surcharge, rounded up) matches or covers cash price without interest
  const suggestedCOP = calc.suggestInstallmentAmount(9000000, 6, "COP");
  assert.equal(suggestedCOP, 1500000);
  const suggestedUSD = calc.suggestInstallmentAmount(2500, 6, "USD");
  assert.equal(suggestedUSD, 416.67);
  assert.ok(suggestedUSD * 6 >= 2500, "Suggested USD total must cover cash price");

  // Optional positive surcharge still exceeds cash price
  assert.ok(calc.suggestInstallmentAmount(100000, 3, "COP", 10) * 3 > 100000);

  // Options equal to cash price (0% surcharge) are allowed; strictly cheaper than cash are filtered out
  const filteredAtCheckout = calc.getAvailableInstallmentOptions(
    {
      enabled: true,
      options: [
        { count: 2, amountCOP: 200000, amountUSD: 50 }, // equal to cash (0% surcharge) -> allowed
        { count: 3, amountCOP: 120000, amountUSD: 30 }, // cheaper than cash -> must be excluded
        { count: 4, amountCOP: 110000, amountUSD: 28 }, // optional surcharge -> allowed
      ],
    },
    "COP",
    400000
  );
  assert.deepEqual(
    filteredAtCheckout.map((o) => o.count),
    [2, 4]
  );
  assert.equal(filteredAtCheckout[0].surchargeAmount, 0);
  assert.equal(filteredAtCheckout[0].surchargePercent, 0);

  const normalized = calc.validateInstallmentConfigInput({
    itemType: "course",
    itemKey: "course-123",
    enabled: true,
    intervalDays: 30,
    graceDays: 7,
    basePriceCOP: 400000,
    basePriceUSD: 100,
    options: [
      { count: 3, amountCOP: 160000, amountUSD: 45 },
      { count: 2, amountCOP: 200000, amountUSD: 50, label: "2 pagos sin recargo" },
    ],
  });
  assert.deepEqual(
    normalized.options.map((o) => o.count),
    [2, 3]
  );

  // Rejects installment total strictly cheaper than cash price when enabled
  assert.throws(
    () =>
      calc.validateInstallmentConfigInput({
        itemType: "course",
        itemKey: "course-123",
        enabled: true,
        intervalDays: 30,
        graceDays: 5,
        basePriceCOP: 400000,
        basePriceUSD: 100,
        options: [{ count: 2, amountCOP: 199000, amountUSD: 55 }],
      }),
    /no puede ser menor que el precio al contado/
  );
  assert.throws(
    () =>
      calc.validateInstallmentConfigInput({
        itemType: "course",
        itemKey: "course-123",
        enabled: true,
        intervalDays: 30,
        graceDays: 5,
        basePriceCOP: 400000,
        basePriceUSD: 100,
        options: [{ count: 2, amountCOP: 200000, amountUSD: 49 }],
      }),
    /no puede ser menor que el precio al contado/
  );

  // Rejects enabling with zero options
  assert.throws(
    () =>
      calc.validateInstallmentConfigInput({
        itemType: "pack",
        itemKey: "pack",
        enabled: true,
        intervalDays: 30,
        graceDays: 5,
        options: [],
      }),
    /al menos una opción/
  );

  // Rejects duplicate counts
  assert.throws(
    () =>
      calc.validateInstallmentConfigInput({
        itemType: "session",
        itemKey: "single",
        enabled: true,
        intervalDays: 30,
        graceDays: 5,
        options: [
          { count: 2, amountCOP: 100000, amountUSD: 25 },
          { count: 2, amountCOP: 110000, amountUSD: 30 },
        ],
      }),
    /duplicadas/
  );

  // Flags warning only when installment total drops below cash price (equal is valid without warning)
  assert.equal(
    calc.computeInstallmentPriceWarning(
      { enabled: true, options: [{ count: 2, amountCOP: 200000, amountUSD: 50 }] },
      400000,
      100
    ),
    null
  );
  assert.match(
    calc.computeInstallmentPriceWarning(
      { enabled: true, options: [{ count: 2, amountCOP: 190000, amountUSD: 55 }] },
      400000,
      100
    ) || "",
    /por debajo del precio contado/
  );
});

test("installment options support 0% default and optional per-count surcharges using catalog prices", () => {
  const input = {
    itemType: "course",
    itemKey: "course-123",
    enabled: true,
    options: [
      { count: 2, surchargePercent: 0, amountCOP: 1, amountUSD: 1 },
      { count: 3, surchargePercent: 15 },
      { count: 4, amountCOP: 2250000, amountUSD: 625 },
      { count: 6, surchargePercent: 0 },
    ],
  };
  assert.equal(calc.validateInstallmentConfigInput(input).options[0].surchargePercent, 0);
  assert.deepEqual(
    calc.validateInstallmentConfigInput({ ...input, basePriceCOP: 9000000, basePriceUSD: 2500 })
      .options,
    [
      { count: 2, amountCOP: 4500000, amountUSD: 1250, surchargePercent: 0 },
      { count: 3, amountCOP: 3450000, amountUSD: 958.34, surchargePercent: 15 },
      { count: 4, amountCOP: 2250000, amountUSD: 625 },
      { count: 6, amountCOP: 1500000, amountUSD: 416.67, surchargePercent: 0 },
    ]
  );
  assert.throws(
    () =>
      calc.validateInstallmentConfigInput({
        ...input,
        options: [{ count: 2, surchargePercent: -1 }],
      }),
    /0 o mayor/
  );
});

test("admin installment config service saves offer config, records audit log and serves effective config", async () => {
  const configs = new Map();
  const auditLogs = [];

  const prisma = {
    installmentOfferConfig: {
      findUnique: async ({ where }) =>
        configs.get(`${where.itemType_itemKey.itemType}:${where.itemType_itemKey.itemKey}`) ?? null,
      findMany: async ({ where } = {}) =>
        Array.from(configs.values()).filter((row) =>
          where?.itemType ? row.itemType === where.itemType : true
        ),
      upsert: async ({ where, create, update }) => {
        const key = `${where.itemType_itemKey.itemType}:${where.itemType_itemKey.itemKey}`;
        const existing = configs.get(key);
        const now = new Date("2026-11-29T21:15:00.000Z");
        const next = existing
          ? { ...existing, ...update, updatedAt: now }
          : { id: `cfg_${configs.size + 1}`, ...create, createdAt: now, updatedAt: now };
        configs.set(key, next);
        return next;
      },
    },
    auditLog: {
      create: async ({ data }) => {
        auditLogs.push(data);
        return data;
      },
    },
  };

  const configService = load("lib/services/installment-config.ts", {
    "next/cache": { revalidatePath: () => {} },
    "@/lib/checkout/installments": calc,
    "@/lib/prisma": { prisma },
    "@/sanity/lib/client": { client: { withConfig: () => ({ fetch: async () => null }) } },
  });

  const saved = await configService.saveInstallmentOfferConfig({
    itemType: "pack",
    itemKey: "pack",
    enabled: true,
    intervalDays: 30,
    graceDays: 5,
    options: [{ count: 3, amountCOP: 650000, amountUSD: 160, label: "3 cuotas mensuales" }],
    actorId: "admin_1",
    actorEmail: "admin@test.com",
    itemTitle: "Pack de 8 Sesiones",
  });

  assert.equal(saved.config.enabled, true);
  assert.equal(auditLogs.length, 1);
  assert.equal(auditLogs[0].action, "installment_config_update");
  assert.equal(auditLogs[0].entityId, "pack:pack");

  const effective = await configService.getInstallmentOfferConfig("pack", "pack");
  assert.equal(effective.enabled, true);
  assert.equal(effective.options.length, 1);
  assert.equal(effective.options[0].amountCOP, 650000);
  assert.equal(effective.options[0].amountUSD, 160);
});

test("formatInstallmentDate formats Colombia end-of-day due dates without shifting day in other timezones", () => {
  // 2026-12-10 23:59:59.999 America/Bogota (UTC-5) = 2026-12-11T04:59:59.999Z
  const formatted = calc.formatInstallmentDate("2026-12-11T04:59:59.999Z");
  assert.match(formatted, /\b10\b/);
  assert.match(formatted, /dic/i);
  assert.match(formatted, /\b2026\b/);

  // 2026-12-20 23:59:59.999 America/Bogota (UTC-5) = 2026-12-21T04:59:59.999Z
  const formattedSecond = calc.formatInstallmentDate("2026-12-21T04:59:59.999Z");
  assert.match(formattedSecond, /\b20\b/);
  assert.match(formattedSecond, /dic/i);
  assert.match(formattedSecond, /\b2026\b/);
});

test("variable per-installment amounts work in offer config, checkout calculation and schedule generation", () => {
  // Aleyda's exact case: 9,000,000 COP in 11 installments (1x 3.5M + 1x 1M + 9x 500k)
  const aleydaAmounts = [
    3500000, 1000000, 500000, 500000, 500000, 500000, 500000, 500000, 500000, 500000, 500000,
  ];

  const normalized = calc.validateInstallmentConfigInput({
    itemType: "course",
    itemKey: "course-paola",
    enabled: true,
    intervalDays: 30,
    graceDays: 5,
    basePriceCOP: 9000000,
    basePriceUSD: 0,
    options: [
      {
        count: 11,
        amountCOP: 3500000,
        amountsCOP: aleydaAmounts,
        label: "Plan flexible 11 cuotas",
      },
    ],
  });

  assert.equal(normalized.options.length, 1);
  assert.equal(normalized.options[0].amountCOP, 3500000);
  assert.deepEqual(normalized.options[0].amountsCOP, aleydaAmounts);

  const available = calc.getAvailableInstallmentOptions(
    { enabled: true, intervalDays: 30, graceDays: 5, options: normalized.options },
    "COP",
    9000000
  );
  assert.equal(available.length, 1);
  assert.equal(available[0].installmentAmount, 3500000);
  assert.equal(available[0].totalAmount, 9000000);
  assert.equal(available[0].surchargeAmount, 0);
  assert.equal(available[0].hasVariableAmounts, true);
  assert.deepEqual(available[0].installmentAmounts, aleydaAmounts);

  const summary = calc.summarizeInstallmentAmounts(aleydaAmounts, (n) => `$${n}`);
  assert.equal(summary, "1 × $3500000 + 1 × $1000000 + 9 × $500000");

  const schedule = calc.buildInstallmentSchedule({
    count: 11,
    installmentAmount: 3500000,
    installmentAmounts: aleydaAmounts,
    intervalDays: 30,
    startedAt: new Date("2026-12-01T12:00:00.000Z"),
  });
  assert.equal(schedule.length, 11);
  assert.equal(schedule[0].amount, 3500000);
  assert.equal(schedule[0].status, "PAID");
  assert.equal(schedule[1].amount, 1000000);
  assert.equal(schedule[1].status, "PENDING");
  assert.equal(schedule[2].amount, 500000);
  assert.equal(schedule[10].amount, 500000);

  for (const basePriceCOP of [8999999, 9000001]) {
    assert.throws(
      () =>
        calc.validateInstallmentConfigInput({
          itemType: "course",
          itemKey: "course-paola",
          enabled: true,
          basePriceCOP,
          options: normalized.options,
        }),
      /debe coincidir con el precio al contado/
    );
    assert.deepEqual(calc.getAvailableInstallmentOptions(normalized, "COP", basePriceCOP), []);
    assert.match(
      calc.computeInstallmentPriceWarning(normalized, basePriceCOP, 0),
      /no coincide con el precio al contado/
    );
  }

  const usdConfig = calc.validateInstallmentConfigInput({
    itemType: "course",
    itemKey: "course-paola",
    enabled: true,
    basePriceUSD: 99.99,
    options: [{ count: 3, amountsUSD: [33.33, 33.33, 33.33] }],
  });
  assert.deepEqual(usdConfig.options[0].amountsUSD, [33.33, 33.33, 33.33]);
  assert.equal(calc.getAvailableInstallmentOptions(usdConfig, "USD", 99.99)[0].totalAmount, 99.99);
  assert.deepEqual(calc.getAvailableInstallmentOptions(usdConfig, "USD", 99.98), []);

  // Rejects mismatched length
  assert.throws(
    () =>
      calc.validateInstallmentConfigInput({
        itemType: "course",
        itemKey: "course-paola",
        enabled: true,
        basePriceCOP: 9000000,
        options: [{ count: 3, amountsCOP: [5000000, 4000000] }],
      }),
    /exactamente 3 importes/
  );
});

test("custom per-user plans support arbitrary counts, per-installment amounts and editing pending installments", async () => {
  const users = new Map([
    ["u_paola", { id: "u_paola", name: "Paola Zea", email: "paola@example.test", deletedAt: null }],
    [
      "u_deleted",
      { id: "u_deleted", name: "Baja", email: "baja@example.test", deletedAt: new Date() },
    ],
  ]);
  const plans = new Map();
  const installments = new Map();
  const entitlements = new Map();
  const auditLogs = [];
  let seq = 1;

  const prisma = {
    user: {
      findUnique: async ({ where }) => users.get(where.id) ?? null,
    },
    entitlement: {
      findFirst: async ({ where }) => {
        for (const ent of entitlements.values()) {
          if (
            ent.userId === where.userId &&
            ent.type === where.type &&
            ent.resourceId === where.resourceId &&
            !ent.revoked
          ) {
            return ent;
          }
        }
        return null;
      },
      create: async ({ data }) => {
        const ent = { id: `ent_${seq++}`, revoked: false, ...data };
        entitlements.set(ent.id, ent);
        return ent;
      },
      update: async ({ where, data }) => {
        const next = { ...entitlements.get(where.id), ...data };
        entitlements.set(where.id, next);
        return next;
      },
    },
    courseEnrollment: {
      upsert: async ({ create }) => ({ id: `enr_${seq++}`, ...create, suspendedAt: null }),
    },
    courseProgress: {
      upsert: async ({ create }) => ({ id: `prog_${seq++}`, ...create }),
    },
    order: {
      findFirst: async () => null,
    },
    installmentPlan: {
      findFirst: async ({ where }) => {
        for (const plan of plans.values()) {
          if (
            plan.userId === where.userId &&
            plan.itemId === where.itemId &&
            plan.orderType === where.orderType &&
            plan.status !== "CANCELLED"
          ) {
            return plan;
          }
        }
        return null;
      },
      create: async ({ data }) => {
        const planId = `cplan_${seq++}`;
        const rows = data.installments.create.map((inst) => {
          const row = {
            id: `cinst_${seq++}`,
            planId,
            orderId: null,
            paidAt: null,
            status: "PENDING",
            ...inst,
          };
          installments.set(row.id, row);
          return row;
        });
        const plan = {
          id: planId,
          ...data,
          createdAt: new Date("2026-12-01T12:00:00.000Z"),
          user: users.get(data.userId),
          installments: rows,
        };
        plans.set(planId, plan);
        return plan;
      },
      findUnique: async ({ where }) => {
        const plan = plans.get(where.id);
        if (!plan) {
          return null;
        }
        const rows = Array.from(installments.values())
          .filter((r) => r.planId === plan.id)
          .sort((a, b) => a.installmentNumber - b.installmentNumber);
        return { ...plan, user: users.get(plan.userId), installments: rows };
      },
      update: async ({ where, data }) => {
        const { installments: nestedInstallments, ...rest } = data;
        if (nestedInstallments?.create) {
          for (const inst of nestedInstallments.create) {
            const row = {
              id: `cinst_${seq++}`,
              planId: where.id,
              orderId: null,
              paidAt: null,
              status: "PENDING",
              ...inst,
            };
            installments.set(row.id, row);
          }
        }
        const next = { ...plans.get(where.id), ...rest };
        plans.set(where.id, next);
        const rows = Array.from(installments.values())
          .filter((r) => r.planId === next.id)
          .sort((a, b) => a.installmentNumber - b.installmentNumber);
        return { ...next, user: users.get(next.userId), installments: rows };
      },
    },
    installment: {
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const [id, row] of installments.entries()) {
          if (row.planId === where.planId && where.status.in.includes(row.status)) {
            installments.set(id, { ...row, ...data });
            count++;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        for (const [id, row] of installments.entries()) {
          if (
            row.planId === where.planId &&
            where.status.in.includes(row.status) &&
            row.orderId === null
          ) {
            installments.delete(id);
          }
        }
        return { count: 1 };
      },
      createMany: async ({ data }) => {
        for (const item of data) {
          const row = { id: `cinst_${seq++}`, orderId: null, paidAt: null, ...item };
          installments.set(row.id, row);
        }
        return { count: data.length };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        auditLogs.push(data);
        return data;
      },
    },
    $executeRaw: async () => 1,
    $transaction: async (fn) => fn(prisma),
  };

  const service = load("lib/services/installments.ts", {
    "@/lib/checkout/installments": calc,
    "@/lib/breb": { getBrebConfiguration: () => ({ enabled: true, simulation: true }) },
    "@/lib/order-access": { allowOrderInBrowser: async () => {} },
    "@/lib/paypal": {
      createPayPalOrder: async () => ({ success: false }),
      isPayPalConfigured: () => true,
    },
    "@/lib/prisma": { prisma },
    "@/sanity/lib/client": { client: { withConfig: () => ({ fetch: async () => null }) } },
    "@/lib/utils": { getAppUrl: () => "https://preview.energiaydivinidad.com" },
  });

  const resolveCatalogItem = async () => ({
    title: "Formación Avanzada de Canalización Profesional",
    priceCOP: 9000000,
    priceUSD: 0,
  });

  for (const amount of [8999999, 9000001]) {
    await assert.rejects(
      () =>
        service.createCustomInstallmentPlan({
          userId: "u_paola",
          itemType: "course",
          itemKey: "course_1",
          currency: "COP",
          installments: [{ amount, dueDate: "2026-12-05" }],
          actorId: "admin_1",
          actorEmail: "aleyda@example.test",
          resolveCatalogItem,
        }),
      /debe coincidir con el precio establecido/
    );
  }

  // Rejects soft-deleted user
  await assert.rejects(
    () =>
      service.createCustomInstallmentPlan({
        userId: "u_deleted",
        itemType: "course",
        itemKey: "course_1",
        currency: "COP",
        installments: [{ amount: 9000000, dueDate: "2026-12-05" }],
        actorId: "admin_1",
        actorEmail: "aleyda@example.test",
        resolveCatalogItem,
      }),
    /no encontrado o dado de baja/
  );

  // Creates Aleyda's exact 11-installment plan totaling 9,000,000 COP
  const created = await service.createCustomInstallmentPlan({
    userId: "u_paola",
    itemType: "course",
    itemKey: "course_1",
    currency: "COP",
    notes: "Acuerdo 8 meses personalizado",
    grantCourseAccess: true,
    installments: [
      { amount: 3500000, dueDate: "2026-12-05" },
      { amount: 1000000, dueDate: "2027-01-05" },
      { amount: 500000, dueDate: "2027-01-25" },
      { amount: 500000, dueDate: "2027-02-15" },
      { amount: 500000, dueDate: "2027-03-05" },
      { amount: 500000, dueDate: "2027-03-25" },
      { amount: 500000, dueDate: "2027-04-15" },
      { amount: 500000, dueDate: "2027-05-05" },
      { amount: 500000, dueDate: "2027-05-25" },
      { amount: 500000, dueDate: "2027-06-15" },
      { amount: 500000, dueDate: "2027-07-05" },
    ],
    actorId: "admin_1",
    actorEmail: "aleyda@example.test",
    resolveCatalogItem,
  });

  assert.equal(created.totalInstallments, 11);
  assert.equal(Number(created.totalAmount), 9000000);
  assert.equal(Number(created.installmentAmount), 3500000);
  assert.equal(created.personalized, true);
  assert.equal(created.revision, 0);
  assert.equal(created.installments.length, 11);
  assert.equal(Number(created.installments[0].amount), 3500000);
  assert.equal(Number(created.installments[1].amount), 1000000);
  assert.equal(Number(created.installments[10].amount), 500000);
  assert.ok(created.entitlementId, "Course access granted immediately");
  assert.equal(auditLogs[0].action, "create");

  // Duplicate active course plan for the same user/course is rejected (zero split-brain duplicates)
  await assert.rejects(
    () =>
      service.createCustomInstallmentPlan({
        userId: "u_paola",
        itemType: "course",
        itemKey: "course_1",
        currency: "COP",
        installments: [{ amount: 9000000, dueDate: "2026-12-05" }],
        actorId: "admin_1",
        actorEmail: "aleyda@example.test",
        resolveCatalogItem,
      }),
    /compra o plan anterior/
  );

  // Private course with 0 catalog price supports negotiated total via agreedTotal
  const privatePlan = await service.createCustomInstallmentPlan({
    userId: "u_paola",
    itemType: "course",
    itemKey: "academy.private-course-1",
    currency: "USD",
    agreedTotal: 250,
    installments: [
      { amount: 100, dueDate: "2026-12-10" },
      { amount: 150, dueDate: "2027-01-10" },
    ],
    actorId: "admin_1",
    actorEmail: "aleyda@example.test",
    resolveCatalogItem: async () => ({
      title: "Formación Privada VIP",
      priceCOP: 0,
      priceUSD: 0,
      visibility: "private",
    }),
  });
  assert.equal(privatePlan.personalized, true);
  assert.equal(Number(privatePlan.baseAmount), 0);
  assert.equal(Number(privatePlan.totalAmount), 250);

  // Simulate installment 1 paid, then edit remaining 10 installments into 2 larger payments
  const firstRow = created.installments[0];
  installments.set(firstRow.id, { ...firstRow, status: "PAID", paidAt: new Date() });
  plans.set(created.id, { ...plans.get(created.id), paidInstallments: 1 });

  for (const amount of [5499999, 5500001]) {
    await assert.rejects(
      () =>
        service.updatePlanPendingInstallments({
          planId: created.id,
          installments: [{ amount, dueDate: "2027-02-01" }],
          actorId: "admin_1",
          actorEmail: "aleyda@example.test",
        }),
      /debe coincidir con el total acordado/
    );
  }

  const updated = await service.updatePlanPendingInstallments({
    planId: created.id,
    installments: [
      { amount: 2500000, dueDate: "2027-02-01" },
      { amount: 3000000, dueDate: "2027-03-01" },
    ],
    notes: "Reprogramado a 2 pagos restantes",
    actorId: "admin_1",
    actorEmail: "aleyda@example.test",
  });

  assert.equal(updated.totalInstallments, 3);
  assert.equal(Number(updated.totalAmount), 9000000);
  assert.equal(updated.revision, 1);
  const activeUpdatedRows = updated.installments.filter((row) => row.status !== "CANCELLED");
  const cancelledUpdatedRows = updated.installments.filter((row) => row.status === "CANCELLED");
  assert.equal(cancelledUpdatedRows.length, 10, "Replaced pending rows are preserved as CANCELLED");
  assert.equal(activeUpdatedRows.length, 3);
  assert.equal(activeUpdatedRows[0].status, "PAID");
  assert.equal(Number(activeUpdatedRows[0].amount), 3500000);
  assert.equal(activeUpdatedRows[1].status, "PENDING");
  assert.equal(Number(activeUpdatedRows[1].amount), 2500000);
  assert.equal(Number(activeUpdatedRows[2].amount), 3000000);
  assert.equal(auditLogs[auditLogs.length - 1].action, "renegotiate");

  // Course agreements also support renegotiating the agreed total from the unified modal
  const renegotiated = await service.updatePlanPendingInstallments({
    planId: created.id,
    agreedTotal: 8000000,
    installments: [{ amount: 4500000, dueDate: "2027-02-15" }],
    notes: "Descuento aplicado en saldo restante",
    actorId: "admin_1",
    actorEmail: "aleyda@example.test",
  });
  assert.equal(Number(renegotiated.totalAmount), 8000000);
  assert.equal(renegotiated.revision, 2);
});

test("computeInstallmentPriceWarning alerts when Sanity price drops below stored equal-installment surcharge", () => {
  const warning = calc.computeInstallmentPriceWarning(
    {
      enabled: true,
      intervalDays: 30,
      graceDays: 5,
      options: [{ count: 3, amountCOP: 300000, amountUSD: 0, surchargePercent: 0 }],
    },
    800000,
    0
  );
  assert.match(warning || "", /precio al contado en COP bajó/i);
});

test("private courses are excluded from public checkout installment configs and rejected in saveInstallmentOfferConfig", async () => {
  const offerRows = [
    {
      itemType: "course",
      itemKey: "course-public-1",
      enabled: true,
      intervalDays: 30,
      graceDays: 5,
      optionsJson: [{ count: 2, amountCOP: 500000, amountUSD: 100 }],
    },
    {
      itemType: "course",
      itemKey: "academy.private-secret-id",
      enabled: true,
      intervalDays: 30,
      graceDays: 5,
      optionsJson: [{ count: 2, amountCOP: 500000, amountUSD: 100 }],
    },
  ];
  const prisma = {
    installmentOfferConfig: {
      findMany: async () => offerRows,
      findUnique: async () => null,
      upsert: async ({ create }) => ({ id: "cfg_1", updatedAt: new Date(), ...create }),
    },
    auditLog: { create: async () => ({}) },
  };
  const sanityClient = {
    withConfig: () => ({
      fetch: async (query, params) => {
        if (params?.id === "academy.private-secret-id") {
          return { title: "Privado", visibility: "private", price: 1000000, priceUSD: 200 };
        }
        if (query.includes('coalesce(visibility, "public") != "private"')) {
          return [{ _id: "course-public-1" }];
        }
        return [];
      },
    }),
  };

  const configService = load("lib/services/installment-config.ts", {
    "next/cache": { revalidatePath: () => {} },
    "@/lib/checkout/installments": calc,
    "@/lib/prisma": { prisma },
    "@/sanity/lib/client": { client: sanityClient },
  });

  const publicConfigs = await configService.getPublicCourseInstallmentOfferConfigs();
  assert.ok(publicConfigs["course-public-1"], "Public course config included");
  assert.equal(
    publicConfigs["academy.private-secret-id"],
    undefined,
    "Private course ID never leaks to public checkout"
  );

  await assert.rejects(
    () =>
      configService.saveInstallmentOfferConfig({
        itemType: "course",
        itemKey: "academy.private-secret-id",
        enabled: true,
        intervalDays: 30,
        graceDays: 5,
        options: [{ count: 2, amountCOP: 500000, amountUSD: 100 }],
        actorId: "admin_1",
        actorEmail: "aleyda@example.test",
      }),
    /formaciones privadas no usan cuotas generales/i
  );
});
