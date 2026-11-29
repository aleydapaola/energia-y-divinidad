import { NextResponse } from "next/server";

import { requireAdminSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import {
  campaignQuotaDay,
  campaignResendUsageInput,
  lockCampaignQuota,
} from "@/lib/services/campaign-quota";

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  if (!(await requireAdminSession())) {
    return respond({ error: "No autorizado" }, 403);
  }
  const parsed = campaignResendUsageInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success || Date.parse(parsed.data.monthlyResetsAt) <= Date.now()) {
    return respond({ error: "Revisa las cifras y la fecha de reinicio en UTC." }, 400);
  }

  const usage = await prisma.$transaction(async (tx) => {
    await lockCampaignQuota(tx);
    const now = new Date();
    const utcDay = campaignQuotaDay(now);
    const data = {
      ...parsed.data,
      monthlyResetsAt: new Date(parsed.data.monthlyResetsAt),
      checkedAt: now,
    };
    return tx.campaignResendUsage.upsert({
      where: { utcDay },
      create: { ...data, utcDay },
      update: data,
    });
  });
  return respond({ usage });
}
