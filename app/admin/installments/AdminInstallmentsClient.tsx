"use client";

import { Calendar, CheckCircle, CreditCard, Loader2, Search, XCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export interface AdminInstallmentItem {
  id: string;
  installmentNumber: number;
  amount: number;
  currency: string;
  dueDate: string;
  status: string;
  paidAt: string | null;
  orderId: string | null;
}

export interface AdminInstallmentPlan {
  id: string;
  userId: string;
  userName: string | null;
  userEmail: string;
  itemName: string;
  orderType: string;
  currency: string;
  baseAmount: number;
  totalAmount: number;
  installmentAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  status: string;
  paidThroughAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  installments: AdminInstallmentItem[];
}

type StatusFilter = "ALL" | "ACTIVE" | "PAST_DUE" | "COMPLETED" | "CANCELLED";

function formatMoney(amount: number, currency: string) {
  if (currency === "COP") {
    return `$${Math.round(amount).toLocaleString("es-CO")} COP`;
  }
  return `$${amount.toFixed(2)} USD`;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const statusBadges: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: "Activo", className: "bg-blue-50 text-blue-700" },
  COMPLETED: { label: "Completado", className: "bg-green-50 text-green-700" },
  PAST_DUE: { label: "En mora", className: "bg-amber-50 text-amber-800" },
  CANCELLED: { label: "Dado de baja", className: "bg-gray-100 text-gray-700" },
};

