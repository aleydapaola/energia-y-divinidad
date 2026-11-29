/* eslint-disable require-await -- Isolated Prisma and webhook test adapters. */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const rawKey = Buffer.from("0123456789abcdef0123456789abcdef", "utf8");
const webhookSecret = `whsec_${rawKey.toString("base64")}`;

function signResendPayload(rawBody, svixId, timestampSeconds, secret = webhookSecret) {
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const digest = createHmac("sha256", key)
    .update(`${svixId}.${timestampSeconds}.${rawBody}`, "utf8")
    .digest("base64");
  return `v1,${digest}`;
}

test("Resend webhook verification enforces raw-body HMAC, timestamp window and Preview secret isolation", () => {
  const { resendWebhookSecret, verifyResendWebhookSignature, resolveDeliveryTransition } =
    load("lib/resend-webhook.ts");

  assert.equal(
    resendWebhookSecret({
      VERCEL_ENV: "preview",
      RESEND_WEBHOOK_SECRET: webhookSecret,
    }),
    null
  );
  assert.equal(
    resendWebhookSecret({
      VERCEL_ENV: "preview",
      PREVIEW_RESEND_WEBHOOK_SECRET: webhookSecret,
    }),
    webhookSecret
  );
  assert.equal(
    resendWebhookSecret({
      VERCEL_ENV: "production",
      RESEND_WEBHOOK_SECRET: webhookSecret,
    }),
    webhookSecret
  );

  const nowMs = Date.parse("2026-11-29T08:00:00.000Z");
  const ts = String(Math.floor(nowMs / 1000));
  const raw = JSON.stringify({
    type: "email.delivered",
    created_at: "2026-11-29T08:00:00.000Z",
    data: { email_id: "re_sig_1" },
  });
  const goodSig = signResendPayload(raw, "msg_1", ts);

  assert.equal(
    verifyResendWebhookSignature(
      Buffer.from(raw, "utf8"),
      { id: "msg_1", timestamp: ts, signature: `v1,aW52YWxpZA== ${goodSig}` },
      webhookSecret,
      nowMs
    ),
    true
  );
  assert.equal(
    verifyResendWebhookSignature(
      Buffer.from(`${raw} `, "utf8"),
      { id: "msg_1", timestamp: ts, signature: goodSig },
      webhookSecret,
      nowMs
    ),
    false
  );
  assert.equal(
    verifyResendWebhookSignature(
      Buffer.from(raw, "utf8"),
      { id: "msg_1", timestamp: String(Number(ts) - 301), signature: goodSig },
      webhookSecret,
      nowMs
    ),
    false
  );

  // Out-of-order transition: BOUNCED cannot be downgraded by DELAYED or DELIVERED.
  const bounced = resolveDeliveryTransition(
    {
      deliveryStatus: null,
      deliveredAt: null,
      bouncedAt: null,
      deliveryEventAt: null,
      deliveryDetail: null,
    },
    {
      eventType: "email.bounced",
      eventCreatedAt: new Date("2026-11-29T08:01:00.000Z"),
      detail: "Mailbox unavailable",
    }
  );
  assert.equal(bounced.deliveryStatus, "BOUNCED");
  assert.equal(bounced.deliveryDetail, "Mailbox unavailable");

  const delayedAfterBounce = resolveDeliveryTransition(bounced, {
    eventType: "email.delivery_delayed",
    eventCreatedAt: new Date("2026-11-29T08:00:30.000Z"),
    detail: null,
  });
  assert.equal(delayedAfterBounce, null);

  const deliveredAfterBounce = resolveDeliveryTransition(bounced, {
    eventType: "email.delivered",
    eventCreatedAt: new Date("2026-11-29T08:00:40.000Z"),
    detail: null,
  });
  assert.equal(deliveredAfterBounce.deliveryStatus, "BOUNCED");
  assert.equal(deliveredAfterBounce.deliveredAt.toISOString(), "2026-11-29T08:00:40.000Z");
});

