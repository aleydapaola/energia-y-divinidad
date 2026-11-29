import { NextRequest, NextResponse } from "next/server";

import {
  classifyResendWebhookScope,
  parseResendWebhookEvent,
  resendWebhookSecret,
  verifyResendWebhookSignature,
} from "@/lib/resend-webhook";
import { recordResendWebhookEvent } from "@/lib/services/campaign-webhooks";

export const runtime = "nodejs";
export const maxDuration = 60;
const MAX_BODY_BYTES = 65536;

export async function POST(request: NextRequest) {
  const secret = resendWebhookSecret();
  if (!secret) {
    return NextResponse.json({ error: "Webhook no configurado" }, { status: 503 });
  }

  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json")) {
    return NextResponse.json({ error: "Formato no admitido" }, { status: 415 });
  }

  const svixId = request.headers.get("svix-id");
  const svixTimestamp = request.headers.get("svix-timestamp");
  const svixSignature = request.headers.get("svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const reader = request.body?.getReader();
  if (!reader) {
    return NextResponse.json({ error: "Evento inválido" }, { status: 400 });
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) {
        break;
      }
      size += next.value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return NextResponse.json({ error: "Evento demasiado grande" }, { status: 413 });
      }
      chunks.push(next.value);
    }
  } catch {
    return NextResponse.json({ error: "Evento inválido" }, { status: 400 });
  }

  const raw = Buffer.concat(chunks);
  if (
    !verifyResendWebhookSignature(
      raw,
      { id: svixId, timestamp: svixTimestamp, signature: svixSignature },
      secret
    )
  ) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  let event;
  try {
    event = parseResendWebhookEvent(raw.toString("utf8"), svixId);
  } catch {
    return NextResponse.json({ error: "Evento inválido" }, { status: 400 });
  }

  if (!event) {
    return NextResponse.json({ received: true });
  }

  const scope = classifyResendWebhookScope(event);
  if (scope === "ignore") {
    return NextResponse.json({ received: true, ignored: true });
  }

  try {
    const result = await recordResendWebhookEvent(event, { allowEarly: scope === "match" });
    return NextResponse.json({ received: true, ...result });
  } catch {
    // Allow Resend to retry transient failures without logging payloads, emails or secrets.
    return NextResponse.json({ error: "Evento pendiente de reintento" }, { status: 503 });
  }
}
