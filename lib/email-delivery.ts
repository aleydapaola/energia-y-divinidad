import { createHash } from "node:crypto";

import { Resend } from "resend";
import { z } from "zod";

type EmailPayload = Parameters<Resend["emails"]["send"]>[0];

export function previewEmailRecipient() {
  const recipient = z.string().email().safeParse(process.env.PREVIEW_EMAIL_RECIPIENT);
  if (!recipient.success) {
    throw new Error("Preview email recipient is not configured");
  }
  return recipient.data;
}

/** All outgoing emails share the same recipient boundary in Preview and local work. */
function routeEmail(payload: EmailPayload) {
  let message = payload;
  if (process.env.VERCEL_ENV !== "production" || process.env.EMAIL_DELIVERY_MODE === "preview") {
    const recipient = previewEmailRecipient();
    message = {
      ...payload,
      to: recipient,
      cc: undefined,
      bcc: undefined,
      replyTo: recipient,
      subject: `[PREVIEW] ${payload.subject || "Correo de prueba"}`,
      from:
        process.env.PREVIEW_EMAIL_FROM ||
        payload.from ||
        "Energía y Divinidad <noreply@energiaydivinidad.com>",
    };
  }
  return message;
}

function fingerprint(message: EmailPayload) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        process.env.RESEND_API_KEY ?? "",
        message.from,
        message.to,
        message.subject,
        message.replyTo,
        message.cc,
        message.bcc,
        message.html,
        message.text,
        ...(message.headers ? [Object.entries(message.headers).sort()] : []),
        ...(message.tags?.length
          ? [
              message.tags
                .map((tag) => [tag.name, tag.value])
                .sort(([a], [b]) => a.localeCompare(b)),
            ]
          : []),
      ])
    )
    .digest("hex");
}

export function emailDeliveryFingerprint(payload: EmailPayload) {
  return fingerprint(routeEmail(payload));
}

export class EmailDeliveryChanged extends Error {}

/** All outgoing emails share the same recipient boundary in Preview and local work. */
export async function deliverEmail(
  payload: EmailPayload,
  options?: { idempotencyKey?: string; expectedFingerprint?: string }
) {
  const message = routeEmail(payload);
  if (options?.expectedFingerprint && options.expectedFingerprint !== fingerprint(message)) {
    throw new EmailDeliveryChanged("Cambió la configuración del correo de este intento.");
  }
  if (!process.env.RESEND_API_KEY) {
    throw new Error("Email provider is not configured");
  }
  const sendOptions = options?.idempotencyKey
    ? { idempotencyKey: options.idempotencyKey }
    : undefined;
  const response = await new Resend(process.env.RESEND_API_KEY).emails.send(message, sendOptions);
  return response;
}
