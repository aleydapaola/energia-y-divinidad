import { prisma } from "@/lib/prisma";
import { finishCampaignQueue } from "@/lib/services/campaign-queue";
import {
  dispatchableCampaignStatuses,
  reconcileCancelledCampaigns,
} from "@/lib/services/campaign-schedule";
import { processEmailCampaignBatch } from "@/lib/services/email-campaigns";

import type { CampaignAlarm } from "@/lib/campaign-alarm";

const confirmationGrace = 30_000;

export async function processCampaignAlarm(alarm: CampaignAlarm) {
  const now = Date.now();
  if (alarm.scheduledAt > now) {
    return alarm.scheduledAt;
  }
  const campaign = await prisma.emailCampaign.findUnique({
    where: { id: alarm.campaignId },
    select: { status: true, scheduleRevision: true, scheduledAt: true },
  });

  if (campaign?.status === "CANCELLED") {
    await reconcileCancelledCampaigns(new Date(now), alarm.campaignId);
  } else if (!campaign || campaign.scheduleRevision < alarm.revision) {
    // The alarm can fire before the transaction that armed it has committed.
    return now < alarm.scheduledAt + confirmationGrace ? now + 3000 : null;
  } else if (
    campaign.scheduleRevision !== alarm.revision ||
    campaign.scheduledAt?.getTime() !== alarm.scheduledAt ||
    !dispatchableCampaignStatuses.includes(campaign.status)
  ) {
    return null;
  } else {
    await processEmailCampaignBatch(10, alarm.campaignId, alarm.revision);
  }

  const next = await prisma.emailCampaignRecipient.findFirst({
    where: {
      campaignId: alarm.campaignId,
      status: "QUEUED",
      campaign: {
        OR: [
          { status: "CANCELLED" },
          { scheduleRevision: alarm.revision, scheduledAt: new Date(alarm.scheduledAt) },
        ],
      },
    },
    select: { nextAttemptAt: true },
    orderBy: { nextAttemptAt: { sort: "asc", nulls: "first" } },
  });
  if (!next) {
    await finishCampaignQueue(alarm.campaignId, alarm.revision);
    return null;
  }
  return Math.max(Date.now() + 250, next.nextAttemptAt?.getTime() ?? 0);
}
