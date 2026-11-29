import { EmailCampaignStatus, EmailRecipientStatus, Prisma } from "@prisma/client";

import { armCampaignAlarm } from "@/lib/campaign-alarm";
import { campaignBlocks, type CampaignBlock, type CampaignKind } from "@/lib/campaign-content";
import { sendEmailWithLogging } from "@/lib/email";
import {
  emailAudienceFingerprint,
  getAudienceName,
  resolveEmailAudience,
} from "@/lib/email-audiences";
import { prisma } from "@/lib/prisma";
import { campaignResendTags } from "@/lib/resend-webhook";
import {
  campaignNewsletterSettings,
  campaignRecipientEligibility,
} from "@/lib/services/campaign-consent";
import { campaignDownloads } from "@/lib/services/campaign-drive";
import {
  availableRecipient,
  campaignAttemptExpired,
  dispatchCampaignRecipient,
  finishCampaignQueue,
  postponeCampaignRecipient,
} from "@/lib/services/campaign-queue";
import { dueCampaign, reconcileCancelledCampaigns } from "@/lib/services/campaign-schedule";
import { campaignDispatchAllowed } from "@/scripts/campaign-scheduler-environment.mjs";

import { campaignUnsubscribeHeaders } from "../campaign-unsubscribe";

import type { CampaignAudienceInput } from "@/lib/campaign-audience-input";
import type { CampaignSchedule } from "@/lib/campaign-schedule";

const DEFAULT_BATCH_SIZE = 25;
type CampaignDownloads = Awaited<ReturnType<typeof campaignDownloads>>;
type NewsletterSettings = Awaited<ReturnType<typeof campaignNewsletterSettings>>;
const APP_URL =
  process.env.NEXTAUTH_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  "https://www.energiaydivinidad.com";
const LOGO_URL = "https://energia-y-divinidad.vercel.app/images/logoNoBackground.png";
const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "contacto@energiaydivinidad.com";

export interface CreateEmailCampaignInput extends CampaignAudienceInput {
  createdById: string;
  createdByEmail: string;
  title: string;
  subject: string;
  body: string;
  blocks?: CampaignBlock[];
  kind: CampaignKind;
  submissionKey?: string;
  schedule?: CampaignSchedule;
  draft?: { id: string; updatedAt: string };
  audienceFingerprint: string;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function linkifyEscapedText(value: string) {
  const escaped = escapeHtml(value);
  return escaped.replace(
    /(https?:\/\/[^\s<]+|www\.[^\s<]+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi,
    (match) => {
      let href = `https://${match}`;
      if (match.includes("@")) {
        href = `mailto:${match}`;
      } else if (match.startsWith("http")) {
        href = match;
      }

      return `<a href="${href}" style="color:#4944a4;text-decoration:underline;text-decoration-color:#c8b8d4;">${match}</a>`;
    }
  );
}

function renderMessageBlocks(body: string) {
  return body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const isBulletList = lines.length > 1 && lines.every((line) => /^[-*]\s+/.test(line));

      if (isBulletList) {
        return `
          <ul style="margin:0 0 22px;padding:0 0 0 22px;color:#654177;">
            ${lines
              .map((line) => line.replace(/^[-*]\s+/, ""))
              .map(
                (line) =>
                  `<li style="margin:0 0 10px;font-size:16px;line-height:1.7;color:#654177;">${linkifyEscapedText(line)}</li>`
              )
              .join("")}
          </ul>
        `;
      }

      return `
        <p style="margin:0 0 20px;font-size:16px;line-height:1.75;color:#654177;">
          ${lines.map((line) => linkifyEscapedText(line)).join("<br />")}
        </p>
      `;
    })
    .join("");
}

