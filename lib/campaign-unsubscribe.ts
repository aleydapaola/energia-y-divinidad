import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

type Audience = { production: boolean; listId?: string; appUrl: string };

function key() {
  const secret = process.env.CAMPAIGN_UNSUBSCRIBE_SECRET ?? "";
  if (/^[a-f0-9]{64}$/.test(secret)) {
    return Buffer.from(secret, "hex");
  }
  throw new Error("Falta configurar la baja de Comunicaciones.");
}

function audienceBinding({ production, listId }: Audience) {
  return Buffer.from(
    `eyd:newsletter:one-click:v1:${production ? "production" : "preview"}:${listId}`
  );
}

export function campaignUnsubscribeHeaders(recipient: string, audience: Audience) {
  if (!audience.listId) {
    throw new Error("Falta configurar la audiencia de Comunicaciones.");
  }
  const member = createHash("md5").update(recipient.trim().toLowerCase()).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(audienceBinding(audience));
  const encrypted = Buffer.concat([cipher.update(member), cipher.final()]);
  const token = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
  const url = new URL("/api/newsletter/one-click", audience.appUrl);
  url.searchParams.set("token", token);
  return {
    "List-Unsubscribe": `<${url.href}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

export function campaignUnsubscribeMember(token: string, audience: Audience) {
  if (!audience.listId || !/^[a-zA-Z0-9_-]{59}$/.test(token)) {
    return null;
  }
  const secret = key();
  try {
    const bytes = Buffer.from(token, "base64url");
    if (bytes.toString("base64url") !== token) {
      return null;
    }
    const decipher = createDecipheriv("aes-256-gcm", secret, bytes.subarray(0, 12));
    decipher.setAAD(audienceBinding(audience));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("hex");
  } catch {
    return null;
  }
}
