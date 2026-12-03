import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const quotaMod = load("lib/mailchimp-quota.ts");

test("Mailchimp Free quota evaluates ok, warning, critical, and exceeded thresholds", () => {
  assert.equal(quotaMod.evaluateMailchimpQuota(null), null);
  assert.equal(quotaMod.evaluateMailchimpQuota({}), null);

  const ok = quotaMod.evaluateMailchimpQuota({
    member_count: 42,
    unsubscribe_count: 8,
    cleaned_count: 5,
  });
  assert.deepEqual(ok, {
    limit: 250,
    subscribed: 42,
    unsubscribed: 8,
    cleaned: 5,
    totalContacts: 50,
    remaining: 200,
    percentUsed: 20,
    level: "ok",
  });

  const warning = quotaMod.evaluateMailchimpQuota({ member_count: 185, unsubscribe_count: 15 });
  assert.equal(warning.totalContacts, 200);
  assert.equal(warning.level, "warning");
  assert.equal(warning.remaining, 50);

  const critical = quotaMod.evaluateMailchimpQuota({ member_count: 230, unsubscribe_count: 10 });
  assert.equal(critical.totalContacts, 240);
  assert.equal(critical.level, "critical");
  assert.equal(critical.remaining, 10);

  const exceeded = quotaMod.evaluateMailchimpQuota({ member_count: 245, unsubscribe_count: 12 });
  assert.equal(exceeded.totalContacts, 257);
  assert.equal(exceeded.level, "exceeded");
  assert.equal(exceeded.remaining, 0);
  assert.equal(exceeded.percentUsed, 100);
});

test("next.config.ts disables Vercel Image Optimization to protect Hobby free tier", () => {
  const configText = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(configText, /unoptimized:\s*true/);
});
