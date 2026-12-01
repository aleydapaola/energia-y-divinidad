"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Row = {
  orderId?: string | null;
  id: string;
  amount: string;
  dueDate: string;
  status: string;
};
type Plan = {
  id: string;
  userId: string;
  currency: "USD" | "COP";
  totalAmount: string;
  revision: number;
  installments: Row[];
};
type Data = {
  history?: {
    id: string;
    entityId: string;
    action: string;
    createdAt: string;
    reason: string | null;
  }[];
  students: { id: string; name: string | null; email: string }[];
  plans: Plan[];
  enrollments: { userId: string; suspendedAt: string | null }[];
};
const field = "w-full min-h-11 rounded-lg border p-2 text-gray-900";

export function CourseAgreements({ courseId }: { courseId: string }) {
  const [data, setData] = useState<Data>({ students: [], plans: [], enrollments: [] });
  const [userId, setUserId] = useState("");
  const [currency, setCurrency] = useState<"USD" | "COP">("USD");
  const [total, setTotal] = useState("");
  const [rows, setRows] = useState([{ amount: "", dueDate: "" }]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const plan = data.plans.find((item) => item.userId === userId);
  const paid = plan?.installments.filter((row) => row.status === "PAID") ?? [];
  const paidAmount = paid.reduce((sum, row) => sum + Number(row.amount), 0);
  const suspended = Boolean(data.enrollments.find((entry) => entry.userId === userId)?.suspendedAt);

  const reload = useCallback(async () => {
    const response = await fetch(
      `/api/admin/courses/agreements?courseId=${encodeURIComponent(courseId)}`
    );
    if (!response.ok) {
      throw new Error("No se pudieron cargar los acuerdos.");
    }
    setData(await response.json());
  }, [courseId]);
  useEffect(() => {
    void reload().catch((error: Error) => setMessage(error.message));
  }, [reload]);
  useEffect(() => {
    setCurrency(plan?.currency ?? "USD");
    setTotal(plan?.totalAmount ?? "");
    setRows(
      plan
        ? plan.installments
            .filter((row) => ["PENDING", "OVERDUE"].includes(row.status))
            .map((row) => ({
              amount: row.amount,
              dueDate: new Date(new Date(row.dueDate).getTime() - 5 * 3600000)
                .toISOString()
                .slice(0, 10),
            }))
        : [{ amount: "", dueDate: "" }]
    );
  }, [plan, userId]);

  async function reconcile(id: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/installments/${id}/reconcile`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error);
      }
      await reload();
      setMessage(result.message);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo conciliar.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(method: "POST" | "PATCH") {
    if (
      method === "PATCH" &&
      !suspended &&
      !window.confirm(
        "¿Suspender el acceso de este alumno al curso? Se pausará su entrada a las lecciones conservando matrícula, progreso y cuotas."
      )
    ) {
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const body =
        method === "PATCH"
          ? { userId, courseId, suspended: !suspended }
          : {
              userId,
              courseId,
              currency,
              total,
              installments: rows,
              planId: plan?.id,
              revision: plan?.revision,
            };
      const response = await fetch("/api/admin/courses/agreements", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "No se pudo guardar.");
      }
      await reload();
      setMessage("Cambios guardados.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }

  const pendingSum = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const parsedTotal = Number(total) || 0;
  const remainingDelta =
    parsedTotal > 0 ? Math.round((parsedTotal - (paidAmount + pendingSum)) * 100) / 100 : 0;
  let balanceMessage = "";
  if (parsedTotal > 0) {
    const decimals = currency === "USD" ? 2 : 0;
    if (remainingDelta === 0) {
      balanceMessage = "La suma de lo abonado + cuotas pendientes coincide con el total acordado.";
    } else if (remainingDelta > 0) {
      balanceMessage = `Faltan ${remainingDelta.toFixed(decimals)} ${currency} para completar el total acordado.`;
    } else {
      balanceMessage = `Sobran ${Math.abs(remainingDelta).toFixed(decimals)} ${currency} sobre el total acordado.`;
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-gazeta text-xl text-[#654177]">
            Acuerdos de pago y control de acceso
          </h2>
          <p className="text-xs text-gray-500 font-dm-sans mt-0.5">
            Suspender pausa el acceso temporalmente sin borrar matrícula, progreso ni cuotas.
            Revocar en la lista inferior elimina el acceso por completo.
          </p>
        </div>
        <Link
          href={`/admin/installments?courseId=${encodeURIComponent(courseId)}`}
          className="min-h-10 inline-flex items-center rounded-lg border border-[#8A4BAF] px-3 py-1.5 text-xs font-medium text-[#654177] hover:bg-[#f8f0f5] font-dm-sans"
        >
          Ver en Gestión de Cuotas →
        </Link>
      </div>

      {data.plans.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-700 font-dm-sans">
            Acuerdos registrados en esta formación ({data.plans.length})
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {data.plans.map((existing) => {
              const student = data.students.find((s) => s.id === existing.userId);
              const existingPaid = existing.installments
                .filter((r) => r.status === "PAID")
                .reduce((acc, r) => acc + Number(r.amount), 0);
              const isSuspended = Boolean(
                data.enrollments.find((e) => e.userId === existing.userId)?.suspendedAt
              );
              const decimals = existing.currency === "USD" ? 2 : 0;
              return (
                <button
                  key={existing.id}
                  type="button"
                  onClick={() => setUserId(existing.userId)}
                  className={`text-left rounded-lg border p-3 transition-colors font-dm-sans ${
                    userId === existing.userId
                      ? "border-[#8A4BAF] bg-[#f8f0f5]/60"
                      : "border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-sm font-medium text-gray-900 break-all">
                      {student?.name || student?.email || existing.userId}
                    </span>
                    {isSuspended && (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 border border-red-200">
                        Suspendido
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-600 mt-0.5">
                    Abonado {existingPaid.toFixed(decimals)} /{" "}
                    {Number(existing.totalAmount).toFixed(decimals)} {existing.currency}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <label className="block text-sm font-medium text-gray-700 font-dm-sans">
        Alumno
        <select
          className={field}
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
        >
          <option value="">Selecciona un alumno</option>
          {data.students.map((student) => (
            <option key={student.id} value={student.id}>
              {student.name || student.email} · {student.email}
            </option>
          ))}
        </select>
      </label>
      {userId && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={`min-h-11 rounded-lg border px-4 text-sm font-medium font-dm-sans ${
                suspended
                  ? "border-green-600 text-green-700 hover:bg-green-50"
                  : "border-red-300 text-red-700 hover:bg-red-50"
              }`}
              disabled={busy}
              onClick={() => void submit("PATCH")}
            >
              {suspended ? "Restablecer acceso" : "Suspender acceso"}
            </button>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-medium font-dm-sans ${
                suspended
                  ? "bg-red-50 text-red-700 border border-red-200"
                  : "bg-green-50 text-green-700 border border-green-200"
              }`}
            >
              {suspended ? "Estado actual: Acceso suspendido" : "Estado actual: Acceso activo"}
            </span>
          </div>
          <p className="text-sm text-gray-600 font-dm-sans">
            El acceso se gestiona independientemente de los pagos. Las fechas corresponden a
            Colombia.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Moneda
              <select
                className={field}
                disabled={Boolean(plan)}
                value={currency}
                onChange={(event) => setCurrency(event.target.value as "USD" | "COP")}
              >
                <option>USD</option>
                <option>COP</option>
              </select>
            </label>
            <label>
              Total acordado
              <input
                className={field}
                inputMode="decimal"
                value={total}
                onChange={(event) => setTotal(event.target.value)}
              />
            </label>
          </div>
          {parsedTotal > 0 && (
            <p
              className={`text-xs font-medium font-dm-sans ${
                remainingDelta === 0 ? "text-green-700" : "text-amber-700"
              }`}
            >
              {balanceMessage}
            </p>
          )}
          {plan && (
            <p>
              Abonado {paidAmount.toFixed(currency === "USD" ? 2 : 0)} {currency} · Saldo{" "}
              {(Number(plan.totalAmount) - paidAmount).toFixed(currency === "USD" ? 2 : 0)}{" "}
              {currency}
            </p>
          )}
          {paid.map((row) => (
            <p key={row.id}>
              Pagada · {row.amount} {currency}
            </p>
          ))}
          {rows.map((row, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <label>
                Importe
                <input
                  className={field}
                  inputMode="decimal"
                  value={row.amount}
                  onChange={(event) =>
                    setRows(
                      rows.map((item, position) =>
                        position === index ? { ...item, amount: event.target.value } : item
                      )
                    )
                  }
                />
              </label>
              <label>
                Vencimiento
                <input
                  className={field}
                  type="date"
                  value={row.dueDate}
                  onChange={(event) =>
                    setRows(
                      rows.map((item, position) =>
                        position === index ? { ...item, dueDate: event.target.value } : item
                      )
                    )
                  }
                />
              </label>
              <button
                className="min-h-11 rounded-lg border px-3 self-end"
                onClick={() => setRows(rows.filter((_, position) => position !== index))}
              >
                Quitar cuota
              </button>
            </div>
          ))}
          <div className="flex flex-wrap gap-3">
            <button
              className="min-h-11 rounded-lg border px-4"
              onClick={() => setRows([...rows, { amount: "", dueDate: "" }])}
            >
              Añadir cuota
            </button>
            <button
              className="min-h-11 rounded-lg bg-purple-800 px-4 text-white disabled:opacity-50"
              disabled={busy}
              onClick={() => void submit("POST")}
            >
              {busy ? "Guardando…" : "Guardar acuerdo"}
            </button>
          </div>
        </>
      )}
      {plan?.installments
        .filter((row) => row.orderId && row.status !== "PAID")
        .map((row) => (
          <button
            key={row.id}
            className="min-h-11 rounded-lg border px-4"
            disabled={busy}
            onClick={() => void reconcile(row.id)}
          >
            Conciliar pago de {row.amount} {currency}
          </button>
        ))}
      {plan && (
        <details className="space-y-2">
          <summary className="min-h-11 cursor-pointer py-3">Historial del acuerdo</summary>
          {data.history
            ?.filter((entry) => entry.entityId === plan.id)
            .map((entry) => (
              <p key={entry.id} className="text-sm">
                {new Date(entry.createdAt).toLocaleString("es-CO", { timeZone: "America/Bogota" })}{" "}
                ·{" "}
                {(
                  {
                    create: "Acuerdo creado",
                    renegotiate: "Cuotas renegociadas",
                    installment_paid_manual: "Pago registrado",
                  } as Record<string, string>
                )[entry.action] ?? entry.action}
                {entry.reason && ` · ${entry.reason}`}
              </p>
            ))}
        </details>
      )}
      {message && (
        <p role="status" className="break-words">
          {message}
        </p>
      )}
    </section>
  );
}
