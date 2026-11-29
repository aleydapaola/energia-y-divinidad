/* eslint-disable require-await -- Synthetic asynchronous worker and persistence adapters. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

class EmailDeliveryChanged extends Error {}

function queueFixture(t, deliverEmail) {
  const oldKey = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = "test-key";
  t.after(() => {
    if (oldKey) {
      process.env.RESEND_API_KEY = oldKey;
    } else {
      delete process.env.RESEND_API_KEY;
    }
  });
  const clock = { transaction: Promise.resolve() };
  const rows = new Map();
  const logs = new Map();
  const campaign = {
    id: "campaign",
    status: "QUEUED",
    sentAt: null,
    scheduleRevision: 0,
    scheduledAt: null,
  };
  const campaigns = new Map([[campaign.id, campaign]]);
  const tx = {
    $executeRaw: async () => 0,
    $queryRaw: async (_query, id) => (campaigns.has(id) ? [campaigns.get(id)] : []),
    campaignResendUsage: { findUnique: async () => null },
    emailCampaignRecipient: {
      count: async ({ where }) => {
        const dayStart = where.OR[0].quotaReservedAt.gte;
        return [...rows.values()].filter(
          (row) => (row.quotaReservedAt ?? row.firstAttemptAt) >= dayStart
        ).length;
      },
      updateMany: async ({ where, data }) => {
        const row = rows.get(where.id);
        if (
          !row ||
          row.status !== where.status ||
          row.dispatchToken !== where.dispatchToken ||
          (where.attemptCount !== undefined && where.attemptCount !== row.attemptCount) ||
          (where.OR && row.nextAttemptAt && row.nextAttemptAt > where.OR[1].nextAttemptAt.lte)
        ) {
          return { count: 0 };
        }
        const changes = Object.fromEntries(
          Object.entries(data).filter(([, value]) => value !== undefined)
        );
        if (data.attemptCount) {
          changes.attemptCount = row.attemptCount + data.attemptCount.increment;
        }
        Object.assign(row, changes);
        return { count: 1 };
      },
      groupBy: async () => {
        const summary = new Map();
        for (const row of rows.values()) {
          const prior = summary.get(row.status) ?? {
            status: row.status,
            _count: { _all: 0 },
            _max: { sentAt: null },
          };
          prior._count._all++;
          if (row.sentAt && (!prior._max.sentAt || row.sentAt > prior._max.sentAt)) {
            prior._max.sentAt = row.sentAt;
          }
          summary.set(row.status, prior);
        }
        return [...summary.values()];
      },
    },
    emailCampaign: {
      updateMany: async ({ where, data }) => {
        if (
          typeof where.status === "string"
            ? campaign.status === where.status
            : where.status.in.includes(campaign.status)
        ) {
          Object.assign(campaign, data);
        }
      },
    },
    emailLog: {
      upsert: async ({ where, create, update }) => {
        logs.set(
          where.id,
          logs.has(where.id) ? { ...logs.get(where.id), ...update } : { ...create }
        );
      },
      update: async ({ where, data }) => {
        Object.assign(
          logs.get(where.id),
          Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined))
        );
      },
    },
  };
  const prisma = {
    ...tx,
    $transaction: (run) => {
      const result = clock.transaction.then(() => run(tx));
      clock.transaction = result.catch(() => {});
      return result;
    },
  };
  const queue = load("lib/services/campaign-queue.ts", {
    "@/lib/email": { shouldSimulateEmail: () => false },
    "@/lib/email-delivery": {
      deliverEmail,
      EmailDeliveryChanged,
      emailDeliveryFingerprint: () => "routing-snapshot",
    },
    "@/lib/prisma": { prisma },
    "@/lib/services/campaign-schedule": load("lib/services/campaign-schedule.ts", {
      "@/lib/campaign-alarm": load("lib/campaign-alarm.ts"),
      "@/lib/prisma": { prisma },
    }),
  });
  function add(id, campaignId = campaign.id) {
    if (!campaigns.has(campaignId)) {
      campaigns.set(campaignId, { ...campaign, id: campaignId });
    }
    const row = {
      id,
      campaignId,
      email: `${id}@example.test`,
      status: "QUEUED",
      dispatchToken: null,
      dispatchSnapshot: null,
      firstAttemptAt: null,
      quotaReservedAt: null,
      nextAttemptAt: null,
      attemptCount: 0,
      emailLogId: null,
    };
    rows.set(id, row);
    return row;
  }
  const render = () => ({ subject: "Mensaje", html: "<p>Original</p>" });
  const dispatch = (row, html = render, revision = 0) =>
    queue.dispatchCampaignRecipient(row.campaignId, structuredClone(row), html, revision);
  return { queue, add, dispatch, logs, campaign, tx };
}

test("simultaneous workers authorize only one call to Resend", async (t) => {
  const calls = [];
  const { add, dispatch, logs } = queueFixture(t, async (payload, options) => {
    calls.push({ payload, options });
    return { data: { id: "one-acceptance" }, error: null };
  });
  const row = add("same");
  const results = await Promise.all([dispatch(row), dispatch(row)]);
  assert.deepEqual(results.sort(), ["SENT", null].sort());
  assert.equal(calls.length, 1);
  assert.equal(row.attemptCount, 1);
  assert.equal(row.providerMessageId, "one-acceptance");
  assert.equal(logs.size, 1);
});

test("concurrent claims share the remaining daily allowance and hold until UTC midnight", async (t) => {
  const now = Date.UTC(2026, 10, 29, 12);
  t.mock.timers.enable({ apis: ["Date"], now });
  let calls = 0;
  const { add, dispatch, tx } = queueFixture(t, async () => ({
    data: { id: `accepted-${++calls}` },
  }));
  tx.campaignResendUsage.findUnique = async () => ({
    utcDay: "2026-11-29",
    dailyUsed: 68,
    monthlyRemaining: 2800,
    monthlyResetsAt: new Date("2026-12-01T00:00:00Z"),
  });
  const rows = [add("first"), add("second", "another-campaign"), add("third", "another-campaign")];
  assert.deepEqual(await Promise.all(rows.map((row) => dispatch(row))), ["SENT", "SENT", "QUEUED"]);
  assert.equal(calls, 2);
  assert.equal(rows[2].firstAttemptAt, null);
  assert.equal(rows[2].nextAttemptAt.toISOString(), "2026-11-30T00:00:00.000Z");
});

test("a definitive Resend daily quota rejection waits until reset with the same message identity", async (t) => {
  const now = Date.UTC(2026, 10, 29, 22);
  t.mock.timers.enable({ apis: ["Date"], now });
  const attempts = [];
  const { add, dispatch } = queueFixture(t, async (payload, options) => {
    attempts.push({ payload, options });
    return attempts.length === 1
      ? { error: { name: "daily_quota_exceeded", statusCode: 429 } }
      : { data: { id: "sent-after-reset" } };
  });
  const row = add("deferred");
  assert.equal(await dispatch(row), "QUEUED");
  assert.equal(row.firstAttemptAt, null);
  assert.equal(row.nextAttemptAt.toISOString(), "2026-11-30T00:00:00.000Z");
  assert.equal(await dispatch(row), null);
  t.mock.timers.setTime(Date.UTC(2026, 10, 30));
  assert.equal(await dispatch(row), "SENT");
  assert.deepEqual(attempts[1], attempts[0]);
});

test("monthly quota uses the verified reset and frequency limits honor Retry-After", async (t) => {
  const now = Date.UTC(2026, 10, 29, 22);
  t.mock.timers.enable({ apis: ["Date"], now });
  const { add, dispatch, tx } = queueFixture(t, async ({ to }) => {
    const name = to.startsWith("rate") ? "rate_limit_exceeded" : "monthly_quota_exceeded";
    return { error: { name, statusCode: 429 }, headers: { "retry-after": "5" } };
  });
  const unverified = add("unverified");
  assert.equal(await dispatch(unverified), "REVIEW_REQUIRED");
  const monthlyResetsAt = new Date("2026-12-01T12:00:00Z");
  tx.campaignResendUsage.findUnique = async () => ({
    dailyUsed: 25,
    monthlyRemaining: 10,
    monthlyResetsAt,
  });
  const monthly = add("monthly");
  const rate = add("rate");
  assert.equal(await dispatch(monthly), "QUEUED");
  assert.deepEqual(monthly.nextAttemptAt, monthlyResetsAt);
  assert.equal(monthly.firstAttemptAt, null);
  assert.equal(await dispatch(rate), "QUEUED");
  assert.equal(+rate.nextAttemptAt, now + 5000);
});

test("automatic daily quota reserves 30 transactional slots without manual input", async (t) => {
  const now = Date.parse("2026-11-29T12:00:00Z");
  t.mock.timers.enable({ apis: ["Date"], now });
  let calls = 0;
  const { add, dispatch, tx } = queueFixture(t, async () => ({
    data: { id: `auto-${++calls}` },
  }));
  // No manual campaignResendUsage row for today; 69 transactional emails already logged today.
  tx.campaignResendUsage.findUnique = async () => null;
  tx.emailLog.count = async () => 69;

  const first = add("auto-first");
  const second = add("auto-second");
  assert.equal(await dispatch(first), "SENT");
  assert.equal(await dispatch(second), "QUEUED");
  assert.equal(second.errorMessage, "Cupo diario reservado para avisos de la web.");
  assert.equal(calls, 1);
});

test("a scheduled campaign tracks 70 distinct acceptances without duplicate calls", async (t) => {
  const calls = [];
  const { add, dispatch, logs, campaign, queue } = queueFixture(t, async (payload, options) => {
    calls.push(options.idempotencyKey);
    return { data: { id: `accepted-${payload.to}` }, error: null };
  });
  campaign.status = "SCHEDULED";
  campaign.scheduledAt = new Date(Date.now() - 1000);
  const recipients = Array.from({ length: 70 }, (_, index) => add(`member-${index + 1}`));
  for (const recipient of recipients) {
    const outcomes = await Promise.all([dispatch(recipient), dispatch(recipient)]);
    assert.deepEqual(outcomes, ["SENT", null]);
  }
  await queue.finishCampaignQueue(campaign.id);
  assert.equal(campaign.status, "SENT");
  assert.equal(calls.length, 70);
  assert.equal(new Set(calls).size, 70);
  assert.equal(logs.size, 70);
});

test("after acceptance and a lost response, the retry keeps the same provider identity and payload", async (t) => {
  const accepted = new Map();
  const calls = [];
  const { add, dispatch, logs } = queueFixture(t, async (payload, options) => {
    const key = options.idempotencyKey;
    calls.push({ payload, options });
    if (!accepted.has(key)) {
      accepted.set(key, "one-acceptance");
      throw new Error("Response lost after acceptance");
    }
    return { data: { id: accepted.get(key) }, error: null };
  });
  const row = add("retry");
  assert.equal(await dispatch(row), "QUEUED");
  assert.ok(row.nextAttemptAt > new Date());
  assert.equal(await dispatch(row), null);
  row.nextAttemptAt = new Date(0);
  assert.equal(
    await dispatch(row, () => assert.fail("Retry must reuse the stored message")),
    "SENT"
  );
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(accepted.size, 1);
  assert.equal(logs.size, 1);
  assert.equal(row.attemptCount, 2);
  assert.equal(row.providerMessageId, "one-acceptance");
});

test("an expired or unsubscribed ambiguous attempt requires review and makes no new call", async (t) => {
  let calls = 0;
  const { add, dispatch, queue } = queueFixture(t, async () => {
    calls++;
    throw new Error("Response lost");
  });
  const expired = add("expired");
  await dispatch(expired);
  const optedOut = add("opted-out");
  await dispatch(optedOut);
  expired.firstAttemptAt = new Date(Date.now() - 25 * 3600 * 1000);
  expired.nextAttemptAt = new Date(0);
  optedOut.nextAttemptAt = new Date(0);
  assert.equal(await dispatch(expired), "REVIEW_REQUIRED");
  assert.equal(await queue.postponeCampaignRecipient(optedOut, "skip", "Baja"), "REVIEW_REQUIRED");
  assert.equal(calls, 2);
});

test("a partial failure preserves the accepted recipients and the real send date", async (t) => {
  const count = new Map();
  const { add, dispatch, queue, campaign } = queueFixture(t, async ({ to }) => {
    const attempts = (count.get(to) ?? 0) + 1;
    count.set(to, attempts);
    if (to.startsWith("error")) {
      return { data: null, error: { statusCode: 422, name: "validation_error" } };
    }
    if (to.startsWith("temporary") && attempts === 1) {
      return { data: null, error: { statusCode: 429, name: "rate_limit_exceeded" } };
    }
    return { data: { id: to }, error: null };
  });
  const success = add("success");
  const failed = add("error");
  const temporary = add("temporary");
  assert.equal(await dispatch(success), "SENT");
  assert.equal(await dispatch(failed), "FAILED");
  assert.equal(await dispatch(temporary), "QUEUED");
  await queue.finishCampaignQueue("campaign");
  assert.equal(campaign.status, "SENDING");
  temporary.nextAttemptAt = new Date(0);
  assert.equal(await dispatch(temporary), "SENT");
  await queue.finishCampaignQueue("campaign");
  assert.equal(campaign.status, "FAILED");
  assert.ok(campaign.sentAt instanceof Date);
  assert.equal(count.get(success.email), 1);
  assert.equal(count.get(failed.email), 1);
  assert.equal(count.get(temporary.email), 2);
});

test("a changed delivery route requires review", async (t) => {
  const { add, dispatch } = queueFixture(t, async () => {
    throw new EmailDeliveryChanged();
  });
  const row = add("route-change");
  assert.equal(await dispatch(row), "REVIEW_REQUIRED");
  assert.equal(row.providerMessageId, undefined);
});

test("campaign claims reject a future date and a stale schedule revision", async (t) => {
  let calls = 0;
  const { add, dispatch, campaign } = queueFixture(t, async () => {
    calls++;
    return { data: { id: "one" }, error: null };
  });
  const row = add("scheduled");
  campaign.status = "SCHEDULED";
  campaign.scheduledAt = new Date(Date.now() + 3600_000);
  assert.equal(await dispatch(row), null);
  campaign.scheduleRevision++;
  campaign.scheduledAt = new Date(0);
  assert.equal(await dispatch(row), null);
  assert.equal(calls, 0);
  assert.equal(await dispatch(row, undefined, campaign.scheduleRevision), "SENT");
  assert.equal(calls, 1);
});

test("cancellation during an authorised attempt prevents an ambiguous retry", async (t) => {
  const { add, dispatch, campaign } = queueFixture(t, async () => {
    campaign.status = "CANCELLED";
    campaign.scheduleRevision++;
    throw new Error("Provider response missing");
  });
  const row = add("canceled");
  assert.equal(await dispatch(row), "REVIEW_REQUIRED");
  assert.equal(row.nextAttemptAt, null);
  assert.equal(await dispatch(row), null);
});

test("pre-claim defers back off exponentially and terminate as FAILED without infinite alarm loops", async (t) => {
  const start = Date.UTC(2026, 10, 29, 21, 0, 0);
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const { add, queue } = queueFixture(t, async () => assert.fail("No Resend call expected"));
  const row = add("pre-claim-defer");

  const expectedDelays = [60_000, 120_000, 300_000, 600_000, 900_000];
  let now = start;
  for (let i = 0; i < expectedDelays.length; i++) {
    const outcome = await queue.postponeCampaignRecipient(
      row,
      "defer",
      "No se pudo verificar la audiencia de Mailchimp."
    );
    assert.equal(outcome, "QUEUED");
    assert.equal(row.firstAttemptAt, null);
    assert.equal(row.attemptCount, 0);
    assert.equal(row.nextAttemptAt.getTime(), now + expectedDelays[i]);
    assert.match(row.errorMessage, new RegExp(`\\(Intento ${i + 1}/5\\)$`));
    now = row.nextAttemptAt.getTime();
    t.mock.timers.setTime(now);
  }

  // 6th consecutive pre-claim defer terminates cleanly as FAILED so the DO stops re-arming.
  const finalOutcome = await queue.postponeCampaignRecipient(
    row,
    "defer",
    "No se pudo verificar la audiencia de Mailchimp."
  );
  assert.equal(finalOutcome, "FAILED");
  assert.equal(row.firstAttemptAt, null);
  assert.equal(row.attemptCount, 0);
  assert.equal(row.nextAttemptAt, null);
  assert.match(row.errorMessage, /Se agotaron los reintentos previos al envío/);
});