test("Resend webhook route rejects invalid requests, deduplicates events and reconciles early webhooks", async (t) => {
  const prevEnv = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    PREVIEW_RESEND_WEBHOOK_SECRET: process.env.PREVIEW_RESEND_WEBHOOK_SECRET,
  };
  t.after(() => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  });
  process.env.VERCEL_ENV = "preview";
  process.env.PREVIEW_RESEND_WEBHOOK_SECRET = webhookSecret;

  const events = new Map();
  const recipients = [
    {
      id: "rec_1",
      providerMessageId: "re_known_1",
      deliveryStatus: null,
      deliveredAt: null,
      bouncedAt: null,
      deliveryEventAt: null,
      deliveryDetail: null,
    },
  ];
  const prisma = {
    $transaction: async (run) => run(prisma),
    resendWebhookEvent: {
      create: async ({ data }) => {
        if (events.has(data.svixId)) {
          const err = new Error("Unique constraint");
          err.code = "P2002";
          throw err;
        }
        const row = {
          id: `evt_${events.size + 1}`,
          ...data,
          reconciledAt: null,
          receivedAt: new Date(),
        };
        events.set(data.svixId, row);
        return { id: row.id };
      },
      update: async ({ where, data }) => {
        for (const row of events.values()) {
          if (row.id === where.id) {
            Object.assign(row, data);
          }
        }
      },
      findMany: async ({ where }) =>
        Array.from(events.values()).filter(
          (row) =>
            where.providerMessageId.in.includes(row.providerMessageId) && row.reconciledAt === null
        ),
    },
    emailCampaignRecipient: {
      findMany: async ({ where }) =>
        recipients.filter((r) => r.providerMessageId === where.providerMessageId),
      update: async ({ where, data }) => {
        const target = recipients.find((r) => r.id === where.id);
        Object.assign(target, data);
      },
    },
  };

  const resendWebhook = load("lib/resend-webhook.ts");
  const webhooksService = load("lib/services/campaign-webhooks.ts", {
    "@/lib/prisma": { prisma },
    "@/lib/resend-webhook": resendWebhook,
  });
  const route = load("app/api/webhooks/resend/route.ts", {
    "next/server": { NextResponse: { json: Response.json } },
    "@/lib/resend-webhook": resendWebhook,
    "@/lib/services/campaign-webhooks": webhooksService,
  });

  const nowSeconds = String(Math.floor(Date.now() / 1000));
  const buildReq = (payloadObj, svixId, opts = {}) => {
    const body = typeof payloadObj === "string" ? payloadObj : JSON.stringify(payloadObj);
    const sig = opts.signature ?? signResendPayload(body, svixId, opts.ts ?? nowSeconds);
    return new Request("https://preview.energiaydivinidad.com/api/webhooks/resend", {
      method: "POST",
      headers: {
        "content-type": opts.contentType ?? "application/json",
        "svix-id": svixId,
        "svix-timestamp": opts.ts ?? nowSeconds,
        "svix-signature": sig,
      },
      body,
    });
  };

  // Invalid content-type, invalid signature, oversized body
  assert.equal(
    (await route.POST(buildReq({}, "msg_ct", { contentType: "text/plain" }))).status,
    415
  );
  assert.equal(
    (await route.POST(buildReq({}, "msg_bad_sig", { signature: "v1,bm9wZQ==" }))).status,
    401
  );
  assert.equal((await route.POST(buildReq("x".repeat(70_000), "msg_big"))).status, 413);

  // Delivered event reconciles immediately
  const deliveredPayload = {
    type: "email.delivered",
    created_at: "2026-11-29T08:05:00.000Z",
    data: { email_id: "re_known_1" },
  };
  const firstRes = await route.POST(buildReq(deliveredPayload, "msg_del_1"));
  assert.equal(firstRes.status, 200);
  assert.deepEqual(await firstRes.json(), { received: true, duplicate: false, reconciled: true });
  assert.equal(recipients[0].deliveryStatus, "DELIVERED");

  // Duplicate svix-id is ignored cleanly
  const dupRes = await route.POST(buildReq(deliveredPayload, "msg_del_1"));
  assert.equal(dupRes.status, 200);
  assert.deepEqual(await dupRes.json(), { received: true, duplicate: true, reconciled: false });

  // Early webhook arrives BEFORE dispatch persists providerMessageId (tagged for this environment)
  const earlyPayload = {
    type: "email.bounced",
    created_at: "2026-11-29T08:06:00.000Z",
    data: {
      email_id: "re_early_1",
      tags: { eyd_env: "preview", eyd_channel: "communications" },
      bounce: { message: "Hard bounce" },
    },
  };
  const earlyRes = await route.POST(buildReq(earlyPayload, "msg_early_1"));
  assert.equal(earlyRes.status, 200);
  assert.deepEqual(await earlyRes.json(), { received: true, duplicate: false, reconciled: false });
  assert.equal(events.get("msg_early_1").reconciledAt, null);

  // Event tagged for another environment is ignored without storing
  const crossEnvRes = await route.POST(
    buildReq(
      {
        type: "email.delivered",
        created_at: "2026-11-29T08:06:30.000Z",
        data: {
          email_id: "re_prod_only_1",
          tags: { eyd_env: "production", eyd_channel: "communications" },
        },
      },
      "msg_cross_env_1"
    )
  );
  assert.equal(crossEnvRes.status, 200);
  assert.deepEqual(await crossEnvRes.json(), { received: true, ignored: true });
  assert.equal(events.has("msg_cross_env_1"), false);

  // Untagged event for an unknown message (e.g. transactional email) is ignored without storing
  const untaggedRes = await route.POST(
    buildReq(
      {
        type: "email.delivered",
        created_at: "2026-11-29T08:06:45.000Z",
        data: { email_id: "re_transactional_1" },
      },
      "msg_untagged_1"
    )
  );
  assert.equal(untaggedRes.status, 200);
  assert.deepEqual(await untaggedRes.json(), {
    received: true,
    duplicate: false,
    reconciled: false,
    ignored: true,
  });
  assert.equal(events.has("msg_untagged_1"), false);

  // Array-form tags are also supported for early matching events
  const arrayTagRes = await route.POST(
    buildReq(
      {
        type: "email.delivery_delayed",
        created_at: "2026-11-29T08:06:50.000Z",
        data: {
          email_id: "re_early_array_1",
          tags: [
            { name: "eyd_env", value: "preview" },
            { name: "eyd_channel", value: "communications" },
          ],
        },
      },
      "msg_early_array_1"
    )
  );
  assert.equal(arrayTagRes.status, 200);
  assert.deepEqual(await arrayTagRes.json(), {
    received: true,
    duplicate: false,
    reconciled: false,
  });
  assert.equal(events.has("msg_early_array_1"), true);

  // Later dispatch persists providerMessageId -> reconciliation applies early bounce
  recipients.push({
    id: "rec_2",
    providerMessageId: "re_early_1",
    deliveryStatus: null,
    deliveredAt: null,
    bouncedAt: null,
    deliveryEventAt: null,
    deliveryDetail: null,
  });
  const applied = await webhooksService.reconcilePendingResendEvents(["re_early_1"]);
  assert.equal(applied, 1);
  assert.equal(recipients[1].deliveryStatus, "BOUNCED");
  assert.equal(recipients[1].deliveryDetail, "Hard bounce");
  assert.ok(events.get("msg_early_1").reconciledAt instanceof Date);

  recipients.push({
    id: "rec_3",
    providerMessageId: "re_failed_1",
    deliveryStatus: null,
    deliveredAt: null,
    bouncedAt: null,
    deliveryEventAt: null,
    deliveryDetail: null,
  });
  const failure = await route.POST(
    buildReq(
      {
        type: "email.failed",
        created_at: "2026-11-29T08:07:00.000Z",
        data: { email_id: "re_failed_1", failed: { reason: "reached_daily_quota" } },
      },
      "msg_failed_1"
    )
  );
  assert.equal(failure.status, 200);
  assert.deepEqual(await failure.json(), { received: true, duplicate: false, reconciled: true });
  assert.equal(recipients[2].deliveryStatus, "FAILED");
  assert.equal(recipients[2].deliveryDetail, "reached_daily_quota");
  assert.equal(recipients[2].bouncedAt, null);
});