export function AdminInstallmentsClient({
  initialPlans,
}: {
  initialPlans: AdminInstallmentPlan[];
}) {
  const router = useRouter();
  const [plans, setPlans] = useState(initialPlans);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [busyInstallmentId, setBusyInstallmentId] = useState<string | null>(null);
  const [busyCancelPlanId, setBusyCancelPlanId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = plans.filter((plan) => {
    const matchesStatus = statusFilter === "ALL" || plan.status === statusFilter;
    const term = search.trim().toLowerCase();
    const matchesSearch =
      !term ||
      plan.itemName.toLowerCase().includes(term) ||
      plan.userEmail.toLowerCase().includes(term) ||
      Boolean(plan.userName?.toLowerCase().includes(term));
    return matchesStatus && matchesSearch;
  });

  async function handleMarkPaid(plan: AdminInstallmentPlan, item: AdminInstallmentItem) {
    if (
      !confirm(
        `¿Confirmar manualmente el pago de la cuota ${item.installmentNumber}/${plan.totalInstallments} (${formatMoney(item.amount, item.currency)}) de ${plan.userName || plan.userEmail}?`
      )
    ) {
      return;
    }

    setBusyInstallmentId(item.id);
    setError(null);
    setFeedback(null);
    try {
      const response = await fetch(`/api/admin/installments/${item.id}/mark-paid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: "Pago confirmado manualmente desde panel de administración",
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "No se pudo confirmar la cuota.");
        return;
      }

      setPlans((current) =>
        current.map((p) => {
          if (p.id !== plan.id) {
            return p;
          }
          const nextPaidCount =
            typeof data.paidInstallments === "number"
              ? data.paidInstallments
              : p.paidInstallments + 1;
          return {
            ...p,
            paidInstallments: nextPaidCount,
            status: data.status || p.status,
            installments: p.installments.map((inst) =>
              inst.id === item.id
                ? { ...inst, status: "PAID", paidAt: new Date().toISOString() }
                : inst
            ),
          };
        })
      );
      setFeedback("Cuota confirmada y acceso actualizado.");
      router.refresh();
    } catch {
      setError("No se pudo confirmar la cuota.");
    } finally {
      setBusyInstallmentId(null);
    }
  }

  async function handleCancelPlan(plan: AdminInstallmentPlan) {
    const until = plan.paidThroughAt
      ? ` El usuario conservará el acceso hasta el ${formatDate(plan.paidThroughAt)}.`
      : "";
    if (!confirm(`¿Dar de baja las cuotas futuras de "${plan.itemName}"?${until}`)) {
      return;
    }

    setBusyCancelPlanId(plan.id);
    setError(null);
    setFeedback(null);
    try {
      const response = await fetch(`/api/installments/${plan.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Baja gestionada por administración" }),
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
      setFeedback(data.message || "Plan dado de baja conservando lo ya pagado.");
      router.refresh();
    } catch {
      setError("No se pudo dar de baja el plan.");
    } finally {
      setBusyCancelPlanId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por usuario, correo o curso/servicio..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full min-h-11 pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8A4BAF] font-dm-sans text-sm"
            />
          </div>
          <select
            aria-label="Filtrar planes por estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="min-h-11 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8A4BAF] font-dm-sans text-sm"
          >
            <option value="ALL">Todos los estados</option>
            <option value="ACTIVE">Activos</option>
            <option value="PAST_DUE">En mora</option>
            <option value="COMPLETED">Completados</option>
            <option value="CANCELLED">Dados de baja</option>
          </select>
        </div>

        {feedback && (
          <p className="rounded-lg bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-800 font-dm-sans">
            {feedback}
          </p>
        )}
        {error && (
          <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700 font-dm-sans">
            {error}
          </p>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-10 text-center">
          <CreditCard className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-sm text-gray-500 font-dm-sans">
            No hay planes de cuotas para mostrar.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((plan) => {
            const badge = statusBadges[plan.status] ?? {
              label: plan.status,
              className: "bg-gray-100 text-gray-700",
            };
            return (
              <section
                key={plan.id}
                className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h2 className="font-gazeta text-xl text-[#654177] break-words">
                      {plan.itemName}
                    </h2>
                    <p className="text-sm text-gray-700 font-dm-sans break-all">
                      <Link
                        href={`/admin/users/${plan.userId}`}
                        className="font-medium text-[#4944a4] hover:underline"
                      >
                        {plan.userName || plan.userEmail}
                      </Link>
                      {plan.userName && (
                        <span className="text-xs text-gray-500"> · {plan.userEmail}</span>
                      )}
                    </p>
                    <p className="text-xs text-gray-500 font-dm-sans">
                      {plan.paidInstallments}/{plan.totalInstallments} pagadas · Cuota:{" "}
                      {formatMoney(plan.installmentAmount, plan.currency)} · Total financiado:{" "}
                      {formatMoney(plan.totalAmount, plan.currency)} (contado:{" "}
                      {formatMoney(plan.baseAmount, plan.currency)})
                    </p>
                    {plan.paidThroughAt && plan.status !== "COMPLETED" && (
                      <p className="text-xs text-[#654177] font-dm-sans">
                        Acceso pagado hasta: {formatDate(plan.paidThroughAt)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    {(plan.status === "ACTIVE" || plan.status === "PAST_DUE") && (
                      <button
                        type="button"
                        disabled={busyCancelPlanId === plan.id}
                        onClick={() => handleCancelPlan(plan)}
                        className="min-h-10 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        {busyCancelPlanId === plan.id && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        Dar de baja
                      </button>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                  {plan.installments.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3"
                    >
                      <div className="space-y-0.5">
                        <p className="text-sm font-medium text-gray-900 font-dm-sans">
                          Cuota {item.installmentNumber}/{plan.totalInstallments} ·{" "}
                          {formatMoney(item.amount, item.currency)}
                        </p>
                        <p className="text-xs text-gray-500 font-dm-sans flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          {item.paidAt
                            ? `Pagada el ${formatDate(item.paidAt)}`
                            : `Vence el ${formatDate(item.dueDate)}`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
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
                        {(item.status === "PENDING" || item.status === "OVERDUE") && (
                          <button
                            type="button"
                            disabled={busyInstallmentId === item.id}
                            onClick={() => handleMarkPaid(plan, item)}
                            className="min-h-10 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#654177] hover:bg-[#563666] text-white px-3 py-1.5 text-xs font-semibold font-dm-sans disabled:opacity-50"
                          >
                            {busyInstallmentId === item.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle className="w-3.5 h-3.5" />
                            )}
                            Confirmar pago manual
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
