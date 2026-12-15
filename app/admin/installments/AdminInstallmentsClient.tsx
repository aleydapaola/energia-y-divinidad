"use client";

import {
  Calendar,
  CheckCircle,
  CreditCard,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  formatInstallmentDate,
  hasDifferentInstallmentAmounts,
  MAX_INSTALLMENTS,
  roundInstallmentMoney,
  summarizeInstallmentAmounts,
  sumInstallmentAmounts,
  type InstallmentItemType,
} from "@/lib/checkout/installments";

import type { ConfigurableCatalogItem } from "@/lib/services/installment-config";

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
  itemId?: string;
  itemName: string;
  orderType: string;
  currency: string;
  baseAmount: number;
  totalAmount: number;
  installmentAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  status: string;
  personalized?: boolean;
  courseAgreement?: boolean;
  notes?: string | null;
  paidThroughAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  installments: AdminInstallmentItem[];
}

interface EditableInstallmentRow {
  localId: string;
  amount: string;
  dueDate: string;
}

type StatusFilter = "ALL" | "ACTIVE" | "PAST_DUE" | "COMPLETED" | "CANCELLED";

const TYPE_LABELS: Record<InstallmentItemType, string> = {
  course: "Curso / Formación",
  session: "Sesión individual",
  pack: "Pack de sesiones",
  event: "Evento",
  product: "Producto digital",
};

function formatMoney(amount: number, currency: string) {
  if (currency === "COP") {
    return `$${Math.round(amount).toLocaleString("es-CO")} COP`;
  }
  return `$${amount.toFixed(2)} USD`;
}

function formatDate(iso: string) {
  return formatInstallmentDate(iso);
}

