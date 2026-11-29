/* eslint-disable require-await -- Isolated Prisma and auth test doubles. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const userNames = load("lib/user-names.ts");

test("user name helpers normalize spaces, validate bounds and reject control chars", () => {
  assert.equal(userNames.normalizeUserName("  María   José  Pérez "), "María José Pérez");
  assert.equal(userNames.isValidUserName("María José"), true);
  assert.equal(userNames.isValidUserName("   "), false);
  assert.equal(userNames.isValidUserName("Ana\nPérez"), false);
  assert.equal(userNames.isValidUserName("a".repeat(161)), false);
  assert.equal(userNames.composeUserFullName(" Ana  ", " De la Cruz "), "Ana De la Cruz");
  assert.equal(userNames.composeUserFullName("Ana", "   "), null);
  assert.equal(userNames.hasMissingUserName(null), true);
  assert.equal(userNames.hasMissingUserName("   "), true);
  assert.equal(userNames.hasMissingUserName("Laura Gómez"), false);
});

test("PATCH /api/admin/users/[id] enforces admin auth, validates name and writes audit log", async () => {
  let session = null;
  const users = new Map([
    ["admin_1", { id: "admin_1", role: "ADMIN", email: "admin@example.test", name: "Aleyda" }],
    ["user_1", { id: "user_1", role: "USER", email: "student@example.test", name: null }],
  ]);
  const auditLogs = [];

  const prisma = {
    user: {
      findUnique: async ({ where }) => users.get(where.id) ?? null,
      update: async ({ where, data }) => {
        const existing = users.get(where.id);
        const updated = { ...existing, ...data, updatedAt: new Date("2026-11-29T19:00:00.000Z") };
        users.set(where.id, updated);
        return updated;
      },
    },
    auditLog: {
      create: async ({ data }) => {
        auditLogs.push(data);
        return { id: `log_${auditLogs.length}`, ...data };
      },
    },
    $transaction: async (ops) => Promise.all(ops),
  };

  const { PATCH } = load("app/api/admin/users/[id]/route.ts", {
    "@/lib/auth": { auth: async () => session },
    "@/lib/prisma": { prisma },
    "@/lib/services/user-deletion": {
      deleteUserSafely: async () => {
        throw new Error("not used");
      },
      UserDeletionError: class extends Error {},
    },
    "@/lib/user-names": userNames,
  });

  const makeReq = (body) =>
    new Request("http://localhost/api/admin/users/user_1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  // Unauthenticated rejected
  const unauthRes = await PATCH(makeReq({ name: "Camila Ruiz" }), {
    params: Promise.resolve({ id: "user_1" }),
  });
  assert.equal(unauthRes.status, 401);

  // Non-admin rejected
  session = { user: { id: "user_1", email: "student@example.test" } };
  const nonAdminRes = await PATCH(makeReq({ name: "Camila Ruiz" }), {
    params: Promise.resolve({ id: "user_1" }),
  });
  assert.equal(nonAdminRes.status, 401);

  // Admin with invalid name rejected
  session = { user: { id: "admin_1", email: "admin@example.test" } };
  const blankRes = await PATCH(makeReq({ name: "   " }), {
    params: Promise.resolve({ id: "user_1" }),
  });
  assert.equal(blankRes.status, 400);

  // Admin updates missing name
  const okRes = await PATCH(makeReq({ name: "  Camila   Ruiz " }), {
    params: Promise.resolve({ id: "user_1" }),
  });
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(okJson.user.name, "Camila Ruiz");
  assert.equal(users.get("user_1").name, "Camila Ruiz");
  assert.equal(auditLogs.length, 1);
  assert.equal(auditLogs[0].action, "profile_update");
  assert.deepEqual(auditLogs[0].before, { name: null });
  assert.deepEqual(auditLogs[0].after, { name: "Camila Ruiz" });

  // Same name is idempotent and does not duplicate audit log
  const sameRes = await PATCH(makeReq({ name: "Camila Ruiz" }), {
    params: Promise.resolve({ id: "user_1" }),
  });
  assert.equal(sameRes.status, 200);
  const sameJson = await sameRes.json();
  assert.equal(sameJson.unchanged, true);
  assert.equal(auditLogs.length, 1);

  // Unknown user returns 404
  const notFoundRes = await PATCH(makeReq({ name: "Otra Persona" }), {
    params: Promise.resolve({ id: "missing_99" }),
  });
  assert.equal(notFoundRes.status, 404);
});

test("GET /api/admin/users supports missingName, role and search filters together", async () => {
  const captured = [];
  const prisma = {
    user: {
      findUnique: async () => ({ role: "ADMIN" }),
      findMany: async (args) => {
        captured.push(args);
        return [
          {
            id: "u_no_name",
            name: null,
            email: "echag@example.test",
            image: null,
            role: "USER",
            createdAt: new Date("2026-11-20T00:00:00.000Z"),
            _count: { orders: 1, bookings: 0, subscriptions: 0 },
          },
        ];
      },
      count: async () => 1,
    },
    subscription: {
      findMany: async () => [],
    },
  };

  const { GET } = load("app/api/admin/users/route.ts", {
    "@/lib/auth": { auth: async () => ({ user: { id: "admin_1" } }) },
    "@/lib/prisma": { prisma },
  });

  const res = await GET(
    new Request("http://localhost/api/admin/users?missingName=true&role=USER&q=echag")
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.total, 1);
  assert.equal(data.users[0].email, "echag@example.test");
  assert.equal(captured[0].where.AND.length, 4);
  assert.deepEqual(captured[0].where.AND[0], { deletedAt: null });
  assert.deepEqual(captured[0].where.AND[2], { OR: [{ name: null }, { name: "" }] });
});

test("POST /api/auth/set-password requires and saves name when missing, preserves existing name", async () => {
  const usersByEmail = new Map([
    [
      "sin-nombre@example.test",
      { id: "u_1", email: "sin-nombre@example.test", name: null, password: null },
    ],
    [
      "con-nombre@example.test",
      { id: "u_2", email: "con-nombre@example.test", name: "Sofía Castro", password: null },
    ],
  ]);
  const tokens = new Map([
    [
      "tok_no_name",
      {
        identifier: "sin-nombre@example.test",
        token: "tok_no_name",
        expires: new Date(Date.now() + 60_000),
      },
    ],
    [
      "tok_with_name",
      {
        identifier: "con-nombre@example.test",
        token: "tok_with_name",
        expires: new Date(Date.now() + 60_000),
      },
    ],
  ]);

  const prisma = {
    verificationToken: {
      findFirst: async ({ where }) => tokens.get(where.token) ?? null,
      delete: async ({ where }) => {
        tokens.delete(where.identifier_token.token);
      },
    },
    user: {
      findUnique: async ({ where }) => usersByEmail.get(where.email) ?? null,
      update: async ({ where, data }) => {
        for (const [email, u] of usersByEmail.entries()) {
          if (u.id === where.id) {
            const next = { ...u, ...data };
            usersByEmail.set(email, next);
            return next;
          }
        }
        return null;
      },
    },
  };

  const { POST } = load("app/api/auth/set-password/route.ts", {
    "@/lib/prisma": { prisma },
    "@/lib/user-names": userNames,
    bcryptjs: {
      default: { hash: async (pw) => `hashed:${pw}` },
      hash: async (pw) => `hashed:${pw}`,
    },
  });

  // Missing name rejected when user has no name
  const missingNameRes = await POST(
    new Request("http://localhost/api/auth/set-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "tok_no_name", password: "Password123!" }),
    })
  );
  assert.equal(missingNameRes.status, 400);

  // Providing firstName + lastName succeeds and saves composed name
  const savedNameRes = await POST(
    new Request("http://localhost/api/auth/set-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: "tok_no_name",
        password: "Password123!",
        firstName: " Elena ",
        lastName: " Morales ",
      }),
    })
  );
  assert.equal(savedNameRes.status, 200);
  assert.equal(usersByEmail.get("sin-nombre@example.test").name, "Elena Morales");

  // User who already has a name can reset password without resending name
  const existingNameRes = await POST(
    new Request("http://localhost/api/auth/set-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "tok_with_name", password: "Password123!" }),
    })
  );
  assert.equal(existingNameRes.status, 200);
  assert.equal(usersByEmail.get("con-nombre@example.test").name, "Sofía Castro");
});
