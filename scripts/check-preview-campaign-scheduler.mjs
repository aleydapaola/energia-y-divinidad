import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Verify the shared credential without giving the Worker a valid alarm to register.
const worker = "https://eyd-communications-preview-scheduler.contacto-a85.workers.dev";

export async function checkPreviewCampaignScheduler(
  env = process.env,
  { fetchImpl = fetch, log = console.log, warn = console.warn } = {}
) {
  if (
    env.VERCEL !== "1" ||
    env.VERCEL_ENV !== "preview" ||
    env.VERCEL_GIT_COMMIT_REF !== "preview"
  ) {
    return "skipped";
  }

  const { CAMPAIGN_SCHEDULER_TOKEN: token, CAMPAIGN_SCHEDULER_URL: endpoint } = env;
  if (endpoint !== worker || !token || token.length < 32) {
    warn("Preview scheduler probe: missing or unexpected configuration.");
    return "misconfigured";
  }

  try {
    const response = await fetchImpl(new URL("/alarms", worker), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
      redirect: "error",
      signal: AbortSignal.timeout(3500),
    });
    if (response.status === 400) {
      log("Preview scheduler probe: authentication verified. No alarm was registered.");
      return "verified";
    }
    warn(`Preview scheduler probe: unexpected HTTP ${response.status}.`);
    return "unexpected-status";
  } catch {
    warn("Preview scheduler probe: Worker could not be reached.");
    return "unreachable";
  }
}

function isDirectRun() {
  if (!process.argv[1]) {
    return false;
  }
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  await checkPreviewCampaignScheduler();
}
