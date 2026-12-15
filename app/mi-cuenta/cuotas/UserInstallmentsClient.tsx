"use client";

import { Calendar, CheckCircle, CreditCard, Loader2, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { formatInstallmentDate } from "@/lib/checkout/installments";

interface UserInstallmentItem {
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  id: string;
  installmentNumber: number;
  amount: number;
  currency: string;
  dueDate: string;
  status: string;
  paidAt: string | null;
}

interface UserInstallmentPlan {
  personalized?: boolean;
  id: string;
  itemName: string;
  currency: string;
  totalAmount: number;
  installmentAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  intervalDays: number;
  status: string;
  paidThroughAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  installments: UserInstallmentItem[];
}

function formatMoney(amount: number, currency: string) {
  if (currency === "COP") {
    return `$${Math.round(amount).toLocaleString("es-CO")} COP`;
  }
  return `$${amount.toFixed(2)} USD`;
}

function formatDate(iso: string) {
  return formatInstallmentDate(iso);
}

const planStatusBadges: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: "Activo", className: "bg-blue-50 text-blue-700" },
  COMPLETED: { label: "Pagado completo", className: "bg-green-50 text-green-700" },
  PAST_DUE: { label: "Cuota vencida", className: "bg-amber-50 text-amber-800" },
  CANCELLED: { label: "Dado de baja", className: "bg-gray-100 text-gray-700" },
};

const installmentStatusLabels: Record<string, string> = {
  PAID: "Pagada",
  PENDING: "Pendiente",
  OVERDUE: "Vencida",
  CANCELLED: "Cancelada",
};

