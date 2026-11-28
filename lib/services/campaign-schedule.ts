import { armCampaignAlarm } from "@/lib/campaign-alarm";
import { prisma } from "@/lib/prisma";

import type { CampaignSchedule } from "@/lib/campaign-schedule";
import type { EmailCampaignStatus, Prisma } from "@prisma/client";

export const dispatchableCampaignStatuses: EmailCampaignStatus[] = [
  "QUEUED",
  "SCHEDULED",
  "SENDING",
];

export function dueCampaign(now = new Date()) {
  return {
    status: { in: dispatchableCampaignStatuses },
    OR: [{ scheduledAt: null }, { scheduledAt: { lte: now } }],
  } satisfies Prisma.EmailCampaignWhereInput;
}

type CampaignLock = {
  id: string;
  status: EmailCampaignStatus;
  scheduledAt: Date | null;
  scheduleRevision: number;
};
export async function lockCampaign(tx: Prisma.TransactionClient, id: string) {
  const [campaign] = await tx.$queryRaw<CampaignLock[]>`
    SELECT "id", "status", "scheduledAt", "scheduleRevision"
    FROM "email_campaigns" WHERE "id" = ${id} FOR UPDATE
  `;
  return campaign;
}

export function mayDispatchCampaign(
  campaign: CampaignLock | undefined,
  revision: number,
  now = new Date()
) {
  return (
    !!campaign &&
    campaign.scheduleRevision === revision &&
    dispatchableCampaignStatuses.includes(campaign.status) &&
    (!campaign.scheduledAt || campaign.scheduledAt <= now)
  );
}

export class CampaignScheduleConflict extends Error {}

export function changeCampaignSchedule(
  id: string,
  revision: number,
  command: { action: "cancel" } | { action: "reschedule"; schedule: CampaignSchedule }
) {
  return prisma.$transaction(
    async (tx) => {
      const campaign = await lockCampaign(tx, id);
      if (
        !campaign ||
        campaign.scheduleRevision !== revision ||
        !dispatchableCampaignStatuses.includes(campaign.status)
      ) {
        throw new CampaignScheduleConflict("La campaña cambió o ya no está pendiente.");
      }

      const now = new Date();
      if (command.action === "reschedule") {
        if (
          campaign.status === "SENDING" ||
          (await tx.emailCampaignRecipient.count({
            where: { campaignId: id, firstAttemptAt: { not: null } },
          }))
        ) {
          throw new CampaignScheduleConflict(
            "Ya ha comenzado el envío. Puedes cancelar los destinatarios que queden pendientes."
          );
        }
        const { scheduledAt, timeZone } = command.schedule;
        if (scheduledAt <= now) {
          throw new CampaignScheduleConflict("La nueva hora debe estar en el futuro.");
        }
        await tx.emailCampaign.update({
          where: { id },
          data: {
            scheduledAt,
            scheduleTimeZone: timeZone,
            status: "SCHEDULED",
            scheduleRevision: { increment: 1 },
          },
        });
        await tx.emailCampaignRecipient.updateMany({
          where: { campaignId: id, status: "QUEUED" },
          data: { nextAttemptAt: null, errorMessage: null },
        });
        await armCampaignAlarm({
          campaignId: id,
          revision: revision + 1,
          scheduledAt: scheduledAt.getTime(),
        });
        return;
      }

      const accepted = await tx.emailCampaignRecipient.aggregate({
        where: { campaignId: id, status: "SENT" },
        _max: { sentAt: true },
      });
      await tx.emailCampaign.update({
        where: { id },
        data: {
          status: "CANCELLED",
          scheduleRevision: { increment: 1 },
          sentAt: accepted._max.sentAt,
        },
      });
      await tx.emailCampaignRecipient.updateMany({
        where: { campaignId: id, status: "QUEUED", firstAttemptAt: null },
        data: {
          status: "SKIPPED",
          nextAttemptAt: null,
          errorMessage: "La campaña se canceló antes del envío.",
        },
      });
      await tx.emailCampaignRecipient.updateMany({
        where: {
          campaignId: id,
          status: "QUEUED",
          firstAttemptAt: { not: null },
          OR: [{ dispatchToken: null }, { nextAttemptAt: { lte: now } }],
        },
        data: {
          status: "REVIEW_REQUIRED",
          dispatchToken: null,
          nextAttemptAt: null,
          errorMessage: "Campaña cancelada con un envío anterior sin confirmar.",
        },
      });
    },
    command.action === "reschedule" ? { timeout: 8000 } : undefined
  );
}

export function reconcileCancelledCampaigns(now = new Date(), campaignId?: string) {
  return prisma.emailCampaignRecipient.updateMany({
    where: {
      campaignId,
      campaign: { status: "CANCELLED" },
      status: "QUEUED",
      dispatchToken: { not: null },
      nextAttemptAt: { lte: now },
    },
    data: {
      status: "REVIEW_REQUIRED",
      dispatchToken: null,
      nextAttemptAt: null,
      errorMessage: "El intento en curso al cancelar la campaña no se pudo confirmar.",
    },
  });
}
