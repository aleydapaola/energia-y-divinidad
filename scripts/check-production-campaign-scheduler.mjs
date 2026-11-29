import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  assertCampaignProductionDatabase,
  campaignWorkerOrigins,
} from "./campaign-scheduler-environment.mjs";

export async function checkProductionCampaignScheduler(
  env = process.env,
  { fetchImpl = fetch, log = console.log, warn = console.warn } = {}
) {
  if (
    env.VERCEL !== "1" ||
    env.VERCEL_ENV !== "production" ||
    env.VERCEL_GIT_COMMIT_REF !== "main" ||
    env.CAMPAIGN_DISPATCH_ENABLED !== "false"
  ) {
    return "skipped";
  }

  const worker = campaignWorkerOrigins.production;
  const { CAMPAIGN_SCHEDULER_URL: endpoint, CAMPAIGN_SCHEDULER_TOKEN: token } = env;
  try {
    assertCampaignProductionDatabase(env);
    if (endpoint !== worker || !token || token.length < 32) {
      throw new Error("Production scheduler configuration is incomplete.");
    }
  } catch {
    warn("Production scheduler probe: missing or unexpected configuration.");
    return "misconfigured";
  }

  try {
    const response = await fetchImpl(new URL("/ready/database", worker), {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 200 && (await response.json())?.ready === true) {
      log("Production scheduler probe: authenticated read-only database check verified.");
      return "verified";
    }
    warn(`Production scheduler probe: readiness not confirmed (HTTP ${response.status}).`);
    return "not-ready";
  } catch {
    warn("Production scheduler probe: readiness response unavailable.");
    return "unreachable";
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await checkProductionCampaignScheduler();
  process.exitCode = result === "verified" || result === "skipped" ? 0 : 1;
}
