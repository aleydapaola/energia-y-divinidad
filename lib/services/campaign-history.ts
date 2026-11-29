import {
  classifyRecipientOutcome,
  normalizeCampaignStatusFilter,
  parseFrozenContentBlocks,
  summarizeCampaignRecipients,
  type CampaignDetailView,
  type CampaignSummaryItem,
} from "@/lib/campaign-history";
import { prisma } from "@/lib/prisma";
import { reconcilePendingResendEvents } from "@/lib/services/campaign-webhooks";

import type { EmailCampaignStatus } from "@prisma/client";

export async function listCampaignHistory(
  statusParam?: string | null,
  limit = 50
): Promise<CampaignSummaryItem[]> {
  const filter = normalizeCampaignStatusFilter(statusParam);
  const where = filter === "ALL" ? undefined : { status: filter as EmailCampaignStatus };
  const take = Math.max(1, Math.min(limit, 100));

  const query = () =>
    prisma.emailCampaign.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      include: {
        _count: { select: { recipients: true } },
        recipients: {
          select: { status: true, deliveryStatus: true, providerMessageId: true },
        },
      },
    });

  let campaigns = await query();
  const providerIds = campaigns.flatMap((campaign) =>
    campaign.recipients
      .map((recipient) => recipient.providerMessageId)
      .filter((id): id is string => Boolean(id))
  );
  if (providerIds.length > 0 && (await reconcilePendingResendEvents(providerIds)) > 0) {
    campaigns = await query();
  }

  return campaigns.map((campaign) => {
    const counts = summarizeCampaignRecipients(campaign.recipients);
    return {
      id: campaign.id,
      title: campaign.title,
      subject: campaign.subject,
      kind: campaign.kind,
      status: campaign.status,
      audienceType: campaign.audienceType,
      audienceName: campaign.audienceName,
      createdByEmail: campaign.createdByEmail,
      createdAt: campaign.createdAt.toISOString(),
      queuedAt: campaign.queuedAt?.toISOString() ?? null,
      scheduledAt: campaign.scheduledAt?.toISOString() ?? null,
      scheduleTimeZone: campaign.scheduleTimeZone,
      scheduleRevision: campaign.scheduleRevision,
      sentAt: campaign.sentAt?.toISOString() ?? null,
      failedAt: campaign.failedAt?.toISOString() ?? null,
      totalRecipients: campaign._count.recipients,
      sent: counts.accepted,
      delivered: counts.delivered,
      bounced: counts.bounced,
      failed: counts.failed,
      queued: counts.pending,
      skipped: counts.skipped,
      review: counts.review,
    };
  });
}

export async function getCampaignDetail(id: string): Promise<CampaignDetailView | null> {
  const load = () =>
    prisma.emailCampaign.findUnique({
      where: { id },
      include: {
        attachments: {
          where: { removedAt: null },
          orderBy: { createdAt: "asc" },
          select: { id: true, filename: true, size: true, downloadUrl: true },
        },
        recipients: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            email: true,
            name: true,
            status: true,
            deliveryStatus: true,
            providerMessageId: true,
            sentAt: true,
            deliveredAt: true,
            bouncedAt: true,
            deliveryDetail: true,
            errorMessage: true,
            attemptCount: true,
          },
        },
      },
    });

  let campaign = await load();
  if (!campaign) {
    return null;
  }

  const providerIds = campaign.recipients
    .map((recipient) => recipient.providerMessageId)
    .filter((messageId): messageId is string => Boolean(messageId));
  if (providerIds.length > 0 && (await reconcilePendingResendEvents(providerIds)) > 0) {
    campaign = await load();
    if (!campaign) {
      return null;
    }
  }

  const counts = summarizeCampaignRecipients(campaign.recipients);
  return {
    id: campaign.id,
    title: campaign.title,
    subject: campaign.subject,
    kind: campaign.kind,
    status: campaign.status,
    audienceType: campaign.audienceType,
    audienceName: campaign.audienceName,
    createdByEmail: campaign.createdByEmail,
    createdAt: campaign.createdAt.toISOString(),
    queuedAt: campaign.queuedAt?.toISOString() ?? null,
    scheduledAt: campaign.scheduledAt?.toISOString() ?? null,
    scheduleTimeZone: campaign.scheduleTimeZone,
    scheduleRevision: campaign.scheduleRevision,
    sentAt: campaign.sentAt?.toISOString() ?? null,
    failedAt: campaign.failedAt?.toISOString() ?? null,
    errorMessage: campaign.errorMessage,
    body: campaign.body,
    blocks: parseFrozenContentBlocks(campaign.contentBlocks),
    attachments: campaign.attachments,
    counts,
    recipients: campaign.recipients.map((recipient) => {
      const outcome = classifyRecipientOutcome(recipient);
      return {
        id: recipient.id,
        email: recipient.email,
        name: recipient.name,
        status: recipient.status,
        deliveryStatus: recipient.deliveryStatus,
        outcomeKey: outcome.key,
        outcomeLabel: outcome.label,
        providerMessageId: recipient.providerMessageId,
        sentAt: recipient.sentAt?.toISOString() ?? null,
        deliveredAt: recipient.deliveredAt?.toISOString() ?? null,
        bouncedAt: recipient.bouncedAt?.toISOString() ?? null,
        deliveryDetail: recipient.deliveryDetail,
        errorMessage: recipient.errorMessage,
        attemptCount: recipient.attemptCount,
      };
    }),
  };
}
