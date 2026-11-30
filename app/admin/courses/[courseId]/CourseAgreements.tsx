"use client";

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

  return (
    <section className="space-y-4 rounded-xl border bg-white p-4 sm:p-6">
      <h2 className="text-xl font-semibold">Acuerdos de pago y acceso</h2>
      <label className="block">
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
          <button
            className="min-h-11 rounded-lg border px-4"
            disabled={busy}
            onClick={() => void submit("PATCH")}
          >
            {suspended ? "Restablecer acceso" : "Suspender acceso"}
          </button>
          <p className="text-sm">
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