export function renderCampaignHtml(params: {
  subject: string;
  body: string;
  previewName?: string | null;
  newsletterFooter?: NewsletterSettings["footer"];
  attachments?: CampaignDownloads;
  blocks?: CampaignBlock[];
}) {
  const safeSubject = escapeHtml(params.subject);
  const greeting = params.previewName ? `Hola ${escapeHtml(params.previewName)},` : "Hola,";
  const extraBlocks = (params.blocks ?? []).map((block) => {
    const url = escapeHtml(block.url);
    if (block.type === "link") {
      return `<p style="margin:0 0 20px;overflow-wrap:anywhere"><a href="${url}" style="color:#4944a4">${escapeHtml(block.label)}</a></p>`;
    }
    return `<p style="margin:0 0 20px"><img src="${url}" alt="${escapeHtml(block.alt)}" style="display:block;width:100%;max-width:560px;height:auto" /></p>`;
  });
  const downloads = (params.attachments ?? []).map(
    ({ filename, downloadUrl }) =>
      `<p style="margin:0 0 20px"><strong>${escapeHtml(filename)}</strong><br /><a href="${escapeHtml(downloadUrl)}" style="color:#4944a4">Descargar</a></p>`
  );
  const messageBlocks =
    renderMessageBlocks(params.body) + extraBlocks.join("") + downloads.join("");
  const year = new Date().getFullYear();
  const footer = params.newsletterFooter;
  const footerContent = footer
    ? `Recibes este newsletter porque estás en nuestra lista de suscripción.<br />${escapeHtml(footer.postalAddress)}<br />
      <a href="${escapeHtml(footer.unsubscribeUrl)}" style="color:#654177">Darme de baja</a>`
    : "Este correo se envía porque tienes una relación activa con la web.";

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${safeSubject}</title>
      </head>
      <body style="margin:0;padding:0;background-color:#f8f0f5;font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;color:#654177;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;background-color:#f8f0f5;">
          <tr>
            <td align="center" style="padding:40px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:640px;border-collapse:collapse;">
                <tr>
                  <td align="center" style="padding:24px 0 30px;">
                    <a href="${APP_URL}" style="text-decoration:none;">
                      <img src="${LOGO_URL}" alt="Energía y Divinidad" style="display:block;max-width:190px;height:auto;border:0;" />
                    </a>
                  </td>
                </tr>
                <tr>
                  <td style="background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 14px rgba(101,65,119,0.10);border:1px solid #eaddec;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;">
                      <tr>
                        <td style="padding:32px 38px 28px;background-color:#654177;">
                          <p style="margin:0 0 10px;font-size:13px;letter-spacing:0;text-transform:uppercase;color:#f8f0f5;font-weight:600;">
                            Energía y Divinidad
                          </p>
                          <h1 style="margin:0;font-size:26px;line-height:1.35;color:#ffffff;font-weight:600;">
                            ${safeSubject}
                          </h1>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:30px 22px;overflow-wrap:anywhere;">
                          <p style="margin:0 0 20px;font-size:18px;line-height:1.6;color:#654177;font-weight:600;">
                            ${greeting}
                          </p>
                          ${messageBlocks}
                          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:30px;">
                            <tr>
                              <td style="padding:22px;background-color:#fdf8ff;border-radius:12px;border:1px solid #e9d8f4;">
                                <p style="margin:0 0 8px;font-size:15px;line-height:1.6;color:#654177;">
                                  Con cariño y luz,
                                </p>
                                <p style="margin:0;font-size:17px;line-height:1.5;color:#8A4BAF;font-weight:700;">
                                  Aleyda Paola
                                </p>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:28px 18px 0;">
                    <p style="margin:0 0 10px;font-size:12px;line-height:1.6;color:#999999;">
                      © ${year} Energía y Divinidad. Todos los derechos reservados.
                    </p>
                    <p style="margin:0;font-size:12px;line-height:1.6;color:#999999;">
                      ${footerContent}
                      <br />
                      ¿Preguntas? <a href="mailto:${CONTACT_EMAIL}" style="color:#8A4BAF;text-decoration:none;">${CONTACT_EMAIL}</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}

function validateCampaignInput(input: CreateEmailCampaignInput) {
  if (!input.title.trim()) {
    throw new Error("El título interno es requerido");
  }
  if (!input.subject.trim()) {
    throw new Error("El asunto es requerido");
  }
  if (!input.body.trim()) {
    throw new Error("El cuerpo del email es requerido");
  }
  if (
    input.audienceType !== "ALL_USERS" &&
    input.audienceType !== "SELECTED_USERS" &&
    input.audienceType !== "MANUAL_EMAILS" &&
    input.audienceType !== "COMBINED" &&
    !input.audienceId
  ) {
    throw new Error("Selecciona una audiencia");
  }
}

export async function previewCampaignAudience(params: CampaignAudienceInput) {
  const recipients = await resolveEmailAudience(params);
  return {
    count: recipients.length,
    fingerprint: emailAudienceFingerprint(recipients),
    recipients: recipients.slice(0, 25),
  };
}

export class CampaignAudienceChanged extends Error {
  constructor() {
    super("La audiencia cambió. Previsualízala y confirma de nuevo.");
  }
}

export function findCampaignSubmission(createdById: string, submissionKey: string) {
  return prisma.emailCampaign.findFirst({
    where: { createdById, submissionKey },
    select: {
      id: true,
      scheduledAt: true,
      scheduleTimeZone: true,
      _count: { select: { recipients: true } },
    },
  });
}

