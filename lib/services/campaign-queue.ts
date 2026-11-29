import { randomUUID } from "node:crypto";

import { z } from "zod";

import { shouldSimulateEmail } from "@/lib/email";
import { deliverEmail, EmailDeliveryChanged, emailDeliveryFingerprint } from "@/lib/email-delivery";
import { prisma } from "@/lib/prisma";
import {
  dispatchableCampaignStatuses,
  lockCampaign,
  mayDispatchCampaign,
} from "@/lib/services/campaign-schedule";

import { resendQuotaDelay, reserveCampaignQuota } from "./campaign-quota";

import type { EmailCampaignRecipient, Prisma } from "@prisma/client";

const LEASE_MS = 120_000;
const RETRY_MS = 60_000;
const PRE_CLAIM_DEFER_DELAYS_MS = [60_000, 120_000, 300_000, 600_000, 900_000] as const;
const PRE_CLAIM_DEFER_MARKER = /\s*\(Intento (\d+)\/\d+\)\s*$/;
// Leave a margin before Resend's 24-hour key retention expires.
const RETRY_WINDOW_MS = (24 * 60 - 5) * 60_000;
const configurationWait = "No se pudo preparar la solicitud de correo.";
const reviewReason = "No se pudo confirmar el envío anterior. Revisar antes de volver a enviar.";

type Recipient = Pick<
  EmailCampaignRecipient,
  | "id"
  | "email"
  | "campaignId"
  | "dispatchToken"
  | "dispatchSnapshot"
  | "firstAttemptAt"
  | "quotaReservedAt"
  | "attemptCount"
  | "emailLogId"
> & {
  errorMessage?: string | null;
};
type Outcome = "SENT" | "FAILED" | "SKIPPED" | "QUEUED" | "REVIEW_REQUIRED";
const snapshotSchema = z.object({
  payload: z.object({
    from: z.string(),
    to: z.string(),
    subject: z.string(),
    html: z.string(),
    headers: z.record(z.string(), z.string()).optional(),
    tags: z.array(z.object({ name: z.string(), value: z.string() })).optional(),
  }),
  fingerprint: z.string(),
  simulated: z.boolean(),
});
type Retry = { at: Date; definitive?: boolean };

export function availableRecipient(now = new Date()) {
  return {
    status: "QUEUED",
    OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
  } satisfies Prisma.EmailCampaignRecipientWhereInput;
}

export function campaignAttemptExpired(recipient: Recipient, now = Date.now()) {
  return !!recipient.firstAttemptAt && now - recipient.firstAttemptAt.getTime() >= RETRY_WINDOW_MS;
}

function resultData(status: Outcome, reason: string | null, providerMessageId?: string) {
  return {
    status,
    errorMessage: reason,
    providerMessageId,
    sentAt: status === "SENT" ? new Date() : undefined,
  };
}

async function saveOutcome(
  tx: Prisma.TransactionClient,
  where: Prisma.EmailCampaignRecipientWhereInput,
  logId: string | null,
  status: Outcome,
  reason: string | null,
  providerMessageId?: string,
  retry?: Retry
) {
  const result = resultData(status, reason, providerMessageId);
  const updated = await tx.emailCampaignRecipient.updateMany({
    where,
    data: {
      ...result,
      dispatchToken: null,
      firstAttemptAt: retry?.definitive ? null : undefined,
      nextAttemptAt: status === "QUEUED" ? (retry?.at ?? new Date(Date.now() + RETRY_MS)) : null,
    },
  });
  if (!updated.count) {
    return null;
  }
  if (logId) {
    await tx.emailLog.update({
      where: { id: logId },
      data: { ...result, status: status === "QUEUED" ? "PENDING" : status },
    });
  }
  return status;
}

