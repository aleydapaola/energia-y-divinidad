import { z } from "zod";

import type { Prisma } from "@prisma/client";

export const CAMPAIGN_DAILY_LIMIT = 70;
const oneDay = 86_400_000;
export const campaignResendUsageInput = z.object({
  dailyUsed: z.number().int().min(0).max(100),
  monthlyRemaining: z.number().int().min(0).max(3000),
  monthlyResetsAt: z.string().datetime(),
});

function utcDayStart(now: Date) {
  return new Date(Math.floor(+now / oneDay) * oneDay);
}

export function campaignQuotaDay(now: Date) {
  return now.toISOString().slice(0, 10);
}

export function lockCampaignQuota(tx: Prisma.TransactionClient) {
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('eyd:campaign:daily-quota'))`;
}

export async function readCampaignResendUsage(
  db: Pick<Prisma.TransactionClient, "campaignResendUsage">,
  now: Date
) {
  const usage = await db.campaignResendUsage.findUnique({
    where: { utcDay: campaignQuotaDay(now) },
  });
  return usage && usage.monthlyResetsAt > now ? usage : null;
}

export function campaignQuota(
  now: Date,
  usage: { dailyUsed: number; monthlyRemaining: number } | null,
  env = process.env
) {
  const start = utcDayStart(now);
  const reset = new Date(+start + oneDay);
  const daily = usage ? Math.max(0, CAMPAIGN_DAILY_LIMIT - usage.dailyUsed) : CAMPAIGN_DAILY_LIMIT;
  const limit = usage ? Math.min(daily, usage.monthlyRemaining) : daily;
  return { start, reset, limit, verified: Boolean(usage) || env.VERCEL_ENV !== "production" };
}

export async function reserveCampaignQuota(
  tx: Prisma.TransactionClient,
  recipient: { quotaReservedAt: Date | null; firstAttemptAt: Date | null },
  now: Date
) {
  // The caller records this reservation in its claim before this lock is released.
  await lockCampaignQuota(tx);
  const checkedAt = new Date();
  const usage = await readCampaignResendUsage(tx, checkedAt);
  const quota = campaignQuota(checkedAt, usage);
  if (!quota.verified) {
    return {
      reason: "Falta verificar el cupo de Resend de hoy.",
      nextAttemptAt: new Date(+checkedAt + 900_000),
    };
  }
  const previous = recipient.quotaReservedAt ?? recipient.firstAttemptAt;
  if (previous && previous >= quota.start) {
    return { reservedAt: previous };
  }
  const used = await tx.emailCampaignRecipient.count({
    where: {
      OR: [
        { quotaReservedAt: { gte: quota.start } },
        { quotaReservedAt: null, firstAttemptAt: { gte: quota.start } },
      ],
    },
  });
  if (used >= quota.limit) {
    if (usage && used >= usage.monthlyRemaining) {
      return { reason: "Cupo mensual de Resend agotado.", nextAttemptAt: usage.monthlyResetsAt };
    }
    return { reason: "Cupo diario reservado para avisos de la web.", nextAttemptAt: quota.reset };
  }
  return { reservedAt: now < quota.start ? quota.start : now };
}

export async function resendQuotaDelay(
  db: Pick<Prisma.TransactionClient, "campaignResendUsage">,
  reason: string,
  now = new Date()
) {
  if (reason === "daily_quota_exceeded") {
    return new Date(+utcDayStart(now) + oneDay);
  }
  const usage = await readCampaignResendUsage(db, now);
  return usage?.monthlyResetsAt ?? null;
}
