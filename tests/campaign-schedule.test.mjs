/* eslint-disable require-await -- Isolated asynchronous scheduler adapters. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const { resolveCampaignSchedule, campaignWallTime } = load("lib/campaign-schedule.ts");
const clock = new Date("2026-01-01T00:00Z");

test("campaign dates preserve the chosen zone and resolve the UTC instant", () => {
  const colombia = resolveCampaignSchedule(
    { localDateTime: "2026-11-28T10:30", timeZone: "America/Bogota" },
    clock
  );
  const spain = resolveCampaignSchedule(
    { localDateTime: "2026-11-28T10:30", timeZone: "Europe/Madrid" },
    clock
  );
  assert.equal(colombia.scheduledAt.toISOString(), "2026-11-28T15:30:00.000Z");
  assert.equal(spain.scheduledAt.toISOString(), "2026-11-28T09:30:00.000Z");
  assert.equal(campaignWallTime(colombia.scheduledAt, "America/Bogota"), "2026-11-28T10:30");
});

test("past, invalid, skipped and repeated local times cannot be scheduled", () => {
  const resolve = (localDateTime, timeZone = "Europe/Madrid") =>
    resolveCampaignSchedule({ localDateTime, timeZone }, clock);
  assert.throws(() => resolve("2026-03-29T02:30"), /no existe/);
  assert.throws(() => resolve("2026-10-25T02:30"), /se repite/);
  assert.throws(() => resolve("2026-02-30T10:30"), /no es válida/);
  assert.throws(() => resolve("2026-11-28T07:30", "Not/AZone"), /IANA/);
  assert.throws(() => resolve("2025-12-31T22:30"), /futuras/);
});

test("Preview scheduler protects all requests and its readiness check never dispatches", async (t) => {
  const keys = ["VERCEL_ENV", "VERCEL_GIT_COMMIT_REF", "CRON_SECRET"];
  const before = new Map(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of before) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });
  Object.assign(process.env, {
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "preview",
    CRON_SECRET: "test-fixture-auth",
  });
  let safe = true;
  let dispatches = 0;
  const batchSizes = [25, 25, 20];
  const route = load("app/api/cron/process-scheduled-campaigns/route.ts", {
    "next/server": { NextResponse: { json: Response.json } },
    "@/scripts/local-database-safety.mjs": {
      assertLocalDatabaseSafety: () => {
        if (!safe) {
          throw new Error("wrong DB");
        }
      },
    },
    "@/lib/services/email-campaigns": {
      processEmailCampaignBatch: async () => ({ processed: batchSizes[dispatches++] ?? 0 }),
    },
  });
  const invocation = (auth) =>
    new Request("https://preview.example.test/cron", {
      headers: auth ? { authorization: auth } : {},
    });
  assert.equal((await route.POST(invocation())).status, 403);
  assert.equal((await route.POST(invocation("Bearer wrong"))).status, 403);
  const authorized = invocation("Bearer test-fixture-auth");
  assert.deepEqual(await route.GET(authorized).json(), { ok: true, preview: true, dryRun: true });
  assert.equal(dispatches, 0);
  safe = false;
  assert.equal((await route.POST(authorized)).status, 503);
  safe = true;
  process.env.VERCEL_ENV = "production";
  assert.equal((await route.POST(authorized)).status, 403);
  process.env.VERCEL_ENV = "preview";
  assert.deepEqual(await (await route.POST(authorized)).json(), { ok: true, processed: 70 });
  assert.equal(dispatches, 4);
});
