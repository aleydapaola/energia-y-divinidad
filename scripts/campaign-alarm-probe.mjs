import { Buffer } from "node:buffer";
import { timingSafeEqual } from "node:crypto";

const stateKey = "probe";
const probeHeaders = { "x-eyd-alarm-probe": "1" };

function authorized(request, token) {
  if (typeof token !== "string" || token.length < 32) {
    return false;
  }
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

const worker = {
  fetch(request, env) {
    if (new URL(request.url).pathname !== "/probe") {
      return new Response(null, { status: 404, headers: probeHeaders });
    }
    if (!authorized(request, env.CAMPAIGN_ALARM_PROBE_TOKEN)) {
      return new Response(null, { status: 401, headers: probeHeaders });
    }
    return env.PROBE.get(env.PROBE.idFromName("preview")).fetch(request);
  },
};

export default worker;

// Standalone Preview probe for task 0.3. It stores only its own timestamps.
export class CampaignAlarmProbe {
  constructor(state) {
    this.storage = state.storage;
  }

  async fetch(request) {
    if (request.method === "GET") {
      return Response.json((await this.storage.get(stateKey)) ?? null);
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    }

    const body = await request.json().catch(() => null);
    const scheduledAt = body?.scheduledAt;
    const now = Date.now();
    if (
      !Number.isSafeInteger(scheduledAt) ||
      scheduledAt < now + 10_000 ||
      scheduledAt > now + 300_000
    ) {
      return Response.json(
        { error: "scheduledAt debe estar entre 10 y 300 segundos en el futuro" },
        { status: 400 }
      );
    }

    return this.storage.transaction(async (tx) => {
      const previous = await tx.get(stateKey);
      if (previous?.scheduledAt === scheduledAt) {
        return Response.json(previous);
      }
      if (previous?.firedAt === null) {
        return Response.json(previous, { status: 409 });
      }
      const state = { scheduledAt, firedAt: null };
      await tx.put(stateKey, state);
      await tx.setAlarm(scheduledAt);
      return Response.json(state, { status: 202 });
    });
  }

  async alarm() {
    await this.storage.transaction(async (tx) => {
      const state = await tx.get(stateKey);
      if (!state || state.firedAt !== null) {
        return;
      }
      const firedAt = Date.now();
      if (firedAt < state.scheduledAt) {
        await tx.setAlarm(state.scheduledAt);
        return;
      }
      await tx.put(stateKey, { ...state, firedAt });
    });
  }
}