function parsePreClaimDeferCount(errorMessage?: string | null): number {
  const match = errorMessage?.match(PRE_CLAIM_DEFER_MARKER);
  if (!match) {
    return 0;
  }
  const parsed = Number(match[1]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

export function postponeCampaignRecipient(
  recipient: Recipient,
  action: "skip" | "defer" | "review",
  reason: string,
  revision = 0
) {
  let status: Outcome = "QUEUED";
  let message = reason;
  let retry: Retry | undefined;

  if (action === "review" || (action === "skip" && recipient.firstAttemptAt)) {
    status = "REVIEW_REQUIRED";
    message = reviewReason;
  } else if (action === "skip") {
    status = "SKIPPED";
  } else if (action === "defer" && !recipient.firstAttemptAt) {
    const priorDefers = parsePreClaimDeferCount(recipient.errorMessage);
    const nextAttempt = priorDefers + 1;
    const baseReason = reason.replace(PRE_CLAIM_DEFER_MARKER, "").trim();
    if (nextAttempt > PRE_CLAIM_DEFER_DELAYS_MS.length) {
      status = "FAILED";
      message = `${baseReason} Se agotaron los reintentos previos al envío.`;
    } else {
      status = "QUEUED";
      message = `${baseReason} (Intento ${nextAttempt}/${PRE_CLAIM_DEFER_DELAYS_MS.length})`;
      retry = { at: new Date(Date.now() + PRE_CLAIM_DEFER_DELAYS_MS[priorDefers]) };
    }
  }

  return prisma.$transaction(async (tx) => {
    if (!mayDispatchCampaign(await lockCampaign(tx, recipient.campaignId), revision)) {
      return null;
    }
    return saveOutcome(
      tx,
      {
        id: recipient.id,
        ...availableRecipient(),
        dispatchToken: recipient.dispatchToken,
        attemptCount: recipient.attemptCount,
      },
      recipient.emailLogId,
      status,
      message,
      undefined,
      retry
    );
  });
}

export async function dispatchCampaignRecipient(
  campaignId: string,
  recipient: Recipient,
  render: () => {
    subject: string;
    html: string;
    headers?: Record<string, string>;
    tags?: Array<{ name: string; value: string }>;
  },
  revision = 0
) {
  let snapshot: z.infer<typeof snapshotSchema>;
  try {
    if (recipient.dispatchSnapshot !== null) {
      snapshot = snapshotSchema.parse(recipient.dispatchSnapshot);
    } else {
      const payload = {
        from: process.env.EMAIL_FROM || "Energía y Divinidad <noreply@energiaydivinidad.com>",
        to: recipient.email,
        ...render(),
      };
      const simulated = shouldSimulateEmail();
      if (!simulated && !process.env.RESEND_API_KEY) {
        throw new Error(configurationWait);
      }
      snapshot = {
        payload,
        simulated,
        fingerprint: simulated ? "" : emailDeliveryFingerprint(payload),
      };
    }
  } catch {
    return postponeCampaignRecipient(
      recipient,
      recipient.firstAttemptAt ? "review" : "defer",
      configurationWait,
      revision
    );
  }

  if (campaignAttemptExpired(recipient) || snapshot.simulated !== shouldSimulateEmail()) {
    return postponeCampaignRecipient(recipient, "review", reviewReason, revision);
  }

  const now = new Date();
  const token = randomUUID();
  const logId = recipient.emailLogId ?? `campaign-recipient-${recipient.id}`;
  const claim = {
    id: recipient.id,
    campaignId,
    ...availableRecipient(now),
    dispatchToken: recipient.dispatchToken,
    attemptCount: recipient.attemptCount,
  };
  const claimed = await prisma.$transaction(async (tx) => {
    // Cancellation and reprogramming must use this same campaign lock.
    if (!mayDispatchCampaign(await lockCampaign(tx, campaignId), revision, now)) {
      return null;
    }
    const quota = snapshot.simulated ? undefined : await reserveCampaignQuota(tx, recipient, now);
    if (quota?.reason) {
      return saveOutcome(tx, claim, recipient.emailLogId, "QUEUED", quota.reason, undefined, {
        at: quota.nextAttemptAt,
      });
    }
    const updated = await tx.emailCampaignRecipient.updateMany({
      where: claim,
      data: {
        dispatchToken: token,
        dispatchSnapshot: snapshot,
        firstAttemptAt: recipient.firstAttemptAt ?? now,
        quotaReservedAt: quota?.reservedAt,
        attemptCount: { increment: 1 },
        emailLogId: logId,
        nextAttemptAt: new Date(now.getTime() + LEASE_MS),
      },
    });
    if (!updated.count) {
      return null;
    }
    await tx.emailCampaign.updateMany({
      where: { id: campaignId, status: { in: ["QUEUED", "SCHEDULED"] } },
      data: { status: "SENDING" },
    });
    await tx.emailLog.upsert({
      where: { id: logId },
      create: {
        id: logId,
        to: recipient.email,
        subject: snapshot.payload.subject,
        entityType: "email_campaign",
        entityId: campaignId,
        template: "admin_campaign",
        status: "PENDING",
        metadata: { recipientId: recipient.id },
      },
      update: { status: "PENDING", errorMessage: null },
    });
    return true;
  });
  if (claimed !== true) {
    return claimed;
  }

  const finish = (
    status: Outcome,
    reason: string | null,
    providerMessageId?: string,
    retry?: Retry
  ) =>
    prisma.$transaction(async (tx) => {
      // A response from an attempt authorised before cancellation may still be recorded.
      const current = await lockCampaign(tx, campaignId);
      if (!current) {
        return null;
      }
      const cancelledRetry = status === "QUEUED" && current.status === "CANCELLED";
      const cancelledOutcome = retry?.definitive ? "SKIPPED" : "REVIEW_REQUIRED";
      const cancelledReason = retry?.definitive
        ? "La campaña se canceló sin aceptación."
        : reviewReason;
      const result = await saveOutcome(
        tx,
        { id: recipient.id, status: "QUEUED", dispatchToken: token },
        logId,
        cancelledRetry ? cancelledOutcome : status,
        cancelledRetry ? cancelledReason : reason,
        providerMessageId,
        retry
      );
      if (result === "SENT" && current.status === "CANCELLED") {
        const accepted = await tx.emailCampaignRecipient.aggregate({
          where: { campaignId, status: "SENT" },
          _max: { sentAt: true },
        });
        await tx.emailCampaign.updateMany({
          where: { id: campaignId },
          data: { sentAt: accepted._max.sentAt },
        });
      }
      return result;
    });
  if (snapshot.simulated) {
    return finish("SENT", null, "dev-mode-simulated");
  }
  if (Date.now() >= now.getTime() + LEASE_MS || campaignAttemptExpired(recipient)) {
    return finish("REVIEW_REQUIRED", reviewReason);
  }

  let response: Awaited<ReturnType<typeof deliverEmail>>;
  try {
    response = await deliverEmail(snapshot.payload, {
      idempotencyKey: `campaign-recipient/${recipient.id}`,
      expectedFingerprint: snapshot.fingerprint,
    });
  } catch (error) {
    return error instanceof EmailDeliveryChanged
      ? finish("REVIEW_REQUIRED", reviewReason)
      : finish("QUEUED", "No se obtuvo confirmación de Resend. Se reintentará el mismo envío.");
  }
  if (response.data?.id) {
    return finish("SENT", null, response.data.id);
  }
  const error = response.error;
  if (error?.name === "invalid_idempotent_request") {
    return finish("REVIEW_REQUIRED", reviewReason);
  }
  const status = error?.statusCode;
  const name = error?.name;
  if (status === 429 && (name === "daily_quota_exceeded" || name === "monthly_quota_exceeded")) {
    const at = await resendQuotaDelay(prisma, name);
    const reason =
      name === "daily_quota_exceeded"
        ? "Cupo diario de Resend agotado."
        : "Cupo mensual de Resend agotado.";
    if (!at) {
      return finish("REVIEW_REQUIRED", `${reason} Falta comprobar la fecha de reinicio.`);
    }
    return finish("QUEUED", reason, undefined, { at, definitive: !recipient.firstAttemptAt });
  }
  if (status === 429 && name === "rate_limit_exceeded") {
    const seconds = Number(response.headers?.["retry-after"]);
    const wait = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : RETRY_MS;
    return finish("QUEUED", "Resend ha limitado la frecuencia de solicitudes.", undefined, {
      at: new Date(Date.now() + wait),
      definitive: !recipient.firstAttemptAt,
    });
  }
  if (status && status >= 400 && status < 500 && ![408, 409, 429].includes(status)) {
    return recipient.firstAttemptAt
      ? finish("REVIEW_REQUIRED", reviewReason)
      : finish("FAILED", "Resend rechazó la solicitud de envío.");
  }
  return finish("QUEUED", "Resend no confirmó el envío. Se reintentará el mismo envío.");
}

export async function finishCampaignQueue(campaignId: string, revision = 0) {
  const summary = await prisma.emailCampaignRecipient.groupBy({
    by: ["status"],
    where: { campaignId },
    _count: { _all: true },
    _max: { sentAt: true },
  });
  if (summary.some(({ status }) => status === "QUEUED")) {
    return;
  }
  const errors = summary
    .filter(({ status }) => status === "FAILED" || status === "REVIEW_REQUIRED")
    .reduce((count, row) => count + row._count._all, 0);
  await prisma.emailCampaign.updateMany({
    where: {
      id: campaignId,
      scheduleRevision: revision,
      status: { in: dispatchableCampaignStatuses },
      recipients: { none: { status: "QUEUED" } },
    },
    data: {
      status: errors ? "FAILED" : "SENT",
      sentAt: summary.find(({ status }) => status === "SENT")?._max.sentAt ?? null,
      failedAt: errors ? new Date() : null,
      errorMessage: errors ? `${errors} destinatario(s) requieren revisión o fallaron` : null,
    },
  });
}
