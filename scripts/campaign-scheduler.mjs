import { Buffer } from "node:buffer";
import { timingSafeEqual } from "node:crypto";

import { assertLocalDatabaseSafety } from "./local-database-safety.mjs";
import { parseCampaignAlarm } from "../lib/campaign-alarm";

const alarmKey = "alarm";

function previewConfigured(env) {
  if (
    env.VERCEL_ENV !== "preview" ||
    env.EMAIL_DELIVERY_MODE !== "preview" ||
    !env.PREVIEW_EMAIL_RECIPIENT ||
    !env.RESEND_API_KEY
  ) {
    return false;
  }
  try {
    assertLocalDatabaseSafety(env);
    return true;
  } catch {
    return false;
  }
}

const worker = {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/alarms") {
      return new Response(null, { status: 404 });
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    const token = env.CAMPAIGN_SCHEDULER_TOKEN;
    const provided = Buffer.from(request.headers.get("authorization") ?? "");
    const expected = Buffer.from(`Bearer ${token}`);
    if (
      typeof token !== "string" ||
      token.length < 32 ||
      provided.length !== expected.length ||
      !timingSafeEqual(provided, expected)
    ) {
      return new Response(null, { status: 401 });
    }
    if (!previewConfigured(env)) {
      return new Response(null, { status: 503 });
    }
    const alarm = parseCampaignAlarm(await request.json().catch(() => null));
    if (!alarm || alarm.scheduledAt <= Date.now()) {
      return new Response(null, { status: 400 });
    }
    const name = `${alarm.campaignId}/${alarm.revision}/${alarm.scheduledAt}`;
    return env.CAMPAIGN_ALARM.get(env.CAMPAIGN_ALARM.idFromName(name)).fetch(
      new Request("https://internal/arm", { method: "POST", body: JSON.stringify(alarm) })
    );
  },
};

export default worker;

export class CampaignAlarmClock {
  constructor(state, env) {
    this.storage = state.storage;
    this.env = env;
  }

  async fetch(request) {
    const alarm = parseCampaignAlarm(await request.json());
    if (!alarm) {
      return new Response(null, { status: 400 });
    }
    await this.storage.transaction(async (tx) => {
      if (await tx.get(alarmKey)) {
        return;
      }
      await tx.put(alarmKey, alarm);
      await tx.setAlarm(alarm.scheduledAt);
    });
    return Response.json(alarm, { status: 202 });
  }

  async alarm() {
    const alarm = await this.storage.get(alarmKey);
    if (!alarm) {
      return;
    }
    if (!previewConfigured(this.env)) {
      throw new Error("Entorno del despachador de Preview no verificado.");
    }
    try {
      const [{ processCampaignAlarm }, { withCampaignPrisma }] = await Promise.all([
        import("../lib/services/campaign-alarm-dispatch"),
        import("./campaign-scheduler-prisma.mjs"),
      ]);
      const next = await withCampaignPrisma(this.env, () => processCampaignAlarm(alarm));
      if (next === null) {
        await this.storage.delete(alarmKey);
        return;
      }
      await this.storage.setAlarm(next);
    } catch {
      console.warn("El despachador de Preview se reintentará en un minuto.");
      await this.storage.setAlarm(Date.now() + 60_000);
    }
  }
}
