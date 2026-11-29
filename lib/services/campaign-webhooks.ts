import { prisma } from "@/lib/prisma";
import {
  resolveDeliveryTransition,
  type DeliveryStatusValue,
  type ParsedResendWebhookEvent,
} from "@/lib/resend-webhook";

import type { Prisma } from "@prisma/client";

type RecipientDeliveryRow = {
  id: string;
  deliveryStatus: DeliveryStatusValue | null;
  deliveredAt: Date | null;
  bouncedAt: Date | null;
  deliveryEventAt: Date | null;
  deliveryDetail: string | null;
};

async function applyEventToMatchingRecipients(
  tx: Prisma.TransactionClient,
  event: Pick<
    ParsedResendWebhookEvent,
    "providerMessageId" | "eventType" | "eventCreatedAt" | "detail"
  >
): Promise<boolean> {
  if (!event.providerMessageId) {
    return false;
  }
  const recipients = await tx.emailCampaignRecipient.findMany({
    where: { providerMessageId: event.providerMessageId },
    select: {
      id: true,
      deliveryStatus: true,
      deliveredAt: true,
      bouncedAt: true,
      deliveryEventAt: true,
      deliveryDetail: true,
    },
  });
  if (recipients.length === 0) {
    return false;
  }

  for (const recipient of recipients as RecipientDeliveryRow[]) {
    const next = resolveDeliveryTransition(recipient, event);
    if (next) {
      await tx.emailCampaignRecipient.update({
        where: { id: recipient.id },
        data: {
          deliveryStatus: next.deliveryStatus,
          deliveredAt: next.deliveredAt,
          bouncedAt: next.bouncedAt,
          deliveryEventAt: next.deliveryEventAt,
          deliveryDetail: next.deliveryDetail,
        },
      });
    }
  }
  return true;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function recordResendWebhookEvent(
  event: ParsedResendWebhookEvent,
  options: { allowEarly?: boolean } = {}
): Promise<{ duplicate: boolean; reconciled: boolean; ignored?: boolean }> {
  const allowEarly = options.allowEarly ?? true;
  try {
    return await prisma.$transaction(async (tx) => {
      if (!allowEarly) {
        if (!event.providerMessageId) {
          return { duplicate: false, reconciled: false, ignored: true };
        }
        const existingRecipient = await tx.emailCampaignRecipient.findMany({
          where: { providerMessageId: event.providerMessageId },
          select: { id: true },
        });
        if (existingRecipient.length === 0) {
          return { duplicate: false, reconciled: false, ignored: true };
        }
      }

      const created = await tx.resendWebhookEvent.create({
        data: {
          svixId: event.svixId,
          eventType: event.eventType,
          providerMessageId: event.providerMessageId,
          eventCreatedAt: event.eventCreatedAt,
          detail: event.detail,
        },
        select: { id: true },
      });

      const matched = await applyEventToMatchingRecipients(tx, event);
      if (matched) {
        await tx.resendWebhookEvent.update({
          where: { id: created.id },
          data: { reconciledAt: new Date() },
        });
      }
      return { duplicate: false, reconciled: matched };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { duplicate: true, reconciled: false };
    }
    throw error;
  }
}

/**
 * Reconciles webhook events that arrived before providerMessageId was persisted.
 * Safe to invoke on administrative reads or after batch persistence in Next.js.
 */
export function reconcilePendingResendEvents(providerMessageIds: string[]): Promise<number> {
  const uniqueIds = Array.from(new Set(providerMessageIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return Promise.resolve(0);
  }

  return prisma.$transaction(async (tx) => {
    const pending = await tx.resendWebhookEvent.findMany({
      where: {
        providerMessageId: { in: uniqueIds },
        reconciledAt: null,
      },
      orderBy: [{ eventCreatedAt: "asc" }, { receivedAt: "asc" }],
      select: {
        id: true,
        eventType: true,
        providerMessageId: true,
        eventCreatedAt: true,
        detail: true,
      },
    });
    if (pending.length === 0) {
      return 0;
    }

    let applied = 0;
    for (const event of pending) {
      const matched = await applyEventToMatchingRecipients(tx, event);
      if (matched) {
        await tx.resendWebhookEvent.update({
          where: { id: event.id },
          data: { reconciledAt: new Date() },
        });
        applied++;
      }
    }
    return applied;
  });
}