export async function createEmailCampaign(input: CreateEmailCampaignInput) {
  validateCampaignInput(input);

  const recipients = await resolveEmailAudience(input);
  if (input.audienceFingerprint !== emailAudienceFingerprint(recipients)) {
    throw new CampaignAudienceChanged();
  }
  if (!recipients.length) {
    throw new Error("La audiencia no tiene destinatarios");
  }
  const audienceName = await getAudienceName(input);

  const data = {
    submissionKey: input.submissionKey,
    title: input.title.trim(),
    subject: input.subject.trim(),
    body: input.body.trim(),
    contentBlocks: input.blocks ?? [],
    kind: input.kind,
    status: input.schedule ? EmailCampaignStatus.SCHEDULED : EmailCampaignStatus.QUEUED,
    scheduledAt: input.schedule?.scheduledAt,
    scheduleTimeZone: input.schedule?.timeZone,
    audienceType: input.audienceType,
    audienceId: input.audienceId,
    audienceName,
    audienceMeta:
      input.audienceType === "SELECTED_USERS" || input.audienceType === "COMBINED"
        ? ({
            userIds: input.userIds ?? [],
            groups: input.groups ?? [],
          } satisfies Prisma.InputJsonValue)
        : undefined,
    queuedAt: new Date(),
  };
  const recipientRows = recipients.map((recipient) => ({
    userId: recipient.userId,
    email: recipient.email,
    name: recipient.name,
    status: EmailRecipientStatus.QUEUED,
  }));
  const include = { _count: { select: { recipients: true } } } as const;
  const draft = input.draft;
  const schedule = input.schedule;
  async function armBeforeCommit(campaign: { id: string; scheduleRevision: number }) {
    if (schedule) {
      await armCampaignAlarm({
        campaignId: campaign.id,
        revision: campaign.scheduleRevision,
        scheduledAt: schedule.scheduledAt.getTime(),
      });
    }
  }

  if (draft) {
    const attachments = await campaignDownloads(draft.id);
    return prisma.$transaction(
      async (tx) => {
        const updated = await tx.emailCampaign.updateMany({
          where: { id: draft.id, status: "DRAFT", updatedAt: new Date(draft.updatedAt) },
          data,
        });
        if (!updated.count) {
          throw new Error("El borrador cambió. Vuelve a abrirlo antes de crear la campaña.");
        }
        const currentAttachments = await tx.campaignAttachment.findMany({
          where: { campaignId: draft.id, removedAt: null },
          select: { id: true, downloadUrl: true },
        });
        if (
          currentAttachments.length !== attachments.length ||
          currentAttachments.some(
            (item) =>
              !attachments.some(
                (verified) => verified.id === item.id && verified.downloadUrl === item.downloadUrl
              )
          )
        ) {
          throw new Error(
            "Los PDF del borrador cambiaron. Revisa los adjuntos antes de confirmar."
          );
        }
        await tx.emailCampaignRecipient.createMany({
          data: recipientRows.map((recipient) => ({ ...recipient, campaignId: draft.id })),
        });
        const campaign = await tx.emailCampaign.findUniqueOrThrow({
          where: { id: draft.id },
          include,
        });
        await armBeforeCommit(campaign);
        return campaign;
      },
      schedule && { timeout: 8000 }
    );
  }

  const create = (db: Prisma.TransactionClient) =>
    db.emailCampaign.create({
      data: {
        ...data,
        createdById: input.createdById,
        createdByEmail: input.createdByEmail,
        recipients: { createMany: { data: recipientRows } },
      },
      include,
    });
  if (!schedule) {
    return create(prisma);
  }
  return prisma.$transaction(
    async (tx) => {
      const campaign = await create(tx);
      await armBeforeCommit(campaign);
      return campaign;
    },
    { timeout: 8000 }
  );
}

export async function resolveCampaignFooter(kind: CampaignKind) {
  return kind === "NEWSLETTER" ? (await campaignNewsletterSettings()).footer : undefined;
}

export async function sendCampaignTestEmail(params: {
  to: string;
  kind: CampaignKind;
  subject: string;
  body: string;
  campaignId?: string;
  attachments?: CampaignDownloads;
  blocks?: CampaignBlock[];
}) {
  const newsletter = params.kind === "NEWSLETTER" ? await campaignNewsletterSettings() : undefined;
  const html = renderCampaignHtml({
    subject: `[Prueba] ${params.subject}`,
    body: params.body,
    previewName: "Aleyda",
    newsletterFooter: newsletter?.footer,
    attachments: params.attachments,
    blocks: params.blocks,
  });

  const result = await sendEmailWithLogging({
    to: params.to,
    subject: `[Prueba] ${params.subject}`,
    template: "admin_campaign_test",
    html,
    ...(newsletter && { headers: campaignUnsubscribeHeaders(params.to, newsletter.config) }),
    entityType: params.campaignId ? "email_campaign" : undefined,
    entityId: params.campaignId,
    metadata: { originalSubject: params.subject },
  });

  if (params.campaignId && result.success) {
    await prisma.emailCampaign.updateMany({
      where: { id: params.campaignId },
      data: { testSentAt: new Date() },
    });
  }

  return result;
}

