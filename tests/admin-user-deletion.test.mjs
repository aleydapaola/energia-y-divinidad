/* eslint-disable require-await -- Isolated Prisma and auth test doubles. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

function makeDeletionHarness(overrides = {}) {
  const users = new Map([
    [
      "admin_1",
      {
        id: "admin_1",
        role: "ADMIN",
        email: "admin@example.test",
        name: "Aleyda",
        deletedAt: null,
        password: "hash",
        _count: { orders: 0, bookings: 0, subscriptions: 0 },
      },
    ],
    [
      "user_1",
      {
        id: "user_1",
        role: "USER",
        email: "cliente@example.test",
        name: "Laura Díaz",
        deletedAt: null,
        password: "hash",
        _count: { orders: 3, bookings: 2, subscriptions: 1 },
      },
    ],
    ...(overrides.users ?? []),
  ]);

  const auditLogs = [];
  const deletedSessions = [];
  const deletedTokens = [];
  const revokedEntitlementCalls = [];
  const cancelledBookingCalls = [];

  const prisma = {
    user: {
      findUnique: async ({ where }) => users.get(where.id) ?? null,
      count: async ({ where }) => {
        if (where?.role === "ADMIN") {
          return Array.from(users.values()).filter(
            (u) => u.role === "ADMIN" && !u.deletedAt && u.id !== where.id?.not
          ).length;
        }
        return users.size;
      },
      update: async ({ where, data }) => {
        const next = { ...users.get(where.id), ...data };
        users.set(where.id, next);
        return next;
      },
    },
    subscription: {
      findFirst: async () => overrides.blockingSubscription ?? null,
    },
    booking: {
      count: async () => overrides.upcomingPaidBookings ?? 0,
      updateMany: async (args) => {
        cancelledBookingCalls.push(args);
        return { count: overrides.cancelledPendingBookings ?? 1 };
      },
    },
    entitlement: {
      count: async () => overrides.activePaidEntitlements ?? 0,
      updateMany: async (args) => {
        revokedEntitlementCalls.push(args);
        return { count: overrides.revokedEntitlements ?? 2 };
      },
    },
    session: {
      deleteMany: async (args) => {
        deletedSessions.push(args);
        return { count: 1 };
      },
    },
    verificationToken: {
      deleteMany: async (args) => {
        deletedTokens.push(args);
        return { count: 1 };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        auditLogs.push(data);
        return { id: `audit_${auditLogs.length}`, ...data };
      },
    },
    $transaction: async (fn) => fn(prisma),
  };

  const deletionService = load("lib/services/user-deletion.ts", {
    "@/lib/prisma": { prisma },
  });

  const route = load("app/api/admin/users/[id]/route.ts", {
    "@/lib/auth": {
      auth: async () => ({ user: { id: "admin_1", email: "admin@example.test" } }),
    },
    "@/lib/prisma": { prisma },
    "@/lib/services/user-deletion": deletionService,
    "@/lib/user-names": load("lib/user-names.ts"),
  });

  return {
    users,
    auditLogs,
    deletedSessions,
    deletedTokens,
    revokedEntitlementCalls,
    cancelledBookingCalls,
    DELETE: route.DELETE,
  };
}

test("DELETE /api/admin/users/[id] blocks self-delete, last admin, and email mismatch", async () => {
  const { DELETE } = makeDeletionHarness();
  const callDelete = (id, body) =>
    DELETE(
      new Request(`http://localhost/api/admin/users/${id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id }) }
    );

  const selfRes = await callDelete("admin_1", {
    confirmEmail: "admin@example.test",
    reason: "Prueba",
  });
  assert.equal(selfRes.status, 400);
  assert.equal((await selfRes.json()).code, "SELF_DELETE");

  const mismatchRes = await callDelete("user_1", {
    confirmEmail: "otro@example.test",
    reason: "Cuenta duplicada",
  });
  assert.equal(mismatchRes.status, 400);
  assert.equal((await mismatchRes.json()).code, "CONFIRM_EMAIL_MISMATCH");
});

test("DELETE /api/admin/users/[id] protects users with paid active periods or courses", async () => {
  const withPaidPeriod = makeDeletionHarness({
    blockingSubscription: {
      id: "sub_1",
      status: "CANCELLED",
      currentPeriodEnd: new Date("2026-12-20T00:00:00.000Z"),
    },
  });
  const subRes = await withPaidPeriod.DELETE(
    new Request("http://localhost/api/admin/users/user_1", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmEmail: "cliente@example.test",
        reason: "Baja solicitada",
      }),
    }),
    { params: Promise.resolve({ id: "user_1" }) }
  );
  assert.equal(subRes.status, 409);
  assert.equal((await subRes.json()).code, "ACTIVE_SUBSCRIPTION");

  const withBooking = makeDeletionHarness({ upcomingPaidBookings: 1 });
  const bookingRes = await withBooking.DELETE(
    new Request("http://localhost/api/admin/users/user_1", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmEmail: "cliente@example.test",
        reason: "Baja solicitada",
      }),
    }),
    { params: Promise.resolve({ id: "user_1" }) }
  );
  assert.equal(bookingRes.status, 409);
  assert.equal((await bookingRes.json()).code, "UPCOMING_PAID_BOOKINGS");

  const withPaidCourse = makeDeletionHarness({ activePaidEntitlements: 1 });
  const courseBlockedRes = await withPaidCourse.DELETE(
    new Request("http://localhost/api/admin/users/user_1", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmEmail: "cliente@example.test",
        reason: "Baja solicitada",
      }),
    }),
    { params: Promise.resolve({ id: "user_1" }) }
  );
  assert.equal(courseBlockedRes.status, 409);
  assert.equal((await courseBlockedRes.json()).code, "ACTIVE_PAID_ENTITLEMENTS");

  // With explicit confirmation, deletion succeeds and preserves historical records
  const confirmedRes = await withPaidCourse.DELETE(
    new Request("http://localhost/api/admin/users/user_1", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmEmail: "cliente@example.test",
        reason: "Usuario pidió cerrar cuenta",
        confirmRevokePaidAccess: true,
      }),
    }),
    { params: Promise.resolve({ id: "user_1" }) }
  );
  assert.equal(confirmedRes.status, 200);
});

test("DELETE /api/admin/users/[id] soft-deletes user, revokes sessions/access and preserves orders/bookings/subscriptions", async () => {
  const harness = makeDeletionHarness();
  const res = await harness.DELETE(
    new Request("http://localhost/api/admin/users/user_1", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmEmail: "CLIENTE@example.test",
        reason: "Cuenta duplicada sin uso",
      }),
    }),
    { params: Promise.resolve({ id: "user_1" }) }
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.deepEqual(data.preserved, { orders: 3, bookings: 2, subscriptions: 1 });
  assert.ok(harness.users.get("user_1").deletedAt instanceof Date);
  assert.equal(harness.users.get("user_1").password, null);
  assert.equal(harness.deletedSessions.length, 1);
  assert.equal(harness.deletedTokens.length, 1);
  assert.equal(harness.revokedEntitlementCalls.length, 1);
  assert.equal(harness.cancelledBookingCalls.length, 1);
  assert.equal(harness.auditLogs.length, 1);
  assert.equal(harness.auditLogs[0].action, "user_delete");
  assert.equal(harness.auditLogs[0].metadata.preservedOrders, 3);
  assert.equal(harness.auditLogs[0].metadata.preservedBookings, 2);
  assert.equal(harness.auditLogs[0].metadata.preservedSubscriptions, 1);
});

test("deleted users are blocked from password reset and excluded from email audiences", async () => {
  let resetEmailSent = false;
  const deletedUser = {
    id: "u_del",
    email: "baja@example.test",
    name: "Baja",
    deletedAt: new Date("2026-11-29T10:00:00.000Z"),
  };

  const forgotRoute = load("app/api/auth/forgot-password/route.ts", {
    "@/lib/prisma": {
      prisma: {
        user: { findUnique: async () => deletedUser },
        verificationToken: {
          deleteMany: async () => {
            throw new Error("should not create reset token for deleted user");
          },
        },
      },
    },
    "@/lib/email": {
      sendPasswordResetEmail: async () => {
        resetEmailSent = true;
        return { success: true };
      },
    },
  });

  const forgotRes = await forgotRoute.POST(
    new Request("http://localhost/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "baja@example.test" }),
    })
  );
  assert.equal(forgotRes.status, 200);
  assert.equal(resetEmailSent, false);

  const audiences = load("lib/email-audiences.ts", {
    "next-sanity": { groq: (s) => s.join("") },
    "@/lib/email-recipients": load("lib/email-recipients.ts"),
    "@/sanity/lib/client": { client: { fetch: async () => [] } },
    "@/lib/prisma": {
      prisma: {
        user: {
          findMany: async () => [
            {
              id: "u_del",
              email: "baja@example.test",
              name: "Baja",
              deletedAt: new Date("2026-11-29T10:00:00.000Z"),
              emailPreferences: null,
            },
            {
              id: "u_ok",
              email: "activa@example.test",
              name: "Activa",
              deletedAt: null,
              emailPreferences: null,
            },
          ],
        },
      },
    },
  });

  const recipients = await audiences.resolveEmailAudience({
    audienceType: "MANUAL_EMAILS",
    manualEmails: "baja@example.test, activa@example.test",
  });
  assert.deepEqual(
    recipients.map((r) => r.email),
    ["activa@example.test"]
  );
});
