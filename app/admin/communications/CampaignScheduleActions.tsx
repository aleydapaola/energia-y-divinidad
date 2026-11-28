"use client";

import { useState } from "react";

import {
  campaignWallTime,
  formatCampaignSchedule,
  resolveCampaignSchedule,
} from "@/lib/campaign-schedule";

import { CampaignScheduleFields } from "./CampaignScheduleFields";

export function CampaignScheduleActions({
  campaign,
  refresh,
}: {
  campaign: {
    id: string;
    status: string;
    scheduledAt: string;
    scheduleTimeZone: string;
    scheduleRevision: number;
  };
  refresh: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [value, setValue] = useState(() => ({
    localDateTime: campaignWallTime(campaign.scheduledAt, campaign.scheduleTimeZone),
    timeZone: campaign.scheduleTimeZone,
  }));
  const canReschedule = campaign.status === "SCHEDULED";
  const canCancel = canReschedule || campaign.status === "SENDING";
  if (!canCancel) {
    return null;
  }

  async function change(action: "cancel" | "reschedule") {
    setFeedback("");
    try {
      if (action === "reschedule") {
        const date = resolveCampaignSchedule({ ...value, timeZone: value.timeZone.trim() });
        if (
          !confirm(
            `¿Reprogramar el envío para ${formatCampaignSchedule(date.scheduledAt, date.timeZone)}?`
          )
        ) {
          return;
        }
      } else if (
        !confirm(
          campaign.status === "SENDING"
            ? "¿Cancelar los envíos que aún no han comenzado?"
            : "¿Cancelar esta campaña programada?"
        )
      ) {
        return;
      }
      setBusy(true);
      const response = await fetch(`/api/admin/communications/campaigns/${campaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          revision: campaign.scheduleRevision,
          schedule:
            action === "reschedule" ? { ...value, timeZone: value.timeZone.trim() } : undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) {await refresh();}
        throw new Error(result.error ?? "No se pudo modificar el envío.");
      }
      setEditing(false);
      setFeedback(action === "reschedule" ? "Envío reprogramado." : "Envío cancelado.");
      await refresh();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "No se pudo modificar el envío.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-1 min-w-0 space-y-2">
      <div className="flex flex-wrap gap-2">
        {canReschedule && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(!editing)}
            className="min-h-11 rounded-lg border px-2 text-sm text-[#654177]"
          >
            {editing ? "Cerrar edición" : "Reprogramar"}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => change("cancel")}
          className="min-h-11 rounded-lg border px-2 text-sm text-red-700"
        >
          Cancelar envío
        </button>
      </div>
      {editing && canReschedule && (
        <div className="space-y-2 rounded-lg border p-2">
          <CampaignScheduleFields value={value} onChange={setValue} disabled={busy} />
          <button
            type="button"
            onClick={() => change("reschedule")}
            disabled={busy}
            className="min-h-11 rounded-lg bg-[#654177] px-3 text-sm text-white"
          >
            Guardar nueva fecha
          </button>
        </div>
      )}
      {feedback && (
        <p role="status" className="text-sm">
          {feedback}
        </p>
      )}
    </div>
  );
}