test("E1 history and detail endpoints enforce ADMIN role, filter by status and support legacy and new campaigns", async () => {
  let adminSession = null;
  const legacyCampaign = {
    id: "camp_legacy",
    title: "Campaña antigua",
    subject: "Asunto antiguo",
    kind: null,
    status: "SENT",
    audienceType: "ALL_USERS",
    audienceName: "Todos los usuarios",
    createdByEmail: "aleyda@example.test",
    createdAt: new Date("2026-01-15T10:00:00.000Z"),
    queuedAt: new Date("2026-01-15T10:00:00.000Z"),
    scheduledAt: null,
    scheduleTimeZone: null,
    scheduleRevision: 0,
    sentAt: new Date("2026-01-15T10:01:00.000Z"),
    failedAt: null,
    errorMessage: null,
    body: "Texto plano antiguo sin bloques.",
    contentBlocks: null,
    attachments: [],
    recipients: [
      {
        id: "r_old_1",
        email: "old@example.test",
        name: "Persona",
        status: "SENT",
        deliveryStatus: null,
        providerMessageId: "re_old_1",
        sentAt: new Date("2026-01-15T10:01:00.000Z"),
        deliveredAt: null,
        bouncedAt: null,
        deliveryDetail: null,
        errorMessage: null,
        attemptCount: 1,
      },
    ],
    _count: { recipients: 1 },
  };
  const richCampaign = {
    id: "camp_new",
    title: "Campaña nueva",
    subject: "Asunto nuevo",
    kind: "NEWSLETTER",
    status: "CANCELLED",
    audienceType: "COMBINED",
    audienceName: "Curso · Usuarios seleccionados",
    createdByEmail: "aleydapaola+preview-admin@proton.me",
    createdAt: new Date("2026-11-29T07:00:00.000Z"),
    queuedAt: new Date("2026-11-29T07:00:00.000Z"),
    scheduledAt: new Date("2026-11-29T08:00:00.000Z"),
    scheduleTimeZone: "Europe/Madrid",
    scheduleRevision: 2,
    sentAt: null,
    failedAt: null,
    errorMessage: null,
    body: "Mensaje con enlaces y PDF.",
    contentBlocks: [
      { type: "link", label: "Abrir web", url: "https://preview.energiaydivinidad.com/sesiones" },
    ],
    attachments: [
      {
        id: "att_1",
        filename: "guia.pdf",
        size: 1024,
        downloadUrl: "https://drive.google.com/uc?id=abc&export=download",
      },
    ],
    recipients: [
      {
        id: "r_1",
        email: "delivered@example.test",
        name: "Uno",
        status: "SENT",
        deliveryStatus: "DELIVERED",
        providerMessageId: "re_1",
        sentAt: new Date("2026-11-29T08:00:01.000Z"),
        deliveredAt: new Date("2026-11-29T08:00:03.000Z"),
        bouncedAt: null,
        deliveryDetail: null,
        errorMessage: null,
        attemptCount: 1,
      },
      {
        id: "r_2",
        email: "bounced@example.test",
        name: "Dos",
        status: "SENT",
        deliveryStatus: "BOUNCED",
        providerMessageId: "re_2",
        sentAt: new Date("2026-11-29T08:00:01.000Z"),
        deliveredAt: null,
        bouncedAt: new Date("2026-11-29T08:00:05.000Z"),
        deliveryDetail: "User unknown",
        errorMessage: null,
        attemptCount: 1,
      },
      {
        id: "r_3",
        email: "skipped@example.test",
        name: "Tres",
        status: "SKIPPED",
        deliveryStatus: null,
        providerMessageId: null,
        sentAt: null,
        deliveredAt: null,
        bouncedAt: null,
        deliveryDetail: null,
        errorMessage: "Sin suscripción activa al newsletter",
        attemptCount: 0,
      },
      {
        id: "r_4",
        email: "pending@example.test",
        name: "Cuatro",
        status: "QUEUED",
        deliveryStatus: null,
        providerMessageId: null,
        sentAt: null,
        deliveredAt: null,
        bouncedAt: null,
        deliveryDetail: null,
        errorMessage: null,
        attemptCount: 0,
      },
      {
        id: "r_5",
        email: "failed@example.test",
        name: "Cinco",
        status: "FAILED",
        deliveryStatus: null,
        providerMessageId: null,
        sentAt: null,
        deliveredAt: null,
        bouncedAt: null,
        deliveryDetail: null,
        errorMessage: "Rejected",
        attemptCount: 1,
      },
      {
        id: "r_6",
        email: "accepted-but-failed@example.test",
        name: null,
        status: "SENT",
        deliveryStatus: "FAILED",
        providerMessageId: "re_6",
        sentAt: new Date("2026-11-29T08:00:01.000Z"),
        deliveredAt: null,
        bouncedAt: null,
        deliveryDetail: "reached_daily_quota",
        errorMessage: null,
        attemptCount: 1,
      },
    ],
    _count: { recipients: 6 },
  };
  const allCampaigns = [richCampaign, legacyCampaign];

  const prisma = {
    emailCampaign: {
      findMany: async ({ where } = {}) =>
        where?.status ? allCampaigns.filter((c) => c.status === where.status) : allCampaigns,
      findUnique: async ({ where }) => allCampaigns.find((c) => c.id === where.id) ?? null,
    },
  };

  const campaignContent = load("lib/campaign-content.ts");
  const campaignHistory = load("lib/campaign-history.ts", {
    "@/lib/campaign-content": campaignContent,
  });
  const campaignAlarm = load("lib/campaign-alarm.ts");
  const campaignSchedule = load("lib/campaign-schedule.ts");
  const campaignAudienceInput = load("lib/campaign-audience-input.ts");
  const historyService = load("lib/services/campaign-history.ts", {
    "@/lib/campaign-history": campaignHistory,
    "@/lib/prisma": { prisma },
    "@/lib/services/campaign-webhooks": { reconcilePendingResendEvents: async () => 0 },
  });
  const detailRoute = load("app/api/admin/communications/campaigns/[id]/route.ts", {
    "next/server": { NextResponse: { json: Response.json } },
    "@/lib/admin-auth": { requireAdminSession: async () => adminSession },
    "@/lib/campaign-alarm": campaignAlarm,
    "@/lib/campaign-schedule": campaignSchedule,
    "@/lib/services/campaign-history": historyService,
    "@/lib/services/campaign-schedule": {
      CampaignScheduleConflict: class extends Error {},
      changeCampaignSchedule: async () => {},
    },
  });
  const listRoute = load("app/api/admin/communications/campaigns/route.ts", {
    "next/server": { after: () => {}, NextResponse: { json: Response.json } },
    "@/lib/admin-auth": { requireAdminSession: async () => adminSession },
    "@/lib/campaign-alarm": campaignAlarm,
    "@/lib/campaign-audience-input": campaignAudienceInput,
    "@/lib/campaign-content": campaignContent,
    "@/lib/campaign-schedule": campaignSchedule,
    "@/lib/services/campaign-history": historyService,
    "@/lib/services/email-campaigns": {
      CampaignAudienceChanged: class extends Error {},
      createEmailCampaign: async () => {},
      findCampaignSubmission: async () => null,
      processEmailCampaignBatch: async () => {},
    },
  });

  // Non-admin receives 403 on both list and detail
  assert.equal(
    (
      await listRoute.GET({
        nextUrl: new URL(
          "https://preview.energiaydivinidad.com/api/admin/communications/campaigns"
        ),
      })
    ).status,
    403
  );
  assert.equal(
    (
      await detailRoute.GET(new Request("https://preview.example"), {
        params: Promise.resolve({ id: "camp_new" }),
      })
    ).status,
    403
  );

  // Admin can filter and inspect both legacy and new campaigns
  adminSession = { user: { id: "admin_1", email: "aleydapaola+preview-admin@proton.me" } };

  const filteredRes = await listRoute.GET({
    nextUrl: new URL(
      "https://preview.energiaydivinidad.com/api/admin/communications/campaigns?status=CANCELLED"
    ),
  });
  assert.equal(filteredRes.status, 200);
  const filtered = await filteredRes.json();
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, "camp_new");
  assert.equal(filtered[0].delivered, 1);
  assert.equal(filtered[0].bounced, 1);
  assert.equal(filtered[0].failed, 2);
  assert.equal(filtered[0].skipped, 1);

  const legacyRes = await detailRoute.GET(new Request("https://preview.example"), {
    params: Promise.resolve({ id: "camp_legacy" }),
  });
  assert.equal(legacyRes.status, 200);
  const legacyDetail = await legacyRes.json();
  assert.deepEqual(legacyDetail.blocks, []);
  assert.equal(
    legacyDetail.recipients[0].outcomeLabel,
    "Aceptado por Resend · entrega desconocida"
  );

  const richRes = await detailRoute.GET(new Request("https://preview.example"), {
    params: Promise.resolve({ id: "camp_new" }),
  });
  assert.equal(richRes.status, 200);
  const richDetail = await richRes.json();
  assert.equal(richDetail.attachments[0].filename, "guia.pdf");
  assert.equal(richDetail.blocks[0].label, "Abrir web");
  assert.deepEqual(richDetail.counts, {
    total: 6,
    pending: 1,
    accepted: 3,
    delivered: 1,
    bounced: 1,
    failed: 2,
    skipped: 1,
    review: 0,
  });
  const failed = richDetail.recipients.find((recipient) => recipient.providerMessageId === "re_6");
  assert.equal(failed.outcomeLabel, "Fallido tras la aceptación");
  assert.ok(failed.sentAt);
  assert.equal(failed.bouncedAt, null);
});

