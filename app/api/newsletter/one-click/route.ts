import { campaignUnsubscribeMember } from "@/lib/campaign-unsubscribe";
import { newsletterGiftConfiguration } from "@/lib/newsletter-gift-config";

export const runtime = "nodejs";

function reply(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

async function isOneClick(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)(;|$)/i.test(contentType)) {
    return false;
  }
  const reader = request.body?.getReader();
  if (!reader) {
    return false;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) {
      break;
    }
    size += chunk.value.byteLength;
    if (size > 2048) {
      await reader.cancel();
      return false;
    }
    chunks.push(chunk.value);
  }
  const body = Buffer.concat(chunks);
  const form = await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  return [...form.entries()].length === 1 && form.get("List-Unsubscribe") === "One-Click";
}

export async function POST(request: Request) {
  const config = newsletterGiftConfiguration();
  if (
    !config.listUrl ||
    process.env.VERCEL_ENV !== (config.production ? "production" : "preview")
  ) {
    return reply(503);
  }
  if (!(await isOneClick(request).catch(() => false))) {
    return reply(400);
  }
  try {
    const token = new URL(request.url).searchParams.get("token") ?? "";
    const member = campaignUnsubscribeMember(token, config);
    if (!member) {
      return reply(400);
    }
    const upstream = await fetch(`${config.listUrl}/members/${member}`, {
      method: "PATCH",
      headers: {
        Authorization: `Basic ${Buffer.from(`eyd:${config.apiKey}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "unsubscribed" }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3500),
    });
    // Missing members are already outside the newsletter audience. Never create one here.
    return reply(upstream.ok || upstream.status === 404 ? 204 : 503);
  } catch {
    return reply(503);
  }
}
