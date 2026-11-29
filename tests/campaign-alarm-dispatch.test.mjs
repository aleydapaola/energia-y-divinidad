/* eslint-disable require-await -- Isolated campaign and alarm adapters. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

import {
  assertCampaignWorkerDatabase,
  campaignDispatchAllowed,
  campaignSchedulerOrigin,
} from "../scripts/campaign-scheduler-environment.mjs";
import { checkPreviewCampaignScheduler } from "../scripts/check-preview-campaign-scheduler.mjs";
import { checkProductionCampaignScheduler } from "../scripts/check-production-campaign-scheduler.mjs";
import { loadMembership as load } from "./helpers/membership-loader.mjs";

test("only the configured Preview Worker can acknowledge campaign scheduling", async (t) => {
  const { armCampaignAlarm, CampaignAlarmUnavailable } = load("lib/campaign-alarm.ts");
  const config = {
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "preview",
    CAMPAIGN_SCHEDULER_URL: "https://eyd-communications-preview-scheduler.contacto-a85.workers.dev",
    CAMPAIGN_SCHEDULER_TOKEN: "a-synthetic-token-at-least-32-characters",
  };
  const previous = Object.fromEntries(Object.keys(config).map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });
  Object.assign(process.env, config);

  const alarm = { campaignId: "campaign-test", revision: 2, scheduledAt: 1_800_000_000_000 };
  let status = 202;
  let response = alarm;
  const request = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.href, `${config.CAMPAIGN_SCHEDULER_URL}/alarms`);
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, `Bearer ${config.CAMPAIGN_SCHEDULER_TOKEN}`);
    assert.deepEqual(JSON.parse(options.body), alarm);
    return Response.json(response, { status });
  });

  await armCampaignAlarm(alarm);
  status = 503;
  await assert.rejects(armCampaignAlarm(alarm), CampaignAlarmUnavailable);
  status = 202;
  response = { ...alarm, revision: 1 };
  await assert.rejects(armCampaignAlarm(alarm), CampaignAlarmUnavailable);
  process.env.CAMPAIGN_SCHEDULER_URL = "https://third-party.example.test/";
  await assert.rejects(armCampaignAlarm(alarm), CampaignAlarmUnavailable);
  process.env.VERCEL_ENV = "production";
  process.env.CAMPAIGN_SCHEDULER_URL = config.CAMPAIGN_SCHEDULER_URL;
  await assert.rejects(armCampaignAlarm(alarm), CampaignAlarmUnavailable);
  assert.equal(request.mock.callCount(), 3);
});

test("Production requires explicit activation and only its assigned Worker and Neon role", () => {
  const previewHost = "ep-still-star-agi8b3ka.c-2.eu-central-1.aws.neon.tech";
  const productionHost = "ep-production-fixture.c-2.eu-central-1.aws.neon.tech";
  const previewWorker = "https://eyd-communications-preview-scheduler.contacto-a85.workers.dev";
  const productionWorker =
    "https://eyd-communications-production-scheduler.contacto-a85.workers.dev";
  const db = (host, role = "eyd_production_campaign_worker") =>
    `postgresql://${role}:synthetic@${host}/neondb?sslmode=require`;
  const app = {
    VERCEL: "1",
    VERCEL_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main",
    CAMPAIGN_DISPATCH_ENABLED: "true",
    CAMPAIGN_PRODUCTION_DATABASE_HOST: productionHost,
    CAMPAIGN_SCHEDULER_URL: productionWorker,
    DATABASE_URL: db(productionHost, "fixture-app"),
  };
  assert.equal(campaignSchedulerOrigin(app), productionWorker);
  assert.equal(
    campaignSchedulerOrigin({ ...app, CAMPAIGN_SCHEDULER_URL: previewWorker }),
    undefined
  );
  assert.equal(campaignSchedulerOrigin({ ...app, CAMPAIGN_DISPATCH_ENABLED: "false" }), undefined);
  assert.equal(campaignSchedulerOrigin({ ...app, VERCEL_GIT_COMMIT_REF: "preview" }), undefined);
  assert.equal(campaignSchedulerOrigin({ ...app, DATABASE_URL: db(previewHost) }), undefined);
  assert.equal(campaignDispatchAllowed({ ...app, DIRECT_URL: db(previewHost) }), false);
  const preview = { ...app, VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "preview" };
  assert.equal(campaignSchedulerOrigin(preview), undefined);
  assert.equal(
    campaignSchedulerOrigin({ ...preview, CAMPAIGN_SCHEDULER_URL: previewWorker }),
    previewWorker
  );

  const worker = {
    ...app,
    VERCEL: undefined,
    VERCEL_GIT_COMMIT_REF: undefined,
    CAMPAIGN_WORKER_ENV: "production",
    EMAIL_DELIVERY_MODE: "production",
    DATABASE_URL: db(productionHost),
  };
  assert.doesNotThrow(() => assertCampaignWorkerDatabase(worker));
  const stopped = { ...worker, CAMPAIGN_DISPATCH_ENABLED: "false" };
  assert.equal(
    assertCampaignWorkerDatabase(stopped, { forReadiness: true }),
    "eyd_production_campaign_worker"
  );
  assert.throws(() => assertCampaignWorkerDatabase(stopped), /no verificado/);
  assert.throws(
    () => assertCampaignWorkerDatabase(worker, { forReadiness: true }),
    /no verificado/
  );
  assert.throws(
    () =>
      assertCampaignWorkerDatabase(
        { ...stopped, DATABASE_URL: db(previewHost) },
        { forReadiness: true }
      ),
    /no corresponde/
  );
  assert.throws(
    () =>
      assertCampaignWorkerDatabase(
        { ...stopped, DATABASE_URL: app.DATABASE_URL },
        { forReadiness: true }
      ),
    /rol limitado/
  );
  assert.throws(
    () => assertCampaignWorkerDatabase({ ...worker, DATABASE_URL: app.DATABASE_URL }),
    /rol limitado/
  );
  assert.throws(
    () => assertCampaignWorkerDatabase({ ...worker, PREVIEW_EMAIL_RECIPIENT: "test@example.test" }),
    /no verificado/
  );
  assert.throws(
    () => assertCampaignWorkerDatabase({ ...worker, CAMPAIGN_WORKER_ENV: "preview" }),
    /no verificado/
  );
  assert.throws(
    () =>
      assertCampaignWorkerDatabase({
        ...worker,
        CAMPAIGN_PRODUCTION_DATABASE_HOST: previewHost,
        DATABASE_URL: db(previewHost),
      }),
    /Falta verificar el servidor/
  );
  assert.throws(
    () =>
      assertCampaignWorkerDatabase({
        ...worker,
        DATABASE_URL: db(productionHost) + "&hostaddr=192.0.2.1",
      }),
    /no corresponde/
  );
});

test("a reschedule requires a confirmed alarm before committing the new revision", async () => {
  const { CampaignAlarmUnavailable } = load("lib/campaign-alarm.ts");
  const scheduledAt = new Date(Date.now() + 60_000);
  const initial = { id: "campaign", status: "SCHEDULED", scheduleRevision: 0 };
  let saved = initial;
  let canArm = false;
  const prisma = {
    $transaction: async (run) => {
      let pending = { ...saved };
      await run({
        $queryRaw: async () => [pending],
        emailCampaign: {
          update: async ({ data }) => {
            pending = { ...data, scheduleRevision: pending.scheduleRevision + 1 };
          },
        },
        emailCampaignRecipient: { count: async () => 0, updateMany: async () => {} },
      });
      saved = pending;
    },
  };
  const { changeCampaignSchedule } = load("lib/services/campaign-schedule.ts", {
    "@/lib/prisma": { prisma },
    "@/lib/campaign-alarm": {
      armCampaignAlarm: async (alarm) => {
        assert.equal(saved, initial);
        assert.deepEqual(alarm, { campaignId: "campaign", revision: 1, scheduledAt: +scheduledAt });
        if (!canArm) {
          throw new CampaignAlarmUnavailable();
        }
      },
    },
  });
  const command = { action: "reschedule", schedule: { scheduledAt, timeZone: "America/Bogota" } };
  await assert.rejects(changeCampaignSchedule("campaign", 0, command), CampaignAlarmUnavailable);
  assert.equal(saved, initial);
  canArm = true;
  await changeCampaignSchedule("campaign", 0, command);
  assert.equal(saved.scheduleRevision, 1);
  assert.equal(saved.scheduledAt, scheduledAt);
});

test("the Vercel batch cannot claim scheduled Production campaigns", async (t) => {
  const previousEnvironment = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "production";
  t.after(() => {
    if (previousEnvironment === undefined) {
      delete process.env.VERCEL_ENV;
    } else {
      process.env.VERCEL_ENV = previousEnvironment;
    }
  });
  const filters = [];
  let enabled = false;
  const { processEmailCampaignBatch } = load("lib/services/email-campaigns.ts", {
    "@/lib/campaign-alarm": {},
    "@/lib/campaign-content": {},
    "@/lib/email": {},
    "@/lib/email-audiences": {},
    "@/lib/resend-webhook": load("lib/resend-webhook.ts"),
    "@/lib/prisma": {
      prisma: {
        emailCampaign: {
          findFirst: async ({ where }) => {
            filters.push(where);
            return null;
          },
        },
      },
    },
    "@/lib/services/campaign-consent": {},
    "@/lib/services/campaign-drive": {},
    "@/lib/services/campaign-queue": { availableRecipient: () => ({ status: "QUEUED" }) },
    "@/lib/services/campaign-schedule": {
      dueCampaign: () => ({}),
      reconcileCancelledCampaigns: async () => {},
    },
    "@/scripts/campaign-scheduler-environment.mjs": { campaignDispatchAllowed: () => enabled },
  });
  await processEmailCampaignBatch();
  assert.deepEqual(filters, []);
  enabled = true;
  await processEmailCampaignBatch();
  await processEmailCampaignBatch(undefined, "immediate");
  await processEmailCampaignBatch(10, "scheduled", 2);
  assert.equal(filters[0].scheduledAt, null);
  assert.equal(filters[1].scheduledAt, null);
  assert.equal(filters[2].scheduleRevision, 2);
  assert.ok(filters[2].scheduledAt.lte instanceof Date);
});

test("an alarm ignores stale revisions and rearms unfinished work at its next eligible time", async (t) => {
  const now = 1_800_000_000_000;
  t.mock.timers.enable({ apis: ["Date"], now });
  const alarm = { campaignId: "campaign", revision: 2, scheduledAt: now - 500 };
  let campaign = null;
  let nextAttempt = null;
  const calls = [];
  const { processCampaignAlarm } = load("lib/services/campaign-alarm-dispatch.ts", {
    "@/lib/prisma": {
      prisma: {
        emailCampaign: { findUnique: async () => campaign },
        emailCampaignRecipient: { findFirst: async () => nextAttempt },
      },
    },
    "@/lib/services/campaign-queue": {
      finishCampaignQueue: async (id, revision) => calls.push(["finish", id, revision]),
    },
    "@/lib/services/campaign-schedule": {
      dispatchableCampaignStatuses: ["SCHEDULED", "SENDING"],
      reconcileCancelledCampaigns: async (_date, id) => calls.push(["cancelled", id]),
    },
    "@/lib/services/email-campaigns": {
      processEmailCampaignBatch: async (...args) => calls.push(["batch", ...args]),
    },
  });
  assert.equal(await processCampaignAlarm({ ...alarm, scheduledAt: now + 1000 }), now + 1000);
  assert.equal(await processCampaignAlarm(alarm), now + 3000);
  campaign = { status: "SCHEDULED", scheduleRevision: 3, scheduledAt: new Date(alarm.scheduledAt) };
  assert.equal(await processCampaignAlarm(alarm), null);
  campaign.scheduleRevision = 2;
  campaign.scheduledAt = new Date(alarm.scheduledAt - 1000);
  assert.equal(await processCampaignAlarm(alarm), null);
  assert.deepEqual(calls, []);

  campaign.scheduledAt = new Date(alarm.scheduledAt);
  nextAttempt = { nextAttemptAt: null };
  assert.equal(await processCampaignAlarm(alarm), now + 250);
  nextAttempt = { nextAttemptAt: new Date(now + 60_000) };
  assert.equal(await processCampaignAlarm(alarm), now + 60_000);
  campaign.status = "CANCELLED";
  nextAttempt = null;
  assert.equal(await processCampaignAlarm(alarm), null);
  assert.deepEqual(calls, [
    ["batch", 10, "campaign", 2],
    ["batch", 10, "campaign", 2],
    ["cancelled", "campaign"],
    ["finish", "campaign", 2],
  ]);
});

test("build-time Preview scheduler probe verifies auth with {} and never blocks builds", async () => {
  const workerUrl = "https://eyd-communications-preview-scheduler.contacto-a85.workers.dev";
  const token = "synthetic-preview-probe-token-at-least-32-chars";
  const previewEnv = {
    VERCEL: "1",
    VERCEL_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "preview",
    CAMPAIGN_SCHEDULER_URL: workerUrl,
    CAMPAIGN_SCHEDULER_TOKEN: token,
  };
  const logs = [];
  const warnings = [];
  let fetchCalls = 0;

  assert.equal(
    await checkPreviewCampaignScheduler(
      { ...previewEnv, VERCEL_ENV: "production" },
      {
        fetchImpl: async () => {
          fetchCalls++;
          return new Response(null, { status: 400 });
        },
        log: (msg) => logs.push(msg),
        warn: (msg) => warnings.push(msg),
      }
    ),
    "skipped"
  );
  assert.equal(
    await checkPreviewCampaignScheduler(
      { ...previewEnv, CAMPAIGN_SCHEDULER_URL: "https://other.example.test" },
      {
        fetchImpl: async () => {
          fetchCalls++;
          return new Response(null, { status: 400 });
        },
        log: (msg) => logs.push(msg),
        warn: (msg) => warnings.push(msg),
      }
    ),
    "misconfigured"
  );
  assert.equal(fetchCalls, 0);

  let nextResult = () => new Response(null, { status: 400 });
  const fakeFetch = async (url, options) => {
    fetchCalls++;
    assert.equal(url.href, `${workerUrl}/alarms`);
    assert.equal(options.method, "POST");
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.equal(options.body, "{}");
    assert.equal(options.redirect, "error");
    return nextResult();
  };

  assert.equal(
    await checkPreviewCampaignScheduler(previewEnv, {
      fetchImpl: fakeFetch,
      log: (msg) => logs.push(msg),
      warn: (msg) => warnings.push(msg),
    }),
    "verified"
  );
  nextResult = () => new Response(null, { status: 401 });
  assert.equal(
    await checkPreviewCampaignScheduler(previewEnv, {
      fetchImpl: fakeFetch,
      log: (msg) => logs.push(msg),
      warn: (msg) => warnings.push(msg),
    }),
    "unexpected-status"
  );
  nextResult = () => {
    throw new Error("timeout");
  };
  assert.equal(
    await checkPreviewCampaignScheduler(previewEnv, {
      fetchImpl: fakeFetch,
      log: (msg) => logs.push(msg),
      warn: (msg) => warnings.push(msg),
    }),
    "unreachable"
  );

  assert.equal(fetchCalls, 3);
  assert.deepEqual(logs, [
    "Preview scheduler probe: authentication verified. No alarm was registered.",
  ]);
  assert.deepEqual(warnings, [
    "Preview scheduler probe: missing or unexpected configuration.",
    "Preview scheduler probe: unexpected HTTP 401.",
    "Preview scheduler probe: Worker could not be reached.",
  ]);

  const cliStderr = execFileSync(
    process.execPath,
    ["scripts/check-preview-campaign-scheduler.mjs"],
    {
      cwd: process.cwd(),
      env: {
        PATH: process.env.PATH,
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_GIT_COMMIT_REF: "preview",
        CAMPAIGN_SCHEDULER_URL: "https://other.example.test",
        CAMPAIGN_SCHEDULER_TOKEN: "short",
      },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  assert.equal(cliStderr, "");
});

test("staged Production verifies the read-only Worker before migrations without arming an alarm", async () => {
  const worker = "https://eyd-communications-production-scheduler.contacto-a85.workers.dev";
  const host = "ep-production-fixture.c-2.eu-central-1.aws.neon.tech";
  const token = "synthetic-production-token-at-least-32-characters";
  const env = {
    VERCEL: "1",
    VERCEL_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main",
    CAMPAIGN_DISPATCH_ENABLED: "false",
    CAMPAIGN_PRODUCTION_DATABASE_HOST: host,
    CAMPAIGN_SCHEDULER_URL: worker,
    CAMPAIGN_SCHEDULER_TOKEN: token,
    DATABASE_URL: `postgresql://fixture-app:synthetic@${host}/neondb?sslmode=require`,
  };
  let reply = () => Response.json({ ready: true });
  let requests = 0;
  const options = {
    fetchImpl: async (url, request) => {
      requests++;
      assert.equal(url.href, `${worker}/ready/database`);
      assert.equal(request.method, "GET");
      assert.equal(request.headers.Authorization, `Bearer ${token}`);
      assert.equal(request.redirect, "error");
      assert.equal(request.body, undefined);
      return reply();
    },
    log: () => {},
    warn: () => {},
  };

  assert.equal(await checkProductionCampaignScheduler(env, options), "verified");
  reply = () => Response.json({ ready: false });
  assert.equal(await checkProductionCampaignScheduler(env, options), "not-ready");
  reply = () => new Response(null, { status: 401 });
  assert.equal(await checkProductionCampaignScheduler(env, options), "not-ready");
  assert.equal(
    await checkProductionCampaignScheduler({ ...env, CAMPAIGN_DISPATCH_ENABLED: "true" }, options),
    "skipped"
  );
  assert.equal(
    await checkProductionCampaignScheduler({ ...env, VERCEL_ENV: "preview" }, options),
    "skipped"
  );
  assert.equal(
    await checkProductionCampaignScheduler(
      { ...env, CAMPAIGN_SCHEDULER_URL: "https://other.example.test" },
      options
    ),
    "misconfigured"
  );
  assert.equal(
    await checkProductionCampaignScheduler(
      { ...env, DATABASE_URL: env.DATABASE_URL.replace(host, "ep-wrong.example.test") },
      options
    ),
    "misconfigured"
  );
  assert.equal(requests, 3);

  assert.throws(
    () =>
      execFileSync(process.execPath, ["scripts/check-production-campaign-scheduler.mjs"], {
        env: { ...env, CAMPAIGN_SCHEDULER_TOKEN: "short" },
        stdio: "pipe",
      }),
    { status: 1 }
  );
});
