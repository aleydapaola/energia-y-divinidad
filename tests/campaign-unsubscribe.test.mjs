/* eslint-disable require-await -- Isolated Mailchimp API adapter. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

test("one-click mail headers opt out just the signed Preview recipient", async (t) => {
  const previous = { key: process.env.CAMPAIGN_UNSUBSCRIBE_SECRET, env: process.env.VERCEL_ENV };
  process.env.CAMPAIGN_UNSUBSCRIBE_SECRET = "ab".repeat(32);
  process.env.VERCEL_ENV = "preview";
  t.after(() => {
    for (const [name, value] of Object.entries({
      CAMPAIGN_UNSUBSCRIBE_SECRET: previous.key,
      VERCEL_ENV: previous.env,
    })) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });
  const config = {
    listId: "fixture-preview-list",
    production: false,
    appUrl: "https://preview.energiaydivinidad.com",
    listUrl: "https://us2.api.mailchimp.com/3.0/lists/fixture-preview-list",
    apiKey: "synthetic-key",
    mailchimpConfigured: true,
  };
  const email = "one-click@example.test";
  const id = createHash("md5").update(email).digest("hex");
  const unsubscribe = load("lib/campaign-unsubscribe.ts");
  const headers = unsubscribe.campaignUnsubscribeHeaders(email, config);
  const url = new URL(headers["List-Unsubscribe"].slice(1, -1));
  const token = url.searchParams.get("token");
  assert.equal(headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.equal(url.origin, config.appUrl);
  assert.ok(!url.href.includes(email) && !url.href.includes(id));
  assert.equal(unsubscribe.campaignUnsubscribeMember(token, { ...config, production: true }), null);
  assert.equal(
    unsubscribe.campaignUnsubscribeMember(token, { ...config, listId: "other-list" }),
    null
  );
  const route = load("app/api/newsletter/one-click/route.ts", {
    "@/lib/campaign-unsubscribe": unsubscribe,
    "@/lib/newsletter-gift-config": { newsletterGiftConfiguration: () => config },
  });
  const eligibility = load("lib/services/campaign-consent.ts", {
    "@/lib/newsletter-gift-config": {},
    "@/lib/newsletter-list": {},
    "@/lib/prisma": { prisma: { user: { findFirst: async () => null } } },
  });
  let status = "subscribed";
  const fetch = t.mock.method(globalThis, "fetch", async (target, options) => {
    assert.equal(target.split("?")[0], `${config.listUrl}/members/${id}`);
    if (options.method === "PATCH") {
      assert.deepEqual(JSON.parse(options.body), { status: "unsubscribed" });
      status = "unsubscribed";
    }
    return Response.json({ id, list_id: config.listId, email_address: email, status });
  });
  assert.equal(route.GET, undefined);
  assert.deepEqual(
    await eligibility.campaignRecipientEligibility({ email, userId: null }, config),
    { action: "send" }
  );
  const submit = (body, destination = url) =>
    route.POST(new Request(destination, { method: "POST", body }));
  const bad = new URL(url);
  bad.searchParams.set("token", (token[0] === "z" ? "y" : "z") + token.slice(1));
  assert.equal(
    (await submit(new URLSearchParams(headers["List-Unsubscribe-Post"]), bad)).status,
    400
  );
  assert.equal((await submit(new URLSearchParams({ wrong: "One-Click" }))).status, 400);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal((await submit(new URLSearchParams(headers["List-Unsubscribe-Post"]))).status, 204);
  const multipart = new FormData();
  multipart.set("List-Unsubscribe", "One-Click");
  assert.equal((await submit(multipart)).status, 204);
  assert.equal(
    (await eligibility.campaignRecipientEligibility({ email, userId: null }, config)).action,
    "skip"
  );
});
