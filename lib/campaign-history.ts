import { campaignBlocks, type CampaignBlock, type CampaignKind } from "@/lib/campaign-content";

import type { DeliveryStatusValue } from "@/lib/resend-webhook";

export type CampaignRecipientOutcomeKey =
  | "PENDING"
  | "ACCEPTED"
  | "DELIVERED"
  | "BOUNCED"
  | "FAILED"
  | "SKIPPED"
  | "REVIEW";

export interface CampaignRecipientCounts {
  total: number;
  pending: number;
  accepted: number;
  delivered: number;
  bounced: number;
  failed: number;
  skipped: number;
  review: number;
}

export interface CampaignSummaryItem {
  id: string;
  title: string;
  subject: string;
  kind: CampaignKind | null;
  status: string;
  audienceType: string;
  audienceName: string | null;
  createdByEmail: string;
  createdAt: string;
  queuedAt: string | null;
  scheduledAt: string | null;
  scheduleTimeZone: string | null;
  scheduleRevision: number;
  sentAt: string | null;
  failedAt: string | null;
  totalRecipients: number;
  sent: number;
  delivered: number;
  bounced: number;
  failed: number;
  queued: number;
  skipped: number;
  review: number;
}

export interface CampaignDetailAttachment {
  id: string;
  filename: string;
  size: number;
  downloadUrl: string | null;
}

export interface CampaignDetailRecipient {
  id: string;
  email: string;
  name: string | null;
  status: string;
  deliveryStatus: DeliveryStatusValue | null;
  outcomeKey: CampaignRecipientOutcomeKey;
  outcomeLabel: string;
  providerMessageId: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  bouncedAt: string | null;
  deliveryDetail: string | null;
  errorMessage: string | null;
  attemptCount: number;
}

export interface CampaignDetailView {
  id: string;
  title: string;
  subject: string;
  kind: CampaignKind | null;
  status: string;
  audienceType: string;
  audienceName: string | null;
  createdByEmail: string;
  createdAt: string;
  queuedAt: string | null;
  scheduledAt: string | null;
  scheduleTimeZone: string | null;
  scheduleRevision: number;
  sentAt: string | null;
  failedAt: string | null;
  errorMessage: string | null;
  body: string;
  blocks: CampaignBlock[];
  attachments: CampaignDetailAttachment[];
  counts: CampaignRecipientCounts;
  recipients: CampaignDetailRecipient[];
}

export const CAMPAIGN_STATUS_FILTERS = [
  "ALL",
  "SCHEDULED",
  "SENT",
  "CANCELLED",
  "DRAFT",
  "FAILED",
  "SENDING",
  "QUEUED",
] as const;

export type CampaignStatusFilter = (typeof CAMPAIGN_STATUS_FILTERS)[number];

export function normalizeCampaignStatusFilter(
  value: string | null | undefined
): CampaignStatusFilter {
  const upper = value?.trim().toUpperCase() ?? "ALL";
  return (CAMPAIGN_STATUS_FILTERS as readonly string[]).includes(upper)
    ? (upper as CampaignStatusFilter)
    : "ALL";
}

export function classifyRecipientOutcome(recipient: {
  status: string;
  deliveryStatus?: string | null;
}): { key: CampaignRecipientOutcomeKey; label: string } {
  switch (recipient.status) {
    case "QUEUED":
      return { key: "PENDING", label: "Pendiente" };
    case "SKIPPED":
      return { key: "SKIPPED", label: "Omitido" };
    case "FAILED":
      return { key: "FAILED", label: "Fallido" };
    case "REVIEW_REQUIRED":
      return { key: "REVIEW", label: "Por revisar" };
    case "SENT":
      if (recipient.deliveryStatus === "DELIVERED") {
        return { key: "DELIVERED", label: "Entregado" };
      }
      if (recipient.deliveryStatus === "BOUNCED") {
        return { key: "BOUNCED", label: "Rebotado" };
      }
      if (recipient.deliveryStatus === "FAILED") {
        return { key: "FAILED", label: "Fallido tras la aceptación" };
      }
      if (recipient.deliveryStatus === "COMPLAINED") {
        return { key: "BOUNCED", label: "Rebotado · queja de spam" };
      }
      if (recipient.deliveryStatus === "DELAYED") {
        return { key: "ACCEPTED", label: "Aceptado por Resend · entrega retrasada" };
      }
      return { key: "ACCEPTED", label: "Aceptado por Resend · entrega desconocida" };
    default:
      return { key: "PENDING", label: recipient.status };
  }
}

export function summarizeCampaignRecipients(
  recipients: ReadonlyArray<{ status: string; deliveryStatus?: string | null }>
): CampaignRecipientCounts {
  const counts: CampaignRecipientCounts = {
    total: recipients.length,
    pending: 0,
    accepted: 0,
    delivered: 0,
    bounced: 0,
    failed: 0,
    skipped: 0,
    review: 0,
  };

  for (const recipient of recipients) {
    if (recipient.status === "QUEUED") {
      counts.pending++;
    } else if (recipient.status === "FAILED") {
      counts.failed++;
    } else if (recipient.status === "SKIPPED") {
      counts.skipped++;
    } else if (recipient.status === "REVIEW_REQUIRED") {
      counts.review++;
    } else if (recipient.status === "SENT") {
      counts.accepted++;
      if (recipient.deliveryStatus === "DELIVERED") {
        counts.delivered++;
      } else if (recipient.deliveryStatus === "FAILED") {
        counts.failed++;
      } else if (
        recipient.deliveryStatus === "BOUNCED" ||
        recipient.deliveryStatus === "COMPLAINED"
      ) {
        counts.bounced++;
      }
    }
  }

  return counts;
}

/** Supports both structured campaigns and legacy plain-text campaigns. */
export function parseFrozenContentBlocks(raw: unknown): CampaignBlock[] {
  const parsed = campaignBlocks.safeParse(raw ?? []);
  return parsed.success ? parsed.data : [];
}
