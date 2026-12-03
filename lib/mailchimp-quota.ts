import { readNewsletterList } from "./newsletter-list";

export const MAILCHIMP_FREE_CONTACT_LIMIT = 250;
export const MAILCHIMP_WARNING_THRESHOLD = 200;
export const MAILCHIMP_CRITICAL_THRESHOLD = 240;

export type MailchimpQuotaLevel = "ok" | "warning" | "critical" | "exceeded";

export type MailchimpAudienceStats = {
  member_count?: number;
  unsubscribe_count?: number;
  cleaned_count?: number;
};

export type MailchimpQuotaSummary = {
  limit: number;
  subscribed: number;
  unsubscribed: number;
  cleaned: number;
  /** Mailchimp Free counts subscribed + unsubscribed contacts toward the 250-contact cap. */
  totalContacts: number;
  remaining: number;
  percentUsed: number;
  level: MailchimpQuotaLevel;
};

export function evaluateMailchimpQuota(
  stats: MailchimpAudienceStats | null | undefined,
  limit = MAILCHIMP_FREE_CONTACT_LIMIT
): MailchimpQuotaSummary | null {
  if (!stats || typeof stats.member_count !== "number") {
    return null;
  }
  const subscribed = Math.max(0, Math.trunc(stats.member_count));
  const unsubscribed = Math.max(0, Math.trunc(stats.unsubscribe_count ?? 0));
  const cleaned = Math.max(0, Math.trunc(stats.cleaned_count ?? 0));
  const totalContacts = subscribed + unsubscribed;
  const remaining = Math.max(0, limit - totalContacts);
  const percentUsed = limit > 0 ? Math.min(100, Math.round((totalContacts / limit) * 100)) : 100;

  let level: MailchimpQuotaLevel = "ok";
  if (totalContacts >= limit) {
    level = "exceeded";
  } else if (totalContacts >= MAILCHIMP_CRITICAL_THRESHOLD) {
    level = "critical";
  } else if (totalContacts >= MAILCHIMP_WARNING_THRESHOLD) {
    level = "warning";
  }

  return {
    limit,
    subscribed,
    unsubscribed,
    cleaned,
    totalContacts,
    remaining,
    percentUsed,
    level,
  };
}

export async function readMailchimpQuotaSafe(): Promise<MailchimpQuotaSummary | null> {
  try {
    const { list } = await readNewsletterList();
    return evaluateMailchimpQuota(list.stats);
  } catch {
    return null;
  }
}