test("Campaign environment tags isolate shared Resend webhooks while preserving legacy retry fingerprints", (t) => {
  const { campaignResendTags, classifyResendWebhookScope } = load("lib/resend-webhook.ts");
  assert.deepEqual(campaignResendTags({ VERCEL_ENV: "production" }), [
    { name: "eyd_env", value: "production" },
    { name: "eyd_channel", value: "communications" },
  ]);
  assert.deepEqual(
    campaignResendTags({ VERCEL_ENV: "production", EMAIL_DELIVERY_MODE: "preview" }),
    [
      { name: "eyd_env", value: "preview" },
      { name: "eyd_channel", value: "communications" },
    ]
  );
  assert.deepEqual(campaignResendTags({ VERCEL_ENV: "preview" }), [
    { name: "eyd_env", value: "preview" },
    { name: "eyd_channel", value: "communications" },
  ]);

  assert.equal(
    classifyResendWebhookScope(
      { environment: "preview", channel: "communications" },
      { VERCEL_ENV: "production" }
    ),
    "ignore"
  );
  assert.equal(
    classifyResendWebhookScope(
      { environment: "production", channel: "communications" },
      { VERCEL_ENV: "production" }
    ),
    "match"
  );
  assert.equal(
    classifyResendWebhookScope(
      { environment: "production", channel: "transactional" },
      { VERCEL_ENV: "production" }
    ),
    "ignore"
  );
  assert.equal(
    classifyResendWebhookScope({ environment: null, channel: null }, { VERCEL_ENV: "production" }),
    "untagged"
  );

  const prevEnv = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_DELIVERY_MODE: process.env.EMAIL_DELIVERY_MODE,
  };
  t.after(() => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  });
  process.env.VERCEL_ENV = "production";
  delete process.env.EMAIL_DELIVERY_MODE;
  process.env.RESEND_API_KEY = "re_test_key";

  const { emailDeliveryFingerprint } = load("lib/email-delivery.ts");
  const legacyPayload = {
    from: "Energía y Divinidad <noreply@energiaydivinidad.com>",
    to: "dest@example.com",
    subject: "Aviso",
    html: "<p>Hola</p>",
  };
  const fpLegacy = emailDeliveryFingerprint(legacyPayload);
  const fpEmptyTags = emailDeliveryFingerprint({ ...legacyPayload, tags: [] });
  const fpProdTags = emailDeliveryFingerprint({
    ...legacyPayload,
    tags: campaignResendTags({ VERCEL_ENV: "production" }),
  });
  const fpPreviewTags = emailDeliveryFingerprint({
    ...legacyPayload,
    tags: campaignResendTags({ VERCEL_ENV: "preview" }),
  });

  assert.equal(fpEmptyTags, fpLegacy);
  assert.notEqual(fpProdTags, fpLegacy);
  assert.notEqual(fpProdTags, fpPreviewTags);
});