export async function processEmailCampaignBatch(
  batchSize = DEFAULT_BATCH_SIZE,
  campaignId?: string,
  scheduleRevision?: number
) {
  const result = {
    processed: 0,
    successful: 0,
    failed: 0,
    skipped: 0,
    deferred: 0,
    review: 0,
    campaignId: null as string | null,
  };
  if (scheduleRevision !== undefined && !campaignId) {
    return result;
  }
  if (!campaignDispatchAllowed(process.env, scheduleRevision !== undefined)) {
    return result;
  }
  if (!campaignId) {
    await reconcileCancelledCampaigns();
  }
  const now = new Date();
  const available = availableRecipient(now);
  const campaign = await prisma.emailCampaign.findFirst({
    where: {
      id: campaignId,
      scheduleRevision,
      ...dueCampaign(now),
      ...(process.env.VERCEL_ENV === "production" && scheduleRevision === undefined
        ? { scheduledAt: null }
        : {}),
      ...(scheduleRevision !== undefined ? { scheduledAt: { lte: now } } : {}),
      recipients: { some: available },
    },
    orderBy: [{ scheduledAt: { sort: "asc", nulls: "last" } }, { queuedAt: "asc" }],
    include: {
      recipients: {
        where: available,
        orderBy: { createdAt: "asc" },
        take: batchSize,
      },
    },
  });
  if (!campaign) {
    return result;
  }
  result.campaignId = campaign.id;
  const revision = campaign.scheduleRevision;

  function count(status: Awaited<ReturnType<typeof postponeCampaignRecipient>>) {
    if (!status) {
      return;
    }
    result.processed++;
    switch (status) {
      case "SENT":
        result.successful++;
        break;
      case "FAILED":
        result.failed++;
        break;
      case "SKIPPED":
        result.skipped++;
        break;
      case "QUEUED":
        result.deferred++;
        break;
      case "REVIEW_REQUIRED":
        result.review++;
        break;
    }
  }

  const recipients: typeof campaign.recipients = [];
  for (const recipient of campaign.recipients) {
    if (campaignAttemptExpired(recipient)) {
      count(
        await postponeCampaignRecipient(
          recipient,
          "review",
          "Venció el plazo de reintento.",
          revision
        )
      );
    } else {
      recipients.push(recipient);
    }
  }
  if (!recipients.length) {
    await finishCampaignQueue(campaign.id, revision);
    return result;
  }

  let attachments: CampaignDownloads;
  try {
    attachments = await campaignDownloads(campaign.id, {
      verifyRemote: scheduleRevision === undefined,
    });
  } catch {
    for (const recipient of recipients) {
      count(
        await postponeCampaignRecipient(
          recipient,
          "defer",
          "No se pudo verificar la descarga de los PDF en Google Drive.",
          revision
        )
      );
    }
    return result;
  }

  let newsletter: NewsletterSettings | undefined;
  if (campaign.kind === "NEWSLETTER") {
    try {
      newsletter = await campaignNewsletterSettings();
    } catch {
      for (const recipient of recipients) {
        count(
          await postponeCampaignRecipient(
            recipient,
            "defer",
            "No se pudo verificar la audiencia de Mailchimp.",
            revision
          )
        );
      }
      return result;
    }
  }

  for (const recipient of recipients) {
    const eligibility = await campaignRecipientEligibility(recipient, newsletter?.config);
    if (eligibility.action !== "send") {
      count(
        await postponeCampaignRecipient(recipient, eligibility.action, eligibility.reason, revision)
      );
      continue;
    }
    count(
      await dispatchCampaignRecipient(
        campaign.id,
        recipient,
        () => ({
          subject: campaign.subject,
          tags: campaignResendTags(),
          ...(newsletter && {
            headers: campaignUnsubscribeHeaders(recipient.email, newsletter.config),
          }),
          html: renderCampaignHtml({
            subject: campaign.subject,
            body: campaign.body,
            previewName: recipient.name,
            newsletterFooter: newsletter?.footer,
            attachments,
            blocks: campaignBlocks.parse(campaign.contentBlocks ?? undefined),
          }),
        }),
        revision
      )
    );
  }

  await finishCampaignQueue(campaign.id, revision);
  return result;
}
