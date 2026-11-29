"use client";

import { useState, type FormEvent } from "react";

type Usage = {
  utcDay: string;
  dailyUsed: number;
  monthlyRemaining: number;
  monthlyResetsAt: string;
};

const field = "mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-gray-300 px-3";

export function CampaignQuotaPanel({
  initialUsage,
  autoDailyUsed = 0,
}: {
  initialUsage: Usage | null;
  autoDailyUsed?: number;
}) {
  const [usage, setUsage] = useState(initialUsage);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setFeedback("");
    try {
      const response = await fetch("/api/admin/communications/quota", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dailyUsed: Number(form.get("dailyUsed")),
          monthlyRemaining: Number(form.get("monthlyRemaining")),
          monthlyResetsAt: new Date(`${form.get("monthlyResetsAt")}Z`).toISOString(),
        }),
      });
      const data = await response.json();
      if (response.ok) {
        setUsage(data.usage);
        setFeedback("Cifras guardadas.");
      } else {
        setFeedback(data.error ?? "No se pudo guardar el cupo.");
      }
    } catch {
      setFeedback("No se pudo guardar el cupo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm text-gray-700">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-[#654177]">
        Cupo de Resend (automático · ajuste manual opcional)
      </summary>
      <p className="mb-3">
        El sistema cuenta automáticamente los envíos del día (hoy: <strong>{autoDailyUsed}</strong>)
        y reserva 30 correos diarios para avisos de la web. Solo necesitas rellenar este formulario
        si quieres ajustar las cifras manualmente tras consultar{" "}
        <a
          className="underline"
          href="https://resend.com/settings/usage"
          target="_blank"
          rel="noreferrer"
        >
          el uso del equipo en Resend
        </a>
        .
      </p>
      {usage && <p className="mb-3">Cupo verificado para el {usage.utcDay} (UTC).</p>}
      <form onSubmit={save} className="space-y-3 pb-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="min-w-0">
            Usados hoy
            <input
              required
              name="dailyUsed"
              type="number"
              min="0"
              max="100"
              defaultValue={usage?.dailyUsed}
              className={field}
            />
          </label>
          <label className="min-w-0">
            Disponibles este mes
            <input
              required
              name="monthlyRemaining"
              type="number"
              min="0"
              max="3000"
              defaultValue={usage?.monthlyRemaining}
              className={field}
            />
          </label>
          <label className="min-w-0">
            Reinicio mensual (UTC)
            <input
              required
              name="monthlyResetsAt"
              type="datetime-local"
              defaultValue={usage?.monthlyResetsAt.slice(0, 16)}
              className={field}
            />
          </label>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded-lg bg-[#4944a4] px-4 font-semibold text-white disabled:opacity-50"
        >
          {saving ? "Guardando…" : "Guardar cupo"}
        </button>
        <p role="status" aria-live="polite">
          {feedback}
        </p>
      </form>
    </details>
  );
}
