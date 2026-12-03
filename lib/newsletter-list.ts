import { z } from "zod";

import { newsletterGiftConfiguration } from "./newsletter-gift-config";

const listSchema = z.object({
  id: z.string(),
  name: z.string(),
  subscribe_url_long: z.string(),
  campaign_defaults: z.object({
    from_email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((value) => value.toLowerCase()),
  }),
  contact: z.object({
    company: z.string().optional(),
    address1: z.string().min(1),
    address2: z.string().optional(),
    city: z.string().min(1),
    state: z.string().optional(),
    zip: z.string().optional(),
    country: z.string().min(1),
  }),
  stats: z
    .object({
      member_count: z.number().int().min(0).optional(),
      unsubscribe_count: z.number().int().min(0).optional(),
      cleaned_count: z.number().int().min(0).optional(),
    })
    .optional(),
});

export async function readNewsletterList(config = newsletterGiftConfiguration()) {
  if (!config.mailchimpConfigured || !config.listUrl) {
    throw Error("Newsletter unavailable");
  }
  const r = await fetch(
    `${config.listUrl}?fields=id,name,contact,campaign_defaults,subscribe_url_long,stats.member_count,stats.unsubscribe_count,stats.cleaned_count`,
    {
      headers: { Authorization: `Basic ${Buffer.from(`eyd:${config.apiKey}`).toString("base64")}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    }
  );
  if (!r.ok) {
    throw Error("Newsletter unavailable");
  }
  const list = listSchema.parse(await r.json());
  const name = list.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (
    list.id !== config.listId ||
    !/energia.*divinidad/.test(name) ||
    !list.campaign_defaults.from_email.endsWith("@energiaydivinidad.com") ||
    (config.production ? /pruebas|no real|preview/.test(name) : !/pruebas.*no real/.test(name))
  ) {
    throw Error("Newsletter audience mismatch");
  }
  const signup = new URL(list.subscribe_url_long);
  const owner = signup.searchParams.get("u");
  if (
    signup.protocol !== "https:" ||
    !signup.hostname.endsWith(".list-manage.com") ||
    signup.username ||
    signup.password ||
    signup.port ||
    !owner ||
    !/^[a-f0-9]{20,40}$/.test(owner) ||
    signup.searchParams.get("id") !== config.listId
  ) {
    throw Error("Newsletter audience mismatch");
  }
  const unsubscribe = new URL("/unsubscribe", signup.origin);
  unsubscribe.searchParams.set("u", owner);
  unsubscribe.searchParams.set("id", list.id);
  const postalAddress = [
    list.contact.company,
    list.contact.address1,
    list.contact.address2,
    list.contact.city,
    list.contact.state,
    list.contact.zip,
    list.contact.country,
  ]
    .filter(Boolean)
    .join(", ");
  return { list, unsubscribeUrl: unsubscribe.toString(), postalAddress };
}
