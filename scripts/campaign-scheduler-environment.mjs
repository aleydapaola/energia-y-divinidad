import { assertLocalDatabaseSafety, isPreviewDatabaseHost } from "./local-database-safety.mjs";

export const campaignWorkerOrigins = Object.freeze({
  preview: "https://eyd-communications-preview-scheduler.contacto-a85.workers.dev",
  production: "https://eyd-communications-production-scheduler.contacto-a85.workers.dev",
});

function campaignProductionEnabled(env) {
  return (
    env.VERCEL === "1" &&
    env.VERCEL_ENV === "production" &&
    env.VERCEL_GIT_COMMIT_REF === "main" &&
    env.EMAIL_DELIVERY_MODE !== "preview" &&
    env.CAMPAIGN_DISPATCH_ENABLED === "true"
  );
}

export function campaignDispatchAllowed(env, worker = false) {
  if (env.VERCEL_ENV !== "production") {
    return true;
  }
  try {
    if (worker) {
      assertCampaignWorkerDatabase(env);
      return true;
    }
    if (campaignProductionEnabled(env)) {
      assertCampaignProductionDatabase(env);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function campaignSchedulerOrigin(env) {
  const { VERCEL_ENV: environment, VERCEL_GIT_COMMIT_REF: branch } = env;
  if (
    (environment !== "preview" || branch !== "preview") &&
    (environment !== "production" || !campaignDispatchAllowed(env))
  ) {
    return undefined;
  }
  const origin = campaignWorkerOrigins[environment];
  return [origin, `${origin}/`].includes(env.CAMPAIGN_SCHEDULER_URL) ? origin : undefined;
}

export function assertCampaignProductionDatabase(env) {
  const { CAMPAIGN_PRODUCTION_DATABASE_HOST: host } = env;
  if (
    !host ||
    !/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(host) ||
    isPreviewDatabaseHost(host)
  ) {
    throw new Error("Falta verificar el servidor de Neon de Producción para Comunicaciones.");
  }
  for (const value of [env.DATABASE_URL, env.DIRECT_URL].filter(Boolean)) {
    const url = new URL(value);
    const hostname = url.hostname.replace(/-pooler(?=\.)/, "");
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      hostname !== host ||
      (url.port && url.port !== "5432") ||
      url.pathname !== "/neondb" ||
      !["require", "verify-ca", "verify-full"].includes(url.searchParams.get("sslmode")) ||
      [...url.searchParams.keys()].some((key) => ["host", "hostaddr"].includes(key.toLowerCase()))
    ) {
      throw new Error("La conexión de Comunicaciones no corresponde a Neon de Producción.");
    }
  }
  if (!env.DATABASE_URL) {
    throw new Error("Falta configurar Neon de Producción para Comunicaciones.");
  }
}

export function assertCampaignDriveDatabase(env, environment) {
  if (environment === "preview") {
    assertLocalDatabaseSafety(env);
  } else {
    assertCampaignProductionDatabase(env);
  }
}

export function assertCampaignWorkerDatabase(env, { forReadiness = false } = {}) {
  if (env.VERCEL_ENV === "preview" && env.EMAIL_DELIVERY_MODE === "preview") {
    assertLocalDatabaseSafety(env);
    return "eyd_preview_campaign_worker";
  }
  if (
    env.VERCEL_ENV !== "production" ||
    env.CAMPAIGN_WORKER_ENV !== "production" ||
    env.EMAIL_DELIVERY_MODE !== "production" ||
    env.CAMPAIGN_DISPATCH_ENABLED !== (forReadiness ? "false" : "true") ||
    env.PREVIEW_EMAIL_RECIPIENT
  ) {
    throw new Error("Entorno del Worker de Comunicaciones no verificado.");
  }
  assertCampaignProductionDatabase(env);
  const role = "eyd_production_campaign_worker";
  if (new URL(env.DATABASE_URL).username !== role) {
    throw new Error("El Worker requiere el rol limitado de Comunicaciones de Producción.");
  }
  return role;
}
