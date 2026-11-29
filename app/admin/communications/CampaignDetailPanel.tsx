"use client";

import { ExternalLink, FileText, X } from "lucide-react";

import { formatCampaignSchedule } from "@/lib/campaign-schedule";

import type { CampaignDetailView } from "@/lib/campaign-history";

const statusLabels: Record<string, string> = {
  SCHEDULED: "Programada",
  CANCELLED: "Cancelada",
  SENDING: "En proceso",
  QUEUED: "Pendiente",
  DRAFT: "Borrador",
  SENT: "Procesada",
  FAILED: "Con incidencias",
};

const kindLabels: Record<string, string> = {
  NEWSLETTER: "Newsletter",
  OPERATIONAL: "Aviso operativo",
};

const outcomeStyles: Record<string, string> = {
  DELIVERED: "bg-green-50 text-green-800 border-green-200",
  ACCEPTED: "bg-blue-50 text-blue-800 border-blue-200",
  BOUNCED: "bg-red-50 text-red-800 border-red-200",
  FAILED: "bg-red-50 text-red-800 border-red-200",
  SKIPPED: "bg-amber-50 text-amber-800 border-amber-200",
  REVIEW: "bg-amber-50 text-amber-800 border-amber-200",
  PENDING: "bg-gray-100 text-gray-700 border-gray-200",
};