function toColombiaDateInput(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) {
    return todayColombiaInput();
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function todayColombiaInput(): string {
  return toColombiaDateInput(new Date().toISOString());
}

function addDaysToDateInput(dateStr: string, days: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T12:00:00Z`)
    : new Date(`${todayColombiaInput()}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

const statusBadges: Record<string, { label: string; className: string }> = {
  ACTIVE: { label: "Activo", className: "bg-blue-50 text-blue-700" },
  COMPLETED: { label: "Completado", className: "bg-green-50 text-green-700" },
  PAST_DUE: { label: "En mora", className: "bg-amber-50 text-amber-800" },
  CANCELLED: { label: "Dado de baja", className: "bg-gray-100 text-gray-700" },
};

export function AdminInstallmentsClient({
  plans,
  onPlansChange,
  catalogItems,
  users,
  initialCourseId,
  initialUserId,
}: {
  plans: AdminInstallmentPlan[];
  onPlansChange: (updater: (current: AdminInstallmentPlan[]) => AdminInstallmentPlan[]) => void;
  catalogItems: ConfigurableCatalogItem[];
  users: { id: string; name: string | null; email: string }[];
  initialCourseId?: string;
  initialUserId?: string;
}) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [busyInstallmentId, setBusyInstallmentId] = useState<string | null>(null);
  const [busyCancelPlanId, setBusyCancelPlanId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Estado del modal "Crear plan personalizado"
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedCatalogKey, setSelectedCatalogKey] = useState("");
  const [currency, setCurrency] = useState<"COP" | "USD">("COP");
  const [agreedTotalInput, setAgreedTotalInput] = useState("");
  const [graceDays, setGraceDays] = useState("5");
  const [grantCourseAccess, setGrantCourseAccess] = useState(false);
  const [notes, setNotes] = useState("");
  const [createRows, setCreateRows] = useState<EditableInstallmentRow[]>([]);
  const [bulkCount, setBulkCount] = useState("3");
  const [bulkAmount, setBulkAmount] = useState("");
  const [bulkIntervalDays, setBulkIntervalDays] = useState("30");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Estado del modal "Editar cuotas pendientes"
  const [editingPlan, setEditingPlan] = useState<AdminInstallmentPlan | null>(null);
  const [editAgreedTotalInput, setEditAgreedTotalInput] = useState("");
  const [editRows, setEditRows] = useState<EditableInstallmentRow[]>([]);
  const [editNotes, setEditNotes] = useState("");
  const [editBulkCount, setEditBulkCount] = useState("3");
  const [editBulkAmount, setEditBulkAmount] = useState("");
  const [editBulkIntervalDays, setEditBulkIntervalDays] = useState("30");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const openedDeepLinkRef = useRef(false);

  const selectedCatalogItem =
    catalogItems.find((item) => `${item.itemType}:${item.itemKey}` === selectedCatalogKey) ?? null;

  const filteredUsers = users.filter((u) => {
    const term = userSearch.trim().toLowerCase();
    if (!term) {
      return true;
    }
    return u.email.toLowerCase().includes(term) || Boolean(u.name?.toLowerCase().includes(term));
  });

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

  function openCreateModal(preset?: { courseId?: string; userId?: string }) {
    const presetItem = preset?.courseId
      ? (catalogItems.find(
          (item) => item.itemType === "course" && item.itemKey === preset.courseId
        ) ?? null)
      : null;
    const defaultItem = presetItem ?? catalogItems[0] ?? null;
    const defaultCurrency: "COP" | "USD" =
      defaultItem && defaultItem.priceCOP <= 0 && defaultItem.priceUSD > 0 ? "USD" : "COP";
    let defaultCatalogPrice = 0;
    if (defaultItem) {
      defaultCatalogPrice = defaultCurrency === "COP" ? defaultItem.priceCOP : defaultItem.priceUSD;
    }
    setUserSearch("");
    setSelectedUserId(preset?.userId ?? "");
    setSelectedCatalogKey(defaultItem ? `${defaultItem.itemType}:${defaultItem.itemKey}` : "");
    setCurrency(defaultCurrency);
    setAgreedTotalInput(defaultCatalogPrice > 0 ? String(defaultCatalogPrice) : "");
    setGraceDays("5");
    setGrantCourseAccess(false);
    setNotes("");
    setCreateRows([
      {
        localId: `row-${Date.now()}-1`,
        amount: "",
        dueDate: todayColombiaInput(),
      },
    ]);
    setBulkCount("3");
    setBulkAmount("");
    setBulkIntervalDays("30");
    setCreateError(null);
    setShowCreateModal(true);
  }

  useEffect(() => {
    if ((!initialCourseId && !initialUserId) || openedDeepLinkRef.current) {
      return;
    }
    openedDeepLinkRef.current = true;
    openCreateModal({ courseId: initialCourseId, userId: initialUserId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCourseId, initialUserId]);

  function handleSelectCatalogItem(nextKey: string) {
    setSelectedCatalogKey(nextKey);
    const item = catalogItems.find((entry) => `${entry.itemType}:${entry.itemKey}` === nextKey);
    if (item) {
      let nextCurrency = currency;
      if (currency === "COP" && item.priceCOP <= 0 && item.priceUSD > 0) {
        nextCurrency = "USD";
        setCurrency("USD");
      } else if (currency === "USD" && item.priceUSD <= 0 && item.priceCOP > 0) {
        nextCurrency = "COP";
        setCurrency("COP");
      }
      const nextPrice = nextCurrency === "COP" ? item.priceCOP : item.priceUSD;
      setAgreedTotalInput(nextPrice > 0 ? String(nextPrice) : "");
    } else {
      setAgreedTotalInput("");
    }
  }

  function handleSelectCurrency(nextCurrency: "COP" | "USD") {
    setCurrency(nextCurrency);
    if (selectedCatalogItem) {
      const nextPrice =
        nextCurrency === "COP" ? selectedCatalogItem.priceCOP : selectedCatalogItem.priceUSD;
      setAgreedTotalInput(nextPrice > 0 ? String(nextPrice) : "");
    }
  }

  function appendBlock(
    target: "create" | "edit",
    countRaw: string,
    amountRaw: string,
    intervalRaw: string
  ) {
    const count = Math.min(MAX_INSTALLMENTS, Math.max(1, Math.round(Number(countRaw) || 0)));
    const interval = Math.min(180, Math.max(1, Math.round(Number(intervalRaw) || 30)));
    const currentRows = target === "create" ? createRows : editRows;
    const maxAllowed =
      target === "create"
        ? MAX_INSTALLMENTS
        : Math.max(1, MAX_INSTALLMENTS - (editingPlan?.paidInstallments ?? 0));

    // Si la única fila actual está vacía, reemplazarla al añadir el bloque
    const baseRows = currentRows.length === 1 && !currentRows[0].amount.trim() ? [] : currentRows;
    const remainingSlots = Math.max(0, maxAllowed - baseRows.length);
    const toAdd = Math.min(count, remainingSlots);
    if (toAdd <= 0) {
      return;
    }

    const lastDate =
      baseRows.length > 0 ? baseRows[baseRows.length - 1].dueDate : todayColombiaInput();
    const startOffset = baseRows.length > 0 ? interval : 0;

    const appended: EditableInstallmentRow[] = Array.from({ length: toAdd }, (_, idx) => ({
      localId: `blk-${Date.now()}-${idx}-${Math.random()}`,
      amount: amountRaw,
      dueDate: addDaysToDateInput(lastDate, startOffset + idx * interval),
    }));

    if (target === "create") {
      setCreateRows([...baseRows, ...appended]);
    } else {
      setEditRows([...baseRows, ...appended]);
    }
  }

  function appendSingleRow(target: "create" | "edit") {
    const currentRows = target === "create" ? createRows : editRows;
    const maxAllowed =
      target === "create"
        ? MAX_INSTALLMENTS
        : Math.max(1, MAX_INSTALLMENTS - (editingPlan?.paidInstallments ?? 0));
    if (currentRows.length >= maxAllowed) {
      return;
    }
    const last = currentRows[currentRows.length - 1];
    const nextRow: EditableInstallmentRow = {
      localId: `row-${Date.now()}-${Math.random()}`,
      amount: last?.amount ?? "",
      dueDate: last ? addDaysToDateInput(last.dueDate, 30) : todayColombiaInput(),
    };
    if (target === "create") {
      setCreateRows([...currentRows, nextRow]);
    } else {
      setEditRows([...currentRows, nextRow]);
    }
  }

  async function handleCreateCustomPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCatalogItem) {
      setCreateError("Selecciona un curso, servicio, evento o producto.");
      return;
    }
    if (!selectedUserId) {
      setCreateError("Selecciona un usuario.");
      return;
    }

    setCreating(true);
    setCreateError(null);
    setError(null);
    setFeedback(null);

    try {
      const response = await fetch("/api/admin/installments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedUserId,
          itemType: selectedCatalogItem.itemType,
          itemKey: selectedCatalogItem.itemKey,
          currency,
          ...(selectedCatalogItem.itemType === "course" && agreedTotalInput.trim()
            ? { agreedTotal: Number(agreedTotalInput) }
            : {}),
          graceDays: Number(graceDays),
          notes: notes.trim() || undefined,
          grantCourseAccess: selectedCatalogItem.itemType === "course" ? grantCourseAccess : false,
          installments: createRows.map((row) => ({
            amount: Number(row.amount),
            dueDate: row.dueDate,
          })),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setCreateError(data.error || "No se pudo crear el plan personalizado.");
        return;
      }

      if (data.plan) {
        onPlansChange((current) => [data.plan as AdminInstallmentPlan, ...current]);
      }
      setFeedback(
        "Plan personalizado creado. El alumno ya puede ver y pagar sus cuotas en Mi cuenta."
      );
      setShowCreateModal(false);
      router.refresh();
    } catch {
      setCreateError("Error de conexión al crear el plan.");
    } finally {
      setCreating(false);
    }
  }

  function openEditModal(plan: AdminInstallmentPlan) {
    const unpaid = plan.installments.filter(
      (item) => item.status === "PENDING" || item.status === "OVERDUE"
    );
    setEditingPlan(plan);
    setEditAgreedTotalInput(String(plan.totalAmount));
    setEditRows(
      unpaid.length > 0
        ? unpaid.map((item) => ({
            localId: item.id,
            amount: String(item.amount),
            dueDate: toColombiaDateInput(item.dueDate),
          }))
        : [
            {
              localId: `row-${Date.now()}`,
              amount: "",
              dueDate: todayColombiaInput(),
            },
          ]
    );
    setEditNotes(plan.notes || "");
    setEditBulkCount("3");
    setEditBulkAmount("");
    setEditBulkIntervalDays("30");
    setEditError(null);
  }

  async function handleSaveEditPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPlan) {
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    setError(null);
    setFeedback(null);

    try {
      const response = await fetch(`/api/admin/installments/${editingPlan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: editNotes.trim(),
          ...(editingPlan.courseAgreement && editAgreedTotalInput.trim()
            ? { agreedTotal: Number(editAgreedTotalInput) }
            : {}),
          installments: editRows.map((row) => ({
            amount: Number(row.amount),
            dueDate: row.dueDate,
          })),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setEditError(data.error || "No se pudieron actualizar las cuotas pendientes.");
        return;
      }

      if (data.plan) {
        onPlansChange((current) =>
          current.map((p) => (p.id === editingPlan.id ? (data.plan as AdminInstallmentPlan) : p))
        );
      }
      setFeedback("Cuotas pendientes actualizadas correctamente.");
      setEditingPlan(null);
      router.refresh();
    } catch {
      setEditError("Error de conexión al actualizar el plan.");
    } finally {
      setSavingEdit(false);
    }
  }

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

      onPlansChange((current) =>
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

      onPlansChange((current) =>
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

  // Totales en vivo para el modal de creación
  const createSum = sumInstallmentAmounts(
    createRows.map((row) => Number(row.amount || 0)),
    currency
  );
  const catalogTarget = selectedCatalogItem
    ? roundInstallmentMoney(
        currency === "COP" ? selectedCatalogItem.priceCOP : selectedCatalogItem.priceUSD,
        currency
      )
    : 0;
  const parsedCourseAgreedTotal =
    selectedCatalogItem?.itemType === "course" && Number(agreedTotalInput) > 0
      ? roundInstallmentMoney(Number(agreedTotalInput), currency)
      : 0;
  const createTarget =
    selectedCatalogItem?.itemType === "course"
      ? parsedCourseAgreedTotal || catalogTarget
      : catalogTarget;
  const createRemaining =
    createTarget > 0 ? roundInstallmentMoney(createTarget - createSum, currency) : 0;

  // Totales en vivo para el modal de edición
  const editCurrency: "COP" | "USD" = editingPlan?.currency === "USD" ? "USD" : "COP";
  const editPaidRows = editingPlan
    ? editingPlan.installments.filter((row) => row.status === "PAID")
    : [];
  const editPaidTotal = sumInstallmentAmounts(
    editPaidRows.map((row) => row.amount),
    editCurrency
  );
  const editPendingTotal = sumInstallmentAmounts(
    editRows.map((row) => Number(row.amount || 0)),
    editCurrency
  );
  const editCombinedTotal = roundInstallmentMoney(editPaidTotal + editPendingTotal, editCurrency);
  let editTarget = 0;
  if (editingPlan) {
    if (editingPlan.courseAgreement && Number(editAgreedTotalInput) > 0) {
      editTarget = roundInstallmentMoney(Number(editAgreedTotalInput), editCurrency);
    } else {
      editTarget = roundInstallmentMoney(editingPlan.totalAmount, editCurrency);
    }
  }
  const editRemaining =
    editTarget > 0 ? roundInstallmentMoney(editTarget - editCombinedTotal, editCurrency) : 0;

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
            className="min-h-11 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#8A4BAF] font-dm-sans text-sm bg-white"
          >
            <option value="ALL">Todos los estados</option>
            <option value="ACTIVE">Activos</option>
            <option value="PAST_DUE">En mora</option>
            <option value="COMPLETED">Completados</option>
            <option value="CANCELLED">Dados de baja</option>
          </select>
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#8A4BAF] hover:bg-[#654177] text-white text-sm font-medium font-dm-sans transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            Crear plan personalizado
          </button>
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
        <div className="bg-white rounded-xl border border-gray-200 p-10 text-center space-y-3">
          <CreditCard className="w-10 h-10 text-gray-300 mx-auto" />
          <p className="text-sm text-gray-500 font-dm-sans">
            No hay planes de cuotas para mostrar.
          </p>
          <p className="text-xs text-gray-500 font-dm-sans">
            Usa «Crear plan personalizado» para asignar a un alumno su propio número de cuotas e
            importes.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((plan) => {
            const badge = statusBadges[plan.status] ?? {
              label: plan.status,
              className: "bg-gray-100 text-gray-700",
            };
            const activeAmounts = plan.installments
              .filter((inst) => inst.status !== "CANCELLED")
              .map((inst) => inst.amount);
            const variable = hasDifferentInstallmentAmounts(activeAmounts);
            const summaryText = variable
              ? summarizeInstallmentAmounts(activeAmounts, (value) =>
                  formatMoney(value, plan.currency)
                )
              : formatMoney(plan.installmentAmount, plan.currency);
            const hasInFlightPayment = plan.installments.some(
              (inst) =>
                (inst.status === "PENDING" || inst.status === "OVERDUE") && inst.orderId !== null
            );

            return (
              <section
                key={plan.id}
                className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-gazeta text-xl text-[#654177] break-words">
                        {plan.itemName}
                      </h2>
                      {plan.personalized && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#f8f0f5] text-[#654177] border border-[#e8d5e5]">
                          {plan.courseAgreement ? "Acuerdo de curso" : "Personalizado"}
                        </span>
                      )}
                    </div>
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
                    <p className="text-xs text-gray-500 font-dm-sans break-words">
                      {plan.paidInstallments}/{plan.totalInstallments} pagadas ·{" "}
                      {variable ? `Cuotas: ${summaryText}` : `Cuota: ${summaryText}`} · Total:{" "}
                      {formatMoney(plan.totalAmount, plan.currency)} (contado:{" "}
                      {formatMoney(plan.baseAmount, plan.currency)})
                    </p>
                    {plan.notes && (
                      <p className="text-xs text-gray-600 font-dm-sans italic break-words">
                        Nota: {plan.notes}
                      </p>
                    )}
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
                      <>
                        <button
                          type="button"
                          disabled={hasInFlightPayment}
                          title={
                            hasInFlightPayment
                              ? "Hay una cuota con pago en trámite pendiente de confirmación"
                              : "Ajustar importes, fechas o número de cuotas pendientes"
                          }
                          onClick={() => openEditModal(plan)}
                          className="min-h-10 inline-flex items-center gap-1.5 rounded-lg border border-[#8A4BAF] px-3 py-1.5 text-xs font-medium text-[#654177] hover:bg-[#f8f0f5] disabled:opacity-50"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Editar cuotas pendientes
                        </button>
                        {plan.courseAgreement && plan.itemId ? (
                          <Link
                            href={`/admin/courses/${plan.itemId}`}
                            className="min-h-10 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                          >
                            Alumnos y acceso
                          </Link>
                        ) : (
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
                      </>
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
                        {item.orderId &&
                          (item.status === "PENDING" || item.status === "OVERDUE") && (
                            <Link
                              href={`/admin/orders/${item.orderId}`}
                              className="inline-flex min-h-11 items-center rounded-lg border border-[#654177] px-3 py-2 text-sm font-medium text-[#654177]"
                            >
                              Revisar pedido
                            </Link>
                          )}
                        {!item.orderId &&
                          (item.status === "PENDING" || item.status === "OVERDUE") && (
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

      {/* Modal: Crear plan personalizado por usuario */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-plan-modal-title"
        >
          <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-gray-200">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#8A4BAF] font-dm-sans">
                  Acuerdo flexible por usuario
                </p>
                <h2
                  id="custom-plan-modal-title"
                  className="font-gazeta text-xl text-[#654177] break-words"
                >
                  Crear plan personalizado de cuotas
                </h2>
              </div>
              <button
                type="button"
                disabled={creating}
                onClick={() => setShowCreateModal(false)}
                aria-label="Cerrar"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomPlan} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
                {createError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm font-dm-sans">
                    {createError}
                  </div>
                )}

                {/* Selección de usuario */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-gray-700 font-dm-sans">
                    Usuario / alumno
                  </label>
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Filtrar por nombre o correo..."
                    className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                  />
                  <select
                    required
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                  >
                    <option value="">Selecciona un usuario ({filteredUsers.length})</option>
                    {filteredUsers.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name ? `${user.name} · ${user.email}` : user.email}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Selección de curso/servicio/producto */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-gray-700 font-dm-sans">
                    Curso, sesión, evento o producto
                  </label>
                  <select
                    required
                    value={selectedCatalogKey}
                    onChange={(e) => handleSelectCatalogItem(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                  >
                    <option value="">Selecciona un elemento del catálogo</option>
                    {catalogItems.map((item) => (
                      <option
                        key={`${item.itemType}:${item.itemKey}`}
                        value={`${item.itemType}:${item.itemKey}`}
                      >
                        [
                        {item.visibility === "private"
                          ? "Formación privada"
                          : TYPE_LABELS[item.itemType]}
                        ] {item.title}
                        {item.priceCOP > 0 ? ` · ${formatMoney(item.priceCOP, "COP")}` : ""}
                        {item.priceUSD > 0 ? ` · ${formatMoney(item.priceUSD, "USD")}` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Moneda y días de gracia */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                      Moneda
                    </span>
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-gray-100 p-1">
                      {(["COP", "USD"] as const).map((code) => (
                        <button
                          key={code}
                          type="button"
                          disabled={
                            !selectedCatalogItem ||
                            (selectedCatalogItem.itemType !== "course" &&
                              (code === "COP"
                                ? selectedCatalogItem.priceCOP
                                : selectedCatalogItem.priceUSD) <= 0)
                          }
                          onClick={() => handleSelectCurrency(code)}
                          className={`min-h-[44px] rounded-md text-xs font-semibold font-dm-sans transition-colors disabled:opacity-40 ${
                            currency === code
                              ? "bg-white text-[#654177] shadow-sm"
                              : "text-gray-600 hover:text-gray-900"
                          }`}
                        >
                          {code}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                      Días de gracia (0–30)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={graceDays}
                      onChange={(e) => setGraceDays(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                    />
                  </div>
                </div>

                {selectedCatalogItem?.itemType === "course" && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                      Total acordado ({currency}) — editable para cursos públicos o privados
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={currency === "COP" ? 1 : 0.01}
                      value={agreedTotalInput}
                      onChange={(e) => setAgreedTotalInput(e.target.value)}
                      placeholder={
                        catalogTarget > 0
                          ? String(catalogTarget)
                          : `Ej.: ${currency === "COP" ? "9000000" : "500"}`
                      }
                      className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                    />
                    <p className="mt-1 text-[11px] text-gray-500 font-dm-sans">
                      {catalogTarget > 0
                        ? `Precio de catálogo: ${formatMoney(catalogTarget, currency)}. Puedes mantenerlo o ajustar un total pactado a medida.`
                        : "Esta formación no tiene precio fijo en esta moneda: indica el total acordado con el alumno."}
                    </p>
                  </div>
                )}

                {/* Atajo rápido: añadir bloque de cuotas iguales */}
                <div className="rounded-xl border border-[#e8d5e5] bg-[#f8f0f5]/70 p-3 space-y-2.5">
                  <p className="text-xs font-semibold text-[#654177] font-dm-sans">
                    Atajo rápido: añadir varias cuotas iguales de golpe
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                        Cantidad
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={MAX_INSTALLMENTS}
                        value={bulkCount}
                        onChange={(e) => setBulkCount(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                        Importe ({currency})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={currency === "COP" ? 1 : 0.01}
                        value={bulkAmount}
                        onChange={(e) => setBulkAmount(e.target.value)}
                        placeholder={currency === "COP" ? "500000" : "100"}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                        Cada (días)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={bulkIntervalDays}
                        onChange={(e) => setBulkIntervalDays(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => appendBlock("create", bulkCount, bulkAmount, bulkIntervalDays)}
                    className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#8A4BAF] text-[#654177] hover:bg-[#f8f0f5] text-xs font-semibold font-dm-sans"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir bloque de cuotas
                  </button>
                </div>

                {/* Lista editable de cuotas */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-gray-900 font-dm-sans">
                      Calendario de cuotas ({createRows.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => appendSingleRow("create")}
                      className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#f8f0f5] text-[#654177] hover:bg-[#eeddf0] text-xs font-medium font-dm-sans"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir 1 cuota
                    </button>
                  </div>

                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {createRows.map((row, idx) => (
                      <div
                        key={row.localId}
                        className="rounded-lg border border-gray-200 p-2.5 bg-white space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#654177] font-dm-sans">
                            Cuota {idx + 1}
                          </span>
                          {createRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setCreateRows((curr) =>
                                  curr.filter((item) => item.localId !== row.localId)
                                )
                              }
                              aria-label={`Eliminar cuota ${idx + 1}`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                              Importe ({currency})
                            </label>
                            <input
                              type="number"
                              required
                              min={0}
                              step={currency === "COP" ? 1 : 0.01}
                              value={row.amount}
                              onChange={(e) =>
                                setCreateRows((curr) =>
                                  curr.map((item) =>
                                    item.localId === row.localId
                                      ? { ...item, amount: e.target.value }
                                      : item
                                  )
                                )
                              }
                              placeholder={currency === "COP" ? "Ej.: 3500000" : "Ej.: 250"}
                              className="w-full min-h-[42px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                              Fecha de vencimiento
                            </label>
                            <input
                              type="date"
                              required
                              value={row.dueDate}
                              onChange={(e) =>
                                setCreateRows((curr) =>
                                  curr.map((item) =>
                                    item.localId === row.localId
                                      ? { ...item, dueDate: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full min-h-[42px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Resumen en vivo del importe total */}
                <div className="rounded-xl bg-gray-50 border border-gray-200 p-3 text-xs font-dm-sans space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-gray-700">
                      Suma de {createRows.length} cuota{createRows.length === 1 ? "" : "s"}:{" "}
                      <strong>{formatMoney(createSum, currency)}</strong>
                    </span>
                    {createTarget > 0 && (
                      <span className="text-gray-600">
                        Precio establecido: <strong>{formatMoney(createTarget, currency)}</strong>
                      </span>
                    )}
                  </div>
                  {createTarget > 0 && createRemaining > 0 && (
                    <p className="text-amber-700 font-medium">
                      Faltan {formatMoney(createRemaining, currency)} por repartir para completar el
                      importe establecido.
                    </p>
                  )}
                  {createTarget > 0 && createRemaining === 0 && (
                    <p className="text-green-700 font-medium">
                      La suma coincide exactamente con el importe establecido.
                    </p>
                  )}
                  {createTarget > 0 && createRemaining < 0 && (
                    <p className="text-amber-700 font-medium">
                      Sobran {formatMoney(Math.abs(createRemaining), currency)} para igualar el
                      precio establecido.
                    </p>
                  )}
                </div>

                {selectedCatalogItem?.itemType === "course" && (
                  <label className="flex items-start gap-3 p-3 rounded-xl border border-gray-200 bg-gray-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={grantCourseAccess}
                      onChange={(e) => setGrantCourseAccess(e.target.checked)}
                      className="h-5 w-5 accent-[#8A4BAF] mt-0.5 shrink-0"
                    />
                    <span className="text-xs text-gray-700 font-dm-sans">
                      <strong>Dar acceso inmediato al curso desde hoy.</strong> Si lo dejas
                      desmarcado, el acceso se activará automáticamente al confirmarse la 1.ª cuota.
                    </span>
                  </label>
                )}

                <div>
                  <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                    Nota interna (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej.: Acuerdo personalizado en 8 meses (1×3.5M + 1×1M + 9×500k)"
                    className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 sm:px-6 py-4 border-t border-gray-200 bg-gray-50">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setShowCreateModal(false)}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 text-sm font-medium font-dm-sans hover:bg-gray-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating || createTarget <= 0 || createRemaining !== 0}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-[#8A4BAF] hover:bg-[#654177] text-white text-sm font-medium font-dm-sans disabled:opacity-50"
                >
                  {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                  Crear plan personalizado
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Editar cuotas pendientes de un plan existente */}
      {editingPlan && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-plan-modal-title"
        >
          <div className="bg-white w-full sm:max-w-2xl max-h-[92vh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-gray-200">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#8A4BAF] font-dm-sans">
                  {editingPlan.userName || editingPlan.userEmail}
                </p>
                <h2
                  id="edit-plan-modal-title"
                  className="font-gazeta text-xl text-[#654177] break-words"
                >
                  Editar cuotas pendientes · {editingPlan.itemName}
                </h2>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingPlan(null)}
                aria-label="Cerrar"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditPlan} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
                {editError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm font-dm-sans">
                    {editError}
                  </div>
                )}

                {editPaidRows.length > 0 && (
                  <div className="rounded-xl bg-green-50 border border-green-200 p-3 text-xs text-green-800 font-dm-sans">
                    <strong>
                      {editPaidRows.length} cuota{editPaidRows.length === 1 ? "" : "s"} ya pagada
                      {editPaidRows.length === 1 ? "" : "s"} (
                      {formatMoney(editPaidTotal, editCurrency)}):
                    </strong>{" "}
                    permanecen intactas. Solo se modifican las cuotas pendientes.
                  </div>
                )}

                {editingPlan.courseAgreement && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                      Total acordado del curso ({editCurrency})
                    </label>
                    <input
                      type="number"
                      min={editPaidTotal > 0 ? editPaidTotal : 0}
                      step={editCurrency === "COP" ? 1 : 0.01}
                      value={editAgreedTotalInput}
                      onChange={(e) => setEditAgreedTotalInput(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                    />
                    <p className="mt-1 text-[11px] text-gray-500 font-dm-sans">
                      Las cuotas pagadas permanecen intactas y las sustituidas se conservan en el
                      historial.
                    </p>
                  </div>
                )}

                {/* Atajo rápido para bloque de cuotas pendientes */}
                <div className="rounded-xl border border-[#e8d5e5] bg-[#f8f0f5]/70 p-3 space-y-2.5">
                  <p className="text-xs font-semibold text-[#654177] font-dm-sans">
                    Atajo rápido: añadir bloque de cuotas pendientes
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                        Cantidad
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={MAX_INSTALLMENTS}
                        value={editBulkCount}
                        onChange={(e) => setEditBulkCount(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                        Importe ({editCurrency})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={editCurrency === "COP" ? 1 : 0.01}
                        value={editBulkAmount}
                        onChange={(e) => setEditBulkAmount(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                        Cada (días)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={editBulkIntervalDays}
                        onChange={(e) => setEditBulkIntervalDays(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      appendBlock("edit", editBulkCount, editBulkAmount, editBulkIntervalDays)
                    }
                    className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#8A4BAF] text-[#654177] hover:bg-[#f8f0f5] text-xs font-semibold font-dm-sans"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir bloque
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-gray-900 font-dm-sans">
                      Cuotas pendientes ({editRows.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => appendSingleRow("edit")}
                      className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#f8f0f5] text-[#654177] hover:bg-[#eeddf0] text-xs font-medium font-dm-sans"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir 1 cuota
                    </button>
                  </div>

                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {editRows.map((row, idx) => (
                      <div
                        key={row.localId}
                        className="rounded-lg border border-gray-200 p-2.5 bg-white space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#654177] font-dm-sans">
                            Cuota pendiente {idx + 1}
                          </span>
                          {editRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditRows((curr) =>
                                  curr.filter((item) => item.localId !== row.localId)
                                )
                              }
                              aria-label={`Eliminar cuota pendiente ${idx + 1}`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                              Importe ({editCurrency})
                            </label>
                            <input
                              type="number"
                              required
                              min={0}
                              step={editCurrency === "COP" ? 1 : 0.01}
                              value={row.amount}
                              onChange={(e) =>
                                setEditRows((curr) =>
                                  curr.map((item) =>
                                    item.localId === row.localId
                                      ? { ...item, amount: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full min-h-[42px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                              Fecha de vencimiento
                            </label>
                            <input
                              type="date"
                              required
                              value={row.dueDate}
                              onChange={(e) =>
                                setEditRows((curr) =>
                                  curr.map((item) =>
                                    item.localId === row.localId
                                      ? { ...item, dueDate: e.target.value }
                                      : item
                                  )
                                )
                              }
                              className="w-full min-h-[42px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-gray-50 border border-gray-200 p-3 text-xs font-dm-sans space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-gray-700">
                      Total (pagado + pendientes):{" "}
                      <strong>{formatMoney(editCombinedTotal, editCurrency)}</strong>
                    </span>
                    {editTarget > 0 && (
                      <span className="text-gray-600">
                        Total acordado: <strong>{formatMoney(editTarget, editCurrency)}</strong>
                      </span>
                    )}
                  </div>
                  {editTarget > 0 && editRemaining > 0 && (
                    <p className="text-amber-700 font-medium">
                      Faltan {formatMoney(editRemaining, editCurrency)} para completar el total
                      acordado.
                    </p>
                  )}
                  {editTarget > 0 && editRemaining === 0 && (
                    <p className="text-green-700 font-medium">
                      La suma coincide exactamente con el total acordado.
                    </p>
                  )}
                  {editTarget > 0 && editRemaining < 0 && (
                    <p className="text-amber-700 font-medium">
                      Sobran {formatMoney(Math.abs(editRemaining), editCurrency)} para igualar el
                      total acordado.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                    Nota interna (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 sm:px-6 py-4 border-t border-gray-200 bg-gray-50">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditingPlan(null)}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 text-sm font-medium font-dm-sans hover:bg-gray-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || editRemaining !== 0}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-[#8A4BAF] hover:bg-[#654177] text-white text-sm font-medium font-dm-sans disabled:opacity-50"
                >
                  {savingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
                  Guardar cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
