import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminSession } from "@/lib/admin-auth";
import { CampaignAlarmUnavailable } from "@/lib/campaign-alarm";
import { campaignAudienceInput } from "@/lib/campaign-audience-input";
import { campaignMessage } from "@/lib/campaign-content";
import { resolveCampaignSchedule } from "@/lib/campaign-schedule";
import { prisma } from "@/lib/prisma";
import {
  CampaignAudienceChanged,
  createEmailCampaign,
  findCampaignSubmission,
  processEmailCampaignBatch,
} from "@/lib/services/email-campaigns";

export const maxDuration = 300;

const scheduleInput = z.object({
  localDateTime: z.string().max(16),
  timeZone: z.string().max(100),
});

export async function GET() {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const campaigns = await prisma.emailCampaign.findMany({
    orderBy: { createdAt: "desc" },
    take: 30,
    include: {
      _count: { select: { recipients: true } },
      recipients: {
        select: { status: true },
      },
    },
  });

  return NextResponse.json(
    campaigns.map((campaign) => {
      const sent = campaign.recipients.filter((recipient) => recipient.status === "SENT").length;
      const failed = campaign.recipients.filter(
        (recipient) => recipient.status === "FAILED"
      ).length;
      const queued = campaign.recipients.filter(
        (recipient) => recipient.status === "QUEUED"
      ).length;

      return {
        id: campaign.id,
        title: campaign.title,
        subject: campaign.subject,
        status: campaign.status,
        audienceType: campaign.audienceType,
        audienceName: campaign.audienceName,
        createdByEmail: campaign.createdByEmail,
        createdAt: campaign.createdAt.toISOString(),
        queuedAt: campaign.queuedAt?.toISOString() ?? null,
        scheduledAt: campaign.scheduledAt?.toISOString() ?? null,
        scheduleTimeZone: campaign.scheduleTimeZone,
        scheduleRevision: campaign.scheduleRevision,
        sentAt: campaign.sentAt?.toISOString() ?? null,
        failedAt: campaign.failedAt?.toISOString() ?? null,
        totalRecipients: campaign._count.recipients,
        sent,
        failed,
        queued,
        review: campaign.recipients.filter((recipient) => recipient.status === "REVIEW_REQUIRED")
          .length,
      };
    })
  );
}

function startFirstBatch(campaignId: string) {
  after(async () => {
    try {
      await processEmailCampaignBatch(undefined, campaignId);
    } catch {
      console.error("No se pudo completar el primer lote de la campaña.");
    }
  });
}

export async function POST(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const submissionKey = body.submissionKey;
    const wantsSchedule = body.schedule != null;
    const usesSubmissionKey = wantsSchedule || body.sendNow === true;
    if (wantsSchedule && body.sendNow === true) {
      return NextResponse.json({ error: "Elige envío inmediato o programado." }, { status: 400 });
    }
    if (
      usesSubmissionKey &&
      (typeof submissionKey !== "string" ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(submissionKey))
    ) {
      return NextResponse.json({ error: "Identificador de envío inválido" }, { status: 400 });
    }
    const requestKey = usesSubmissionKey ? (submissionKey as string) : undefined;
    const existing = requestKey ? await findCampaignSubmission(session.user.id, requestKey) : null;
    if (existing) {
      if (body.sendNow === true && !existing.scheduledAt) {
        startFirstBatch(existing.id);
      }
      return NextResponse.json({
        ok: true,
        campaignId: existing.id,
        recipients: existing._count.recipients,
        alreadyQueued: true,
        scheduledAt: existing.scheduledAt,
        scheduleTimeZone: existing.scheduleTimeZone,
      });
    }

    const schedule = wantsSchedule
      ? resolveCampaignSchedule(scheduleInput.parse(body.schedule))
      : undefined;
    const message = campaignMessage.parse(body);
    const audience = campaignAudienceInput.parse(body);
    if (
      typeof body.audienceFingerprint !== "string" ||
      !/^[a-f0-9]{64}$/.test(body.audienceFingerprint)
    ) {
      return NextResponse.json(
        { error: "Previsualiza y confirma la audiencia antes de continuar" },
        { status: 400 }
      );
    }
    const draft =
      typeof body.draft?.id === "string" &&
      typeof body.draft?.updatedAt === "string" &&
      Number.isFinite(Date.parse(body.draft.updatedAt))
        ? { id: body.draft.id, updatedAt: body.draft.updatedAt }
        : undefined;
    if (body.draft && !draft) {
      return NextResponse.json({ error: "Borrador inválido" }, { status: 400 });
    }
    let campaign;
    try {
      campaign = await createEmailCampaign({
        createdById: session.user.id,
        createdByEmail: session.user.email,
        title: String(body.title || ""),
        ...message,
        draft,
        ...audience,
        audienceFingerprint: body.audienceFingerprint,
        submissionKey: requestKey,
        schedule,
      });
    } catch (error) {
      const previous = requestKey
        ? await findCampaignSubmission(session.user.id, requestKey)
        : null;
      if (previous) {
        if (body.sendNow === true && !previous.scheduledAt) {
          startFirstBatch(previous.id);
        }
        return NextResponse.json({
          ok: true,
          campaignId: previous.id,
          recipients: previous._count.recipients,
          alreadyQueued: true,
          scheduledAt: previous.scheduledAt,
          scheduleTimeZone: previous.scheduleTimeZone,
        });
      }
      throw error;
    }

    if (body.sendNow === true) {
      startFirstBatch(campaign.id);
    }

    return NextResponse.json({
      ok: true,
      campaignId: campaign.id,
      recipients: campaign._count.recipients,
      scheduledAt: campaign.scheduledAt,
      scheduleTimeZone: campaign.scheduleTimeZone,
    });
  } catch (error) {
    if (error instanceof CampaignAlarmUnavailable) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof CampaignAudienceChanged) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error creando campaña" },
      { status: 400 }
    );
  }
}
