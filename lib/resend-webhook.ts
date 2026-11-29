import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

export type DeliveryStatusValue = "DELIVERED" | "BOUNCED" | "COMPLAINED" | "DELAYED" | "FAILED";

export interface ParsedResendWebhookEvent {
  svixId: string;
  eventType: string;
  providerMessageId: string | null;
  eventCreatedAt: Date;
  detail: string | null;
}

export interface RecipientDeliveryState {
  deliveryStatus: DeliveryStatusValue | null;
  deliveredAt: Date | null;
  bouncedAt: Date | null;
  deliveryEventAt: Date | null;
  deliveryDetail: string | null;
}

const MAX_TOLERANCE_SECONDS = 300;
const STATUS_RANK: Record<DeliveryStatusValue, number> = {
  DELAYED: 1,
  DELIVERED: 2,
  FAILED: 3,
  COMPLAINED: 4,
  BOUNCED: 5,
};

const webhookPayloadSchema = z.object({
  type: z.string().trim().min(1).max(64),
  created_at: z.string().trim().min(1).max(64),
  data: z
    .object({
      email_id: z.string().trim().min(1).max(128).optional(),
      bounce: z
        .object({
          message: z.string().optional(),
          type: z.string().optional(),
          subType: z.string().optional(),
        })
        .optional(),
      failed: z
        .object({
          reason: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
});

function decodeSigningKey(secret: string | undefined): Buffer | null {
  if (!secret || !secret.startsWith("whsec_")) {
    return null;
  }
  const encoded = secret.slice("whsec_".length).trim();
  if (!encoded || !/^[A-Za-z0-9+/=]+$/.test(encoded)) {
    return null;
  }
  const key = Buffer.from(encoded, "base64");
  return key.byteLength >= 16 ? key : null;
}

/** Keep Preview and Production webhook secrets strictly separated. */
export function resendWebhookSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const secret =
    env.VERCEL_ENV === "production" ? env.RESEND_WEBHOOK_SECRET : env.PREVIEW_RESEND_WEBHOOK_SECRET;
  return secret && decodeSigningKey(secret) ? secret : null;
}

export function verifyResendWebhookSignature(
  rawBody: Buffer,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  secret: string,
  nowMs = Date.now()
): boolean {
  const key = decodeSigningKey(secret);
  const { id, timestamp, signature } = headers;
  if (!key || !id || !timestamp || !signature) {
    return false;
  }
  if (id.length > 128 || /[\r\n\s]/.test(id) || !/^\d{9,12}$/.test(timestamp)) {
    return false;
  }
  const tsSeconds = Number(timestamp);
  if (!Number.isSafeInteger(tsSeconds)) {
    return false;
  }
  const nowSeconds = Math.floor(nowMs / 1000);
  if (Math.abs(nowSeconds - tsSeconds) > MAX_TOLERANCE_SECONDS) {
    return false;
  }

  const signedContent = `${id}.${timestamp}.${rawBody.toString("utf8")}`;
  const expected = createHmac("sha256", key).update(signedContent, "utf8").digest();

  const entries = signature
    .trim()
    .split(/\s+/)
    .filter((entry) => entry.startsWith("v1,"));
  for (const entry of entries) {
    const candidateB64 = entry.slice(3);
    if (!candidateB64 || !/^[A-Za-z0-9+/=]+$/.test(candidateB64)) {
      continue;
    }
    const provided = Buffer.from(candidateB64, "base64");
    if (provided.length === expected.length && timingSafeEqual(provided, expected)) {
      return true;
    }
  }
  return false;
}

function extractDetail(data: z.infer<typeof webhookPayloadSchema>["data"]): string | null {
  const raw =
    data?.bounce?.message ||
    data?.failed?.reason ||
    [data?.bounce?.type, data?.bounce?.subType].filter(Boolean).join(" / ");
  const clean = raw?.trim();
  return clean ? clean.slice(0, 300) : null;
}

export function parseResendWebhookEvent(
  rawBody: string,
  svixId: string
): ParsedResendWebhookEvent | null {
  const parsed = webhookPayloadSchema.parse(JSON.parse(rawBody));
  if (!parsed.type.startsWith("email.")) {
    return null;
  }
  const createdMs = Date.parse(parsed.created_at);
  if (!Number.isFinite(createdMs)) {
    throw new Error("Fecha de evento inválida");
  }
  return {
    svixId,
    eventType: parsed.type,
    providerMessageId: parsed.data?.email_id ?? null,
    eventCreatedAt: new Date(createdMs),
    detail: extractDetail(parsed.data),
  };
}

export function mapResendEventToDeliveryStatus(eventType: string): DeliveryStatusValue | null {
  switch (eventType) {
    case "email.delivered":
      return "DELIVERED";
    case "email.failed":
      return "FAILED";
    case "email.bounced":
      return "BOUNCED";
    case "email.complained":
      return "COMPLAINED";
    case "email.delivery_delayed":
      return "DELAYED";
    default:
      return null;
  }
}

/**
 * Deterministic delivery transition tolerant to duplicate and out-of-order webhooks.
 * Returns null when the incoming event must not modify the stored delivery state.
 */
export function resolveDeliveryTransition(
  current: RecipientDeliveryState,
  incoming: Pick<ParsedResendWebhookEvent, "eventType" | "eventCreatedAt" | "detail">
): RecipientDeliveryState | null {
  const nextStatus = mapResendEventToDeliveryStatus(incoming.eventType);
  if (!nextStatus) {
    return null;
  }

  const currentRank = current.deliveryStatus ? STATUS_RANK[current.deliveryStatus] : 0;
  const incomingRank = STATUS_RANK[nextStatus];
  const next: RecipientDeliveryState = { ...current };
  let changed = false;

  if (
    nextStatus === "DELIVERED" &&
    (!next.deliveredAt || incoming.eventCreatedAt > next.deliveredAt)
  ) {
    next.deliveredAt = incoming.eventCreatedAt;
    changed = true;
  }
  if (
    (nextStatus === "BOUNCED" || nextStatus === "COMPLAINED") &&
    (!next.bouncedAt || incoming.eventCreatedAt > next.bouncedAt)
  ) {
    next.bouncedAt = incoming.eventCreatedAt;
    changed = true;
  }

  const shouldAdvanceStatus =
    incomingRank > currentRank ||
    (incomingRank === currentRank &&
      (!current.deliveryEventAt || incoming.eventCreatedAt >= current.deliveryEventAt));

  if (shouldAdvanceStatus) {
    if (
      next.deliveryStatus !== nextStatus ||
      next.deliveryEventAt?.getTime() !== incoming.eventCreatedAt.getTime() ||
      (incoming.detail && next.deliveryDetail !== incoming.detail)
    ) {
      next.deliveryStatus = nextStatus;
      next.deliveryEventAt = incoming.eventCreatedAt;
      if (incoming.detail) {
        next.deliveryDetail = incoming.detail;
      } else if (nextStatus === "DELIVERED" || nextStatus === "FAILED") {
        next.deliveryDetail = null;
      }
      changed = true;
    }
  }

  return changed ? next : null;
}