export function UserInstallmentsClient({ initialPlans }: { initialPlans: UserInstallmentPlan[] }) {
  const router = useRouter();
  const [plans, setPlans] = useState(initialPlans);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [cancellingPlanId, setCancellingPlanId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handlePayInstallment(item: UserInstallmentItem, other = false) {
    setPayingId(item.id);
    setError(null);
    setMessage(null);
    const defaultMethod = item.currency === "COP" ? "breb" : "paypal";
    const method = other ? "other" : defaultMethod;
    try {
      const response = await fetch(`/api/installments/${item.id}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "No se pudo iniciar el pago de la cuota.");
        return;
      }
      if (data.approvalUrl) {
        window.location.assign(data.approvalUrl);
      } else if (data.redirectUrl) {
        router.push(data.redirectUrl);
      }
    } catch {
      setError("No se pudo iniciar el pago de la cuota.");
    } finally {
      setPayingId(null);
    }
  }

  async function handleCancelPlan(plan: UserInstallmentPlan) {
    const untilText = plan.paidThroughAt
      ? ` Conservarás el acceso hasta el ${formatDate(plan.paidThroughAt)}.`
      : "";
    if (
      !confirm(
        `¿Quieres darte de baja de las cuotas restantes de "${plan.itemName}"?${untilText} Las cuotas futuras se cancelarán sin nuevos cobros.`
      )
    ) {
      return;
    }

    setCancellingPlanId(plan.id);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(`/api/installments/${plan.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Baja solicitada por el usuario" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "No se pudo dar de baja el plan.");
        return;
      }

      setPlans((current) =>
        current.map((p) =>
          p.id === plan.id
            ? {
                ...p,
                status: "CANCELLED",
                installments: p.installments.map((inst) =>
                  inst.status === "PENDING" || inst.status === "OVERDUE"
                    ? { ...inst, status: "CANCELLED" }
                    : inst
                ),
              }
            : p
        )
      );
      setMessage(data.message || "Plan dado de baja correctamente.");
      router.refresh();
    } catch {
      setError("No se pudo dar de baja el plan.");
    } finally {
      setCancellingPlanId(null);
    }
  }

  if (plans.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-8 text-center">
        <CreditCard className="w-10 h-10 text-gray-300 mx-auto mb-3" />
        <p className="text-gray-600 font-dm-sans text-sm">
          Todavía no tienes pagos en cuotas activos.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {message && (
        <div className="rounded-xl bg-green-50 border border-green-200 p-4 text-sm text-green-800 font-dm-sans">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700 font-dm-sans">
          {error}
        </div>
      )}

      {plans.map((plan) => {
        const badge = planStatusBadges[plan.status] ?? {
          label: plan.status,
          className: "bg-gray-100 text-gray-700",
        };
        const nextPayable = plan.installments.find(
          (inst) => inst.status === "OVERDUE" || inst.status === "PENDING"
        );

        return (
          <section
            key={plan.id}
            className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-gazeta text-xl text-[#654177] break-words">{plan.itemName}</h2>
                <p className="text-sm text-gray-600 font-dm-sans mt-0.5">
                  {plan.paidInstallments} de {plan.totalInstallments} cuotas pagadas · Total{" "}
                  {formatMoney(plan.totalAmount, plan.currency)}
                </p>
                {!plan.personalized && plan.paidThroughAt && plan.status !== "COMPLETED" && (
                  <p className="text-xs text-[#4944a4] font-dm-sans mt-1">
                    Acceso pagado vigente hasta el {formatDate(plan.paidThroughAt)}.
                  </p>
                )}
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-medium ${badge.className}`}>
                {badge.label}
              </span>
            </div>

            <p className="text-sm">
              Saldo pendiente{" "}
              {formatMoney(
                plan.totalAmount -
                  plan.installments
                    .filter((row) => row.status === "PAID")
                    .reduce((sum, row) => sum + row.amount, 0),
                plan.currency
              )}
            </p>
            <div className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {plan.installments.map((item) => {
                const payable = plan.personalized
                  ? ["PENDING", "OVERDUE"].includes(item.status)
                  : nextPayable?.id === item.id;
                const isNext = payable && plan.status !== "CANCELLED";
                const pending = item.paymentStatus === "PENDING";
                const canStart =
                  isNext && !["PROCESSING", "COMPLETED"].includes(item.paymentStatus ?? "");
                const other = item.paymentMethod === "OTHER_MANUAL";
                return (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5"
                  >
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-gray-900 font-dm-sans">
                        Cuota {item.installmentNumber} · {formatMoney(item.amount, item.currency)}
                      </p>
                      <p className="text-xs text-gray-500 font-dm-sans flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        {item.paidAt
                          ? `Pagada el ${formatDate(item.paidAt)}`
                          : `Vence el ${formatDate(item.dueDate)}`}
                      </p>
                    </div>

                    {item.status !== "PAID" && item.paymentStatus && (
                      <p className="text-xs text-gray-600">
                        Estado del pago ·{" "}
                        {(
                          {
                            PENDING: "Pendiente de confirmación",
                            PROCESSING: "En proceso",
                            FAILED: "Fallido",
                            CANCELLED: "Cancelado",
                            COMPLETED: "Confirmado, actualizando cuota",
                          } as Record<string, string>
                        )[item.paymentStatus] ?? item.paymentStatus}
                      </p>
                    )}
                    <div className="flex flex-col items-center gap-2">
                      {item.status === "PAID" && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 px-2.5 py-1 rounded-full">
                          <CheckCircle className="w-3.5 h-3.5" />
                          Pagada
                        </span>
                      )}
                      {item.status === "CANCELLED" && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 bg-gray-100 px-2.5 py-1 rounded-full">
                          <XCircle className="w-3.5 h-3.5" />
                          Cancelada
                        </span>
                      )}
                      {canStart && (!pending || !other) && (
                        <button
                          type="button"
                          disabled={payingId === item.id}
                          onClick={() => handlePayInstallment(item)}
                          className="w-full sm:w-auto min-h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-[#4944a4] hover:bg-[#3d3a8a] text-white px-4 py-2 text-xs font-semibold font-dm-sans disabled:opacity-50 transition-colors"
                        >
                          {payingId === item.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <CreditCard className="w-4 h-4" />
                          )}
                          Pagar con {item.currency === "COP" ? "Bre-B" : "PayPal"}
                        </button>
                      )}
                      {canStart && (!pending || other) && (
                        <button
                          type="button"
                          disabled={payingId === item.id}
                          onClick={() => handlePayInstallment(item, true)}
                          className="min-h-11 w-full rounded-lg border border-[#4944a4] px-4 py-2 text-sm font-medium text-[#4944a4] disabled:opacity-50"
                        >
                          {pending ? "Ver solicitud de pago" : "Solicitar otro medio de pago"}
                        </button>
                      )}
                      {!isNext && (item.status === "PENDING" || item.status === "OVERDUE") && (
                        <span className="text-xs text-gray-500 font-dm-sans">
                          {installmentStatusLabels[item.status] ?? item.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {!plan.personalized && (plan.status === "ACTIVE" || plan.status === "PAST_DUE") && (
              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  disabled={cancellingPlanId === plan.id}
                  onClick={() => handleCancelPlan(plan)}
                  className="min-h-11 inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors font-dm-sans"
                >
                  {cancellingPlanId === plan.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Darme de baja de cuotas futuras
                </button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
