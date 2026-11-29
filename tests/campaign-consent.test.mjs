/* eslint-disable require-await -- Isolated asynchronous adapters for Mailchimp, Resend and Prisma. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const config = {
  mailchimpConfigured: true,
  listUrl: "https://us1.api.mailchimp.com/3.0/lists/synthetic-list",
  listId: "synthetic-list",
  apiKey: "synthetic-secret",
};
const footer = {
  unsubscribeUrl: "https://example.list-manage.com/unsubscribe?u=test&id=synthetic-list",
  postalAddress: "Ejemplo <dirección>",
};
const recipient = { email: "person@example.test", userId: "user" };

test("dispatch checks the current newsletter subscription and operational opt-out", async (t) => {
  let optedOut = false;
  let state = "subscribed";
  let calls = 0;
  const consent = load("lib/services/campaign-consent.ts", {
    "@/lib/newsletter-list": { readNewsletterList: async () => footer },
    "@/lib/newsletter-gift-config": { newsletterGiftConfiguration: () => config },
    "@/lib/prisma": {
      prisma: { user: { findFirst: async () => (optedOut ? { id: "user" } : null) } },
    },
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls++;
    assert.equal(options.method, undefined);
    assert.equal(options.redirect, "manual");
    const id = createHash("md5").update(recipient.email).digest("hex");
    assert.ok(url.startsWith(`${config.listUrl}/members/${id}?`));
    if (state === "timeout") {
      throw new Error("Simulated timeout");
    }
    if (state === "redirect") {
      return new Response(null, { status: 302, headers: { location: "https://other.example" } });
    }
    if (state === "absent") {
      return Response.json({}, { status: 404 });
    }
    return Response.json({
      id,
      list_id: state === "wrong-list" ? "wrong-list" : config.listId,
      email_address: recipient.email,
      status: state,
    });
  });

  assert.deepEqual(await consent.campaignNewsletterSettings(), { config, footer });
  assert.equal((await consent.campaignRecipientEligibility(recipient, config)).action, "send");
  for (const status of ["unsubscribed", "pending", "cleaned", "absent"]) {
    state = status;
    assert.equal((await consent.campaignRecipientEligibility(recipient, config)).action, "skip");
  }
  for (const status of ["timeout", "wrong-list", "redirect"]) {
    state = status;
    assert.equal((await consent.campaignRecipientEligibility(recipient, config)).action, "defer");
  }
  const newsletterCalls = calls;
  assert.equal((await consent.campaignRecipientEligibility(recipient)).action, "send");
  optedOut = true;
  assert.equal((await consent.campaignRecipientEligibility(recipient)).action, "skip");
  assert.equal((await consent.campaignRecipientEligibility(recipient, config)).action, "skip");
  assert.equal(calls, newsletterCalls);
});

test("the batch dispatches only eligible recipients and postpones errors", async () => {
  const recipients = ["skip", "defer", "send"].map((id) => ({ id, email: `${id}@example.test` }));
  const calls = [];
  let driveUnavailable = false;
  const campaign = {
    id: "campaign",
    kind: "NEWSLETTER",
    subject: "Newsletter",
    body: "Hola",
    contentBlocks: null,
    recipients,
  };
  const queue = {
    availableRecipient: () => ({ status: "QUEUED" }),
    campaignAttemptExpired: () => false,
    finishCampaignQueue: async () => {},
    postponeCampaignRecipient: async ({ id }, action) => {
      calls.push([action, id]);
      return action === "skip" ? "SKIPPED" : "QUEUED";
    },
    dispatchCampaignRecipient: async (_id, recipient, render) => {
      calls.push(["send", recipient.id]);
      const { html } = render();
      assert.match(html, /Darme de baja/);
      assert.match(html, /Ejemplo &lt;dirección&gt;/);
      return "SENT";
    },
  };
  const campaigns = load("lib/services/email-campaigns.ts", {
    "@/lib/campaign-alarm": load("lib/campaign-alarm.ts"),
    "@/lib/campaign-content": load("lib/campaign-content.ts"),
    "@/lib/email": {},
    "@/lib/email-audiences": {},
    "@/lib/resend-webhook": load("lib/resend-webhook.ts"),
    "@/lib/prisma": { prisma: { emailCampaign: { findFirst: async () => campaign } } },
    "../campaign-unsubscribe": {
      campaignUnsubscribeHeaders: () => ({ "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }),
    },
    "@/lib/services/campaign-drive": {
      campaignDownloads: async () => {
        if (driveUnavailable) {
          throw new Error("PDF permission revoked");
        }
        return [];
      },
    },
    "@/lib/services/campaign-schedule": {
      dueCampaign: () => ({}),
      reconcileCancelledCampaigns: async () => {},
    },
    "@/lib/services/campaign-queue": queue,
    "@/lib/services/campaign-consent": {
      campaignNewsletterSettings: async () => ({ config, footer }),
      campaignRecipientEligibility: async ({ id }, currentConfig) => {
        assert.equal(currentConfig, config);
        return { action: id, reason: "Synthetic check" };
      },
    },
  });
  const result = await campaigns.processEmailCampaignBatch();
  assert.equal(result.successful, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.deferred, 1);
  assert.deepEqual(calls, [
    ["skip", "skip"],
    ["defer", "defer"],
    ["send", "send"],
  ]);
  driveUnavailable = true;
  calls.length = 0;
  const unavailable = await campaigns.processEmailCampaignBatch();
  assert.equal(unavailable.successful, 0);
  assert.equal(unavailable.deferred, 3);
  assert.deepEqual(calls, [
    ["defer", "skip"],
    ["defer", "defer"],
    ["defer", "send"],
  ]);
});