function formatDate(iso: string | null, timeZone: string | null): string {
  if (!iso) {
    return "—";
  }
  if (timeZone) {
    return formatCampaignSchedule(iso, timeZone);
  }
  return new Date(iso).toLocaleString("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

export function CampaignDetailPanel({
  detail,
  onClose,
}: {
  detail: CampaignDetailView;
  onClose: () => void;
}) {
  const links = detail.blocks.filter((block) => block.type === "link");
  const images = detail.blocks.filter((block) => block.type === "image");

  return (
    <section
      aria-label="Detalle de campaña"
      className="min-w-0 rounded-xl border border-[#d8c7e3] bg-white p-4 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 pb-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#f8f0f5] px-2.5 py-1 text-xs font-medium text-[#654177]">
              {statusLabels[detail.status] ?? detail.status}
            </span>
            <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs text-gray-700">
              {detail.kind ? (kindLabels[detail.kind] ?? detail.kind) : "Histórica"}
            </span>
          </div>
          <h3 className="font-gazeta text-xl text-[#654177] break-words">
            {detail.title || detail.subject}
          </h3>
          <p className="text-sm text-gray-700 break-words">
            <span className="font-medium">Asunto:</span> {detail.subject}
          </p>
          <p className="text-xs text-gray-500 break-words">
            Audiencia: {detail.audienceName || detail.audienceType} · Creada por{" "}
            {detail.createdByEmail}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-gray-300 px-3 text-sm text-gray-700 hover:bg-gray-50"
        >
          <X className="h-4 w-4" />
          Cerrar detalle
        </button>
      </div>

      <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-lg bg-gray-50 p-3">
          <dt className="text-xs text-gray-500">Fecha prevista</dt>
          <dd className="mt-0.5 font-medium text-gray-900 break-words">
            {formatDate(detail.scheduledAt, detail.scheduleTimeZone)}
          </dd>
        </div>
        <div className="rounded-lg bg-gray-50 p-3">
          <dt className="text-xs text-gray-500">Aceptación en Resend</dt>
          <dd className="mt-0.5 font-medium text-gray-900 break-words">
            {formatDate(detail.sentAt, detail.scheduleTimeZone)}
          </dd>
        </div>
        <div className="rounded-lg bg-gray-50 p-3">
          <dt className="text-xs text-gray-500">Creada</dt>
          <dd className="mt-0.5 font-medium text-gray-900 break-words">
            {formatDate(detail.createdAt, detail.scheduleTimeZone)}
          </dd>
        </div>
      </dl>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {[
          { label: "Total", value: detail.counts.total },
          { label: "Pendientes", value: detail.counts.pending },
          { label: "Aceptados", value: detail.counts.accepted },
          { label: "Entregados", value: detail.counts.delivered },
          { label: "Rebotados", value: detail.counts.bounced },
          { label: "Fallidos", value: detail.counts.failed },
          { label: "Omitidos / Rev.", value: detail.counts.skipped + detail.counts.review },
        ].map((metric) => (
          <div key={metric.label} className="rounded-lg border border-gray-200 p-2.5 text-center">
            <p className="text-lg font-semibold text-[#4944a4]">{metric.value}</p>
            <p className="text-xs text-gray-600">{metric.label}</p>
          </div>
        ))}
      </div>

      <div className="space-y-3 rounded-lg border border-gray-200 p-4">
        <h4 className="text-sm font-semibold text-[#654177]">Contenido guardado</h4>
        <div className="whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-800">
          {detail.body}
        </div>

        {links.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">
              Enlaces incluidos
            </p>
            <ul className="space-y-1 text-sm">
              {links.map((link, index) => (
                <li key={`${link.url}-${index}`} className="break-all">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#4944a4] underline"
                  >
                    <span>{link.label}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                  <span className="ml-1 text-xs text-gray-500">({link.url})</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {images.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">
              Imágenes incluidas
            </p>
            <ul className="space-y-2 text-sm">
              {images.map((image, index) => (
                <li key={`${image.url}-${index}`} className="rounded-lg bg-gray-50 p-2">
                  <p className="font-medium text-gray-800 break-words">Texto alt: {image.alt}</p>
                  <p className="text-xs text-gray-500 break-all">{image.url}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {detail.attachments.length > 0 && (
          <div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">
              Archivos adjuntos (Google Drive)
            </p>
            <ul className="space-y-2 text-sm">
              {detail.attachments.map((file) => (
                <li
                  key={file.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2"
                >
                  <span className="inline-flex min-w-0 items-center gap-2 break-all text-gray-800">
                    <FileText className="h-4 w-4 shrink-0 text-[#654177]" />
                    <span>
                      {file.filename} ({formatSize(file.size)})
                    </span>
                  </span>
                  {file.downloadUrl && (
                    <a
                      href={file.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center rounded-lg border border-[#8A4BAF] px-3 text-xs font-semibold text-[#654177]"
                    >
                      Descargar
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-[#654177]">
          Destinatarios ({detail.recipients.length})
        </h4>
        {detail.recipients.length === 0 ? (
          <p className="text-sm text-gray-500">Sin destinatarios registrados en esta campaña.</p>
        ) : (
          <div className="space-y-2">
            {detail.recipients.map((recipient) => (
              <div
                key={recipient.id}
                className="rounded-lg border border-gray-200 p-3 text-sm space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900 break-all">{recipient.email}</p>
                    {recipient.name && (
                      <p className="text-xs text-gray-500 break-words">{recipient.name}</p>
                    )}
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                      outcomeStyles[recipient.outcomeKey] ?? outcomeStyles.PENDING
                    }`}
                  >
                    {recipient.outcomeLabel}
                  </span>
                </div>
                {(recipient.deliveryDetail || recipient.errorMessage) && (
                  <p className="text-xs text-gray-600 break-words">
                    Detalle: {recipient.deliveryDetail || recipient.errorMessage}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                  {recipient.sentAt && (
                    <span>Aceptado: {formatDate(recipient.sentAt, detail.scheduleTimeZone)}</span>
                  )}
                  {recipient.deliveredAt && (
                    <span>
                      Entregado: {formatDate(recipient.deliveredAt, detail.scheduleTimeZone)}
                    </span>
                  )}
                  {recipient.bouncedAt && (
                    <span>
                      Rebotado: {formatDate(recipient.bouncedAt, detail.scheduleTimeZone)}
                    </span>
                  )}
                  {recipient.providerMessageId && (
                    <span className="break-all">ID Resend: {recipient.providerMessageId}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
