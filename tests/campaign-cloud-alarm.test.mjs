/* eslint-disable require-await -- In-memory Durable Object adapter. */
import assert from "node:assert/strict";
import { test } from "node:test";

import worker, { CampaignAlarmProbe } from "../scripts/campaign-alarm-probe.mjs";

test("the authenticated Preview probe arms an alarm and records it once", async (t) => {
  const start = 1_800_000_000_000;
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const values = new Map();
  let alarmAt;
  const storage = {
    get: async (key) => values.get(key),
    put: async (key, value) => values.set(key, value),
    setAlarm: async (timestamp) => {
      alarmAt = timestamp;
    },
    transaction: (run) => run(storage),
  };
  const object = new CampaignAlarmProbe({ storage });
  const token = "synthetic-test-key-communications-alarm";
  const env = {
    CAMPAIGN_ALARM_PROBE_TOKEN: token,
    PROBE: { idFromName: (name) => name, get: () => object },
  };
  const invoke = (method, body, key = token) =>
    worker.fetch(
      new Request("https://example.test/probe", {
        method,
        headers: { authorization: `Bearer ${key}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env
    );

  assert.equal((await invoke("GET", undefined, "wrong")).status, 401);
  assert.equal(await (await invoke("GET")).json(), null);
  assert.equal((await invoke("POST", { scheduledAt: start })).status, 400);
  const scheduledAt = start + 60_000;
  assert.equal((await invoke("POST", { scheduledAt })).status, 202);
  assert.equal(alarmAt, scheduledAt);
  assert.equal((await invoke("POST", { scheduledAt })).status, 200);
  assert.equal((await invoke("POST", { scheduledAt: scheduledAt + 1000 })).status, 409);

  await object.alarm();
  assert.deepEqual(await (await invoke("GET")).json(), { scheduledAt, firedAt: null });
  t.mock.timers.setTime(scheduledAt + 100);
  await object.alarm();
  const fired = { scheduledAt, firedAt: scheduledAt + 100 };
  assert.deepEqual(await (await invoke("GET")).json(), fired);
  t.mock.timers.setTime(scheduledAt + 500);
  await object.alarm();
  assert.deepEqual(await (await invoke("GET")).json(), fired);
});
