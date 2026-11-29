import { Buffer } from "node:buffer";
import { timingSafeEqual } from "node:crypto";

import { assertCampaignWorkerDatabase } from "./campaign-scheduler-environment.mjs";
import { assertLocalDatabaseSafety } from "./local-database-safety.mjs";
import { parseCampaignAlarm } from "../lib/campaign-alarm";

const alarmKey = "alarm";

function previewDatabaseConfigured(env) {
  if (env.VERCEL_ENV !== "preview" || env.EMAIL_DELIVERY_MODE !== "preview") {
    return false;
  }
  try {
    assertLocalDatabaseSafety(env);
    return true;
  } catch {
    return false;
  }
}

function dispatchConfigured(env) {
  if (!env.RESEND_API_KEY || (env.VERCEL_ENV === "preview" && !env.PREVIEW_EMAIL_RECIPIENT)) {
    return false;
  }
  try {
    assertCampaignWorkerDatabase(env);
    return true;
  } catch {
    return false;
  }
}

function authorized(request, token) {
  if (typeof token !== "string" || token.length < 32) {
    return false;
  }
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

const worker = {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/ready/database") {
      if (request.method !== "GET") {
        return new Response(null, { status: 405, headers: { Allow: "GET" } });
      }
      if (!authorized(request, env.CAMPAIGN_DB_PROBE_TOKEN)) {
        return new Response(null, { status: 401 });
      }
      if (!previewDatabaseConfigured(env)) {
        return new Response(null, { status: 503 });
      }
      const id = env.CAMPAIGN_ALARM.idFromName("preview-db-readiness");
      return env.CAMPAIGN_ALARM.get(id).fetch(new Request("https://internal/ready/database"));
    }
    if (path !== "/alarms") {
      return new Response(null, { status: 404 });
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    if (!authorized(request, env.CAMPAIGN_SCHEDULER_TOKEN)) {
      return new Response(null, { status: 401 });
    }
    if (!dispatchConfigured(env)) {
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
    const path = new URL(request.url).pathname;
    if (path === "/ready/database" && request.method === "GET") {
      if (!previewDatabaseConfigured(this.env)) {
        return new Response(null, { status: 503 });
      }
      try {
        const { prisma, withCampaignPrisma } = await import("./campaign-scheduler-prisma.mjs");
        const ready = await withCampaignPrisma(this.env, () =>
          prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SET TRANSACTION READ ONLY`;
            const [result] = await tx.$queryRaw`
              SELECT current_database() = 'neondb'
                AND current_user = 'eyd_preview_campaign_worker'
                AND current_setting('transaction_read_only') = 'on' AS ready
            `;
            return result?.ready === true;
          })
        );
        return Response.json(
          { ready },
          {
            status: ready ? 200 : 503,
            headers: { "Cache-Control": "no-store" },
          }
        );
      } catch (error) {
        const code = /^P[0-9]{4}$/.test(error?.code) ? error.code : "UNKNOWN";
        console.warn("No se pudo comprobar Neon Preview", code);
        return new Response(null, { status: 503 });
      }
    }
    if (path !== "/arm" || request.method !== "POST") {
      return new Response(null, { status: 404 });
    }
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
    if (!dispatchConfigured(this.env)) {
      throw new Error("Entorno del despachador de campañas no verificado.");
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
      console.warn("El despachador de campañas se reintentará en un minuto.");
      await this.storage.setAlarm(Date.now() + 60_000);
    }
  }
}
