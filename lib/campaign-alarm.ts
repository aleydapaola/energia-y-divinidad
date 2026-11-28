export type CampaignAlarm = {
  campaignId: string;
  revision: number;
  scheduledAt: number;
};

export function parseCampaignAlarm(value: Partial<CampaignAlarm> | null): CampaignAlarm | null {
  if (
    typeof value?.campaignId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(value.campaignId) ||
    typeof value.revision !== "number" ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0 ||
    typeof value.scheduledAt !== "number" ||
    !Number.isSafeInteger(value.scheduledAt) ||
    value.scheduledAt <= 0 ||
    value.scheduledAt > 8_640_000_000_000_000
  ) {
    return null;
  }
  return { campaignId: value.campaignId, revision: value.revision, scheduledAt: value.scheduledAt };
}

export class CampaignAlarmUnavailable extends Error {
  constructor() {
    super("No se pudo activar la programación. Vuelve a intentarlo.");
  }
}

export async function armCampaignAlarm(alarm: CampaignAlarm) {
  const endpoint = process.env.CAMPAIGN_SCHEDULER_URL;
  const token = process.env.CAMPAIGN_SCHEDULER_TOKEN;
  if (
    process.env.VERCEL_ENV !== "preview" ||
    process.env.VERCEL_GIT_COMMIT_REF !== "preview" ||
    !endpoint ||
    !token ||
    token.length < 32
  ) {
    throw new CampaignAlarmUnavailable();
  }
  try {
    const url = new URL(endpoint);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !/^eyd-communications-preview-scheduler\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname) ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      throw new Error();
    }
    const response = await fetch(new URL("/alarms", url), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(alarm),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3500),
    });
    const acknowledged = response.ok ? parseCampaignAlarm(await response.json()) : null;
    if (
      acknowledged?.campaignId !== alarm.campaignId ||
      acknowledged.revision !== alarm.revision ||
      acknowledged.scheduledAt !== alarm.scheduledAt
    ) {
      throw new Error();
    }
  } catch {
    throw new CampaignAlarmUnavailable();
  }
}
