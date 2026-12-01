"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  computeInstallmentPriceWarning,
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  roundInstallmentMoney,
  suggestInstallmentAmount,
  summarizeInstallmentAmounts,
  sumInstallmentAmounts,
  type InstallmentItemType,
  type NormalizedInstallmentOptionInput,
} from "@/lib/checkout/installments";

import type { ConfigurableCatalogItem } from "@/lib/services/installment-config";

type TypeFilter = "ALL" | "course" | "sessions" | "event" | "product";

interface EditableOptionRow {
  localId: string;
  count: string;
  mode: "equal" | "custom";
  surchargePercent: string;
  amountCOP: string;
  amountUSD: string;
  amountsCOP: string[];
  amountsUSD: string[];
  label: string;
}

function resizeAmountList(list: string[], nextCount: number, fallback: string): string[] {
  const safeCount = Math.min(MAX_INSTALLMENTS, Math.max(MIN_INSTALLMENTS, nextCount));
  if (list.length === safeCount) {
    return list;
  }
  if (list.length > safeCount) {
    return list.slice(0, safeCount);
  }
  const fillValue = list.length > 0 ? list[list.length - 1] : fallback;
  return [...list, ...Array.from({ length: safeCount - list.length }, () => fillValue)];
}

const TYPE_LABELS: Record<InstallmentItemType, string> = {
  course: "Curso / Formación",
  session: "Sesión individual",
  pack: "Pack de sesiones",
  event: "Evento",
  product: "Producto digital",
};

function formatCOP(amount: number) {
  return `$${Math.round(amount).toLocaleString("es-CO")} COP`;
}

function formatUSD(amount: number) {
  return `$${amount.toFixed(2)} USD`;
}

function nextDefaultCount(rows: EditableOptionRow[]): number {
  const used = new Set(rows.map((r) => Number(r.count)));
  for (const candidate of [2, 3, 4, 6, 8, 12]) {
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  for (let n = MIN_INSTALLMENTS; n <= MAX_INSTALLMENTS; n++) {
    if (!used.has(n)) {
      return n;
    }
  }
  return MIN_INSTALLMENTS;
}

function describeDelta(total: number, base: number, currency: "COP" | "USD", exact: boolean) {
  if (base <= 0 || total <= 0) {
    return null;
  }
  const diff = roundInstallmentMoney(total - base, currency);
  if (diff < 0) {
    const missing = Math.abs(diff);
    const formatted = currency === "COP" ? formatCOP(missing) : formatUSD(missing);
    return {
      text: `Faltan ${formatted} para igualar el precio al contado`,
      tone: "warning" as const,
    };
  }
  if (diff === 0) {
    return { text: "Exacto · Sin recargo (0 %)", tone: "neutral" as const };
  }
  const pct = Math.round((diff / base) * 1000) / 10;
  const formatted = currency === "COP" ? formatCOP(diff) : formatUSD(diff);
  if (exact) {
    return {
      text: `Sobran ${formatted} para igualar el precio al contado`,
      tone: "warning" as const,
    };
  }
  return { text: `+${formatted} (+${pct}%)`, tone: "surcharge" as const };
}

export function InstallmentConfigManager({
  items,
  onItemUpdated,
  initialOpenItemKey,
}: {
  items: ConfigurableCatalogItem[];
  onItemUpdated: (updated: ConfigurableCatalogItem) => void;
  initialOpenItemKey?: string;
}) {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [search, setSearch] = useState("");
  const [editingItem, setEditingItem] = useState<ConfigurableCatalogItem | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [intervalDays, setIntervalDays] = useState("30");
  const [graceDays, setGraceDays] = useState("5");
  const [rows, setRows] = useState<EditableOptionRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const openedInitialRef = useRef(false);

  useEffect(() => {
    if (!initialOpenItemKey || openedInitialRef.current) {
      return;
    }
    const target = items.find((item) => `${item.itemType}:${item.itemKey}` === initialOpenItemKey);
    if (target) {
      openedInitialRef.current = true;
      openEditor(target);
    }
  }, [initialOpenItemKey, items]);

  const filtered = items.filter((item) => {
    let matchesType = true;
    if (typeFilter === "sessions") {
      matchesType = item.itemType === "session" || item.itemType === "pack";
    } else if (typeFilter !== "ALL") {
      matchesType = item.itemType === typeFilter;
    }
    const term = search.trim().toLowerCase();
    const matchesSearch =
      !term ||
      item.title.toLowerCase().includes(term) ||
      (item.subtitle?.toLowerCase().includes(term) ?? false);
    return matchesType && matchesSearch;
  });

  function openEditor(item: ConfigurableCatalogItem) {
    setEditingItem(item);
    setEnabled(item.config.enabled);
    setIntervalDays(String(item.config.intervalDays));
    setGraceDays(String(item.config.graceDays));
    setRows(
      item.config.options.map((opt, idx) => {
        const isCustom =
          opt.amountsCOP?.length === opt.count || opt.amountsUSD?.length === opt.count;
        const amountsCOP =
          Array.isArray(opt.amountsCOP) && opt.amountsCOP.length === opt.count
            ? opt.amountsCOP.map(String)
            : Array.from({ length: opt.count }, () =>
                opt.amountCOP > 0 ? String(opt.amountCOP) : ""
              );
        const amountsUSD =
          Array.isArray(opt.amountsUSD) && opt.amountsUSD.length === opt.count
            ? opt.amountsUSD.map(String)
            : Array.from({ length: opt.count }, () =>
                opt.amountUSD > 0 ? String(opt.amountUSD) : ""
              );
        return {
          localId: `${opt.count}-${idx}`,
          count: String(opt.count),
          mode: isCustom ? "custom" : "equal",
          surchargePercent:
            !isCustom && opt.surchargePercent !== undefined ? String(opt.surchargePercent) : "",
          amountCOP: opt.amountCOP > 0 ? String(opt.amountCOP) : "",
          amountUSD: opt.amountUSD > 0 ? String(opt.amountUSD) : "",
          amountsCOP,
          amountsUSD,
          label: opt.label || "",
        };
      })
    );
    setModalError(null);
  }

  function closeEditor() {
    if (saving) {
      return;
    }
    setEditingItem(null);
    setModalError(null);
  }

  function addOptionRow() {
    if (!editingItem) {
      return;
    }
    const count = nextDefaultCount(rows);
    const defaultCOP =
      editingItem.priceCOP > 0
        ? String(suggestInstallmentAmount(editingItem.priceCOP, count, "COP", 0))
        : "";
    const defaultUSD =
      editingItem.priceUSD > 0
        ? String(suggestInstallmentAmount(editingItem.priceUSD, count, "USD", 0))
        : "";
    setRows((current) => [
      ...current,
      {
        localId: `new-${Date.now()}-${Math.random()}`,
        count: String(count),
        mode: "equal",
        surchargePercent: "0",
        amountCOP: defaultCOP,
        amountUSD: defaultUSD,
        amountsCOP: Array.from({ length: count }, () => defaultCOP),
        amountsUSD: Array.from({ length: count }, () => defaultUSD),
        label: "",
      },
    ]);
  }

  function updateRow(localId: string, patch: Partial<EditableOptionRow>) {
    setRows((current) =>
      current.map((row) => (row.localId === localId ? { ...row, ...patch } : row))
    );
  }

  function removeRow(localId: string) {
    setRows((current) => current.filter((row) => row.localId !== localId));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) {
      return;
    }

    setSaving(true);
    setModalError(null);
    setFeedback(null);

    try {
      const payloadOptions = rows.map((row) => {
        const count = Number(row.count);
        if (row.mode === "custom") {
          const parsedCOP = row.amountsCOP.slice(0, count).map((v) => Number(v || 0));
          const parsedUSD = row.amountsUSD.slice(0, count).map((v) => Number(v || 0));
          const hasCOP = parsedCOP.some((v) => v > 0);
          const hasUSD = parsedUSD.some((v) => v > 0);
          return {
            count,
            amountCOP: hasCOP ? parsedCOP[0] : 0,
            amountUSD: hasUSD ? parsedUSD[0] : 0,
            ...(hasCOP ? { amountsCOP: parsedCOP } : {}),
            ...(hasUSD ? { amountsUSD: parsedUSD } : {}),
            label: row.label.trim() || undefined,
          };
        }
        return {
          count,
          ...(row.surchargePercent === ""
            ? { amountCOP: Number(row.amountCOP), amountUSD: Number(row.amountUSD) }
            : { surchargePercent: Number(row.surchargePercent) }),
          label: row.label.trim() || undefined,
        };
      });

      const response = await fetch("/api/admin/installments/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemType: editingItem.itemType,
          itemKey: editingItem.itemKey,
          itemTitle: editingItem.title,
          enabled,
          intervalDays: Number(intervalDays),
          graceDays: Number(graceDays),
          options: payloadOptions,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setModalError(data.error || "No se pudo guardar la configuración.");
        return;
      }

      const savedConfig = data.config as {
        enabled: boolean;
        intervalDays: number;
        graceDays: number;
        options: NormalizedInstallmentOptionInput[];
      };

      const updatedItem: ConfigurableCatalogItem = {
        ...editingItem,
        config: savedConfig,
        priceWarning: computeInstallmentPriceWarning(
          savedConfig,
          editingItem.priceCOP,
          editingItem.priceUSD
        ),
        updatedAt: data.updatedAt ?? new Date().toISOString(),
      };
      onItemUpdated(updatedItem);

      setFeedback(
        savedConfig.enabled
          ? `Cuotas activadas para «${editingItem.title}».`
          : `Cuotas desactivadas para «${editingItem.title}».`
      );
      setEditingItem(null);
    } catch {
      setModalError("Error de conexión al guardar la configuración.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 min-w-0">
      <div className="bg-[#f8f0f5] border border-[#e8d5e5] rounded-xl p-4 text-sm text-[#4a3556] font-dm-sans">
        Configura aquí el número de cuotas y el importe por pago (en COP y USD) de cada curso,
        sesión, evento o producto digital. Los cambios aplican únicamente a nuevas compras; los
        planes ya contratados mantienen sus importes y fechas originales.
      </div>

      {feedback && (
        <div className="flex items-start gap-2 bg-green-50 border border-green-200 text-green-800 rounded-xl p-3.5 text-sm font-dm-sans">
          <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar curso, sesión, evento o producto..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
            />
          </div>
          <select
            aria-label="Filtrar por tipo de producto"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
            className="min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
          >
            <option value="ALL">Todos los tipos ({items.length})</option>
            <option value="course">
              Cursos / Formaciones ({items.filter((i) => i.itemType === "course").length})
            </option>
            <option value="sessions">
              Sesiones y Packs (
              {items.filter((i) => i.itemType === "session" || i.itemType === "pack").length})
            </option>
            <option value="event">
              Eventos ({items.filter((i) => i.itemType === "event").length})
            </option>
            <option value="product">
              Productos digitales ({items.filter((i) => i.itemType === "product").length})
            </option>
          </select>
        </div>
      </div>

      {/* Lista de catálogo */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-500 font-dm-sans text-sm">
          No se encontraron productos o servicios con los filtros aplicados.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((item) => {
            const activeCounts = item.config.options.map((o) => o.count).join(", ");
            return (
              <div
                key={`${item.itemType}:${item.itemKey}`}
                className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-2.5 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-50 text-[#654177]">
                      {TYPE_LABELS[item.itemType]}
                    </span>
                    {item.config.enabled ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700">
                        Cuotas activas ({activeCounts})
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                        Solo pago único
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="font-semibold text-gray-900 font-dm-sans break-words">
                      {item.title}
                    </h3>
                    {item.subtitle && (
                      <p className="text-xs text-gray-500 font-dm-sans mt-0.5">{item.subtitle}</p>
                    )}
                  </div>

                  <div className="bg-gray-50 rounded-lg px-3 py-2 text-xs text-gray-700 font-dm-sans flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      Contado COP:{" "}
                      <strong>{item.priceCOP > 0 ? formatCOP(item.priceCOP) : "—"}</strong>
                    </span>
                    <span>
                      Contado USD:{" "}
                      <strong>{item.priceUSD > 0 ? formatUSD(item.priceUSD) : "—"}</strong>
                    </span>
                  </div>

                  {item.config.enabled && item.config.options.length > 0 && (
                    <div className="space-y-1 text-xs text-gray-700 font-dm-sans">
                      {item.config.options.map((opt) => {
                        let copText = "";
                        if (Array.isArray(opt.amountsCOP) && opt.amountsCOP.length === opt.count) {
                          copText = summarizeInstallmentAmounts(opt.amountsCOP, formatCOP);
                        } else if (opt.amountCOP > 0) {
                          copText = `${opt.count} × ${formatCOP(opt.amountCOP)}`;
                        }
                        let usdText = "";
                        if (Array.isArray(opt.amountsUSD) && opt.amountsUSD.length === opt.count) {
                          usdText = summarizeInstallmentAmounts(opt.amountsUSD, formatUSD);
                        } else if (opt.amountUSD > 0) {
                          usdText = `${opt.count} × ${formatUSD(opt.amountUSD)}`;
                        }
                        return (
                          <div
                            key={opt.count}
                            className="flex flex-wrap items-center justify-between gap-1 border-b border-gray-100 last:border-0 pb-1 last:pb-0"
                          >
                            <span className="font-medium text-gray-800">
                              {opt.label || `${opt.count} cuotas`}
                            </span>
                            <span className="text-gray-600 text-right">
                              {copText}
                              {copText && usdText ? " · " : ""}
                              {usdText}
                            </span>
                          </div>
                        );
                      })}
                      <p className="text-[11px] text-gray-500 pt-1">
                        Cada {item.config.intervalDays} días · {item.config.graceDays} días de
                        gracia
                      </p>
                    </div>
                  )}

                  {item.priceWarning && (
                    <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-xs text-amber-800 font-dm-sans">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{item.priceWarning}</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openEditor(item)}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#8A4BAF] text-[#654177] hover:bg-[#f8f0f5] text-sm font-medium font-dm-sans transition-colors"
                >
                  <Settings2 className="w-4 h-4" />
                  Configurar cuotas
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de configuración */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="installment-config-modal-title"
        >
          <div className="bg-white w-full sm:max-w-xl max-h-[92vh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col overflow-hidden">
            {/* Cabecera fija */}
            <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-gray-200">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#8A4BAF] font-dm-sans">
                  {TYPE_LABELS[editingItem.itemType]}
                </p>
                <h2
                  id="installment-config-modal-title"
                  className="font-gazeta text-xl text-[#654177] break-words"
                >
                  {editingItem.title}
                </h2>
                <p className="text-xs text-gray-500 font-dm-sans mt-0.5">
                  Contado: {editingItem.priceCOP > 0 ? formatCOP(editingItem.priceCOP) : "Sin COP"}{" "}
                  · {editingItem.priceUSD > 0 ? formatUSD(editingItem.priceUSD) : "Sin USD"}
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="Cerrar configuración"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Formulario con scroll */}
            <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
                {modalError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm font-dm-sans">
                    {modalError}
                  </div>
                )}

                {/* Activar/desactivar */}
                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-gray-200 bg-gray-50 cursor-pointer min-h-[48px]">
                  <div>
                    <span className="block text-sm font-medium text-gray-900 font-dm-sans">
                      Permitir pago en cuotas
                    </span>
                    <span className="block text-xs text-gray-500 font-dm-sans">
                      Muestra el selector de cuotas en el checkout (PayPal y Bre-B)
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setEnabled(next);
                      if (next && rows.length === 0) {
                        addOptionRow();
                      }
                    }}
                    className="h-5 w-5 accent-[#8A4BAF] shrink-0"
                  />
                </label>

                {/* Intervalo y gracia */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                      Cada cuántos días (7–90)
                    </label>
                    <input
                      type="number"
                      min={7}
                      max={90}
                      value={intervalDays}
                      onChange={(e) => setIntervalDays(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                    />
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

                {/* Opciones de cuotas */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-gray-900 font-dm-sans">
                      Opciones de cuotas
                    </h3>
                    <button
                      type="button"
                      onClick={addOptionRow}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f8f0f5] text-[#654177] hover:bg-[#eeddf0] text-xs font-medium font-dm-sans"
                    >
                      <Plus className="w-4 h-4" />
                      Añadir opción
                    </button>
                  </div>

                  <p className="text-xs text-gray-600 font-dm-sans">
                    Puedes configurar cuotas iguales (sin recargo o con porcentaje opcional) o
                    elegir <strong>Importes por cuota</strong> para definir un importe distinto en
                    cada pago. Para planes exclusivos de un alumno concreto, usa «Crear plan
                    personalizado» en la pestaña Planes.
                  </p>

                  {rows.length === 0 ? (
                    <p className="text-xs text-gray-500 font-dm-sans border border-dashed border-gray-300 rounded-lg p-4 text-center">
                      No hay opciones añadidas. Pulsa «Añadir opción» para crear un plan de 2, 3 o
                      más cuotas.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {rows.map((row) => {
                        const countNum = Number(row.count);
                        const validCount =
                          Number.isInteger(countNum) &&
                          countNum >= MIN_INSTALLMENTS &&
                          countNum <= MAX_INSTALLMENTS;
                        const hasSurcharge = row.mode === "equal" && row.surchargePercent !== "";
                        const surcharge = Number(row.surchargePercent);
                        const copNum = hasSurcharge
                          ? suggestInstallmentAmount(
                              editingItem.priceCOP,
                              countNum,
                              "COP",
                              surcharge
                            )
                          : Number(row.amountCOP);
                        const usdNum = hasSurcharge
                          ? suggestInstallmentAmount(
                              editingItem.priceUSD,
                              countNum,
                              "USD",
                              surcharge
                            )
                          : Number(row.amountUSD);

                        const customCOPNums = validCount
                          ? row.amountsCOP.slice(0, countNum).map((v) => Number(v || 0))
                          : [];
                        const customUSDNums = validCount
                          ? row.amountsUSD.slice(0, countNum).map((v) => Number(v || 0))
                          : [];

                        let totalCOP = 0;
                        if (row.mode === "custom") {
                          totalCOP = sumInstallmentAmounts(customCOPNums, "COP");
                        } else if (validCount && copNum > 0) {
                          totalCOP = roundInstallmentMoney(countNum * copNum, "COP");
                        }
                        let totalUSD = 0;
                        if (row.mode === "custom") {
                          totalUSD = sumInstallmentAmounts(customUSDNums, "USD");
                        } else if (validCount && usdNum > 0) {
                          totalUSD = roundInstallmentMoney(countNum * usdNum, "USD");
                        }
                        const exact = row.mode === "custom";
                        const deltaCOP = describeDelta(
                          totalCOP,
                          editingItem.priceCOP,
                          "COP",
                          exact
                        );
                        const deltaUSD = describeDelta(
                          totalUSD,
                          editingItem.priceUSD,
                          "USD",
                          exact
                        );

                        return (
                          <div
                            key={row.localId}
                            className="border border-gray-200 rounded-xl p-3.5 space-y-3 bg-white"
                          >
                            <div className="flex items-end gap-2">
                              <div className="flex-1 min-w-0">
                                <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                                  N.º de cuotas ({MIN_INSTALLMENTS}–{MAX_INSTALLMENTS})
                                </label>
                                <input
                                  type="number"
                                  min={MIN_INSTALLMENTS}
                                  max={MAX_INSTALLMENTS}
                                  required
                                  value={row.count}
                                  onChange={(e) => {
                                    const nextCountStr = e.target.value;
                                    const nextCount = Number(nextCountStr);
                                    const canResize =
                                      Number.isInteger(nextCount) &&
                                      nextCount >= MIN_INSTALLMENTS &&
                                      nextCount <= MAX_INSTALLMENTS;
                                    updateRow(row.localId, {
                                      count: nextCountStr,
                                      ...(canResize
                                        ? {
                                            amountsCOP: resizeAmountList(
                                              row.amountsCOP,
                                              nextCount,
                                              copNum > 0 ? String(copNum) : ""
                                            ),
                                            amountsUSD: resizeAmountList(
                                              row.amountsUSD,
                                              nextCount,
                                              usdNum > 0 ? String(usdNum) : ""
                                            ),
                                          }
                                        : {}),
                                    });
                                  }}
                                  className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                                />
                              </div>

                              <button
                                type="button"
                                onClick={() => removeRow(row.localId)}
                                aria-label="Eliminar opción de cuotas"
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-gray-200 text-red-600 hover:bg-red-50 shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Selector de modalidad: cuotas iguales vs importes por cuota */}
                            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-gray-100 p-1">
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(row.localId, {
                                    mode: "equal",
                                    amountCOP: row.amountsCOP[0] || row.amountCOP,
                                    amountUSD: row.amountsUSD[0] || row.amountUSD,
                                  })
                                }
                                className={`min-h-[40px] px-2.5 py-1.5 rounded-md text-xs font-medium font-dm-sans transition-colors ${
                                  row.mode === "equal"
                                    ? "bg-white text-[#654177] shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                }`}
                              >
                                Cuotas iguales
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const safeCount = validCount ? countNum : MIN_INSTALLMENTS;
                                  const seedCOP = copNum > 0 ? String(copNum) : row.amountCOP;
                                  const seedUSD = usdNum > 0 ? String(usdNum) : row.amountUSD;
                                  updateRow(row.localId, {
                                    mode: "custom",
                                    surchargePercent: "",
                                    amountsCOP:
                                      row.amountsCOP.some((v) => v !== "") &&
                                      row.amountsCOP.length === safeCount
                                        ? row.amountsCOP
                                        : Array.from({ length: safeCount }, () => seedCOP),
                                    amountsUSD:
                                      row.amountsUSD.some((v) => v !== "") &&
                                      row.amountsUSD.length === safeCount
                                        ? row.amountsUSD
                                        : Array.from({ length: safeCount }, () => seedUSD),
                                  });
                                }}
                                className={`min-h-[40px] px-2.5 py-1.5 rounded-md text-xs font-medium font-dm-sans transition-colors ${
                                  row.mode === "custom"
                                    ? "bg-white text-[#654177] shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                }`}
                              >
                                Importes por cuota
                              </button>
                            </div>

                            {row.mode === "equal" ? (
                              <>
                                <label className="block text-xs font-medium text-gray-700 font-dm-sans">
                                  Recargo opcional sobre el contado (%)
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={row.surchargePercent}
                                    onChange={(e) => {
                                      const surchargePercent = e.target.value;
                                      updateRow(row.localId, {
                                        surchargePercent,
                                        ...(surchargePercent === "" && {
                                          amountCOP: copNum > 0 ? String(copNum) : "",
                                          amountUSD: usdNum > 0 ? String(usdNum) : "",
                                        }),
                                      });
                                    }}
                                    placeholder="Vacío = importe manual"
                                    className="mt-1 w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                                  />
                                </label>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                                      Importe por cuota (COP)
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      step={1}
                                      value={hasSurcharge ? copNum || "" : row.amountCOP}
                                      onChange={(e) => {
                                        const preservedUSD = usdNum > 0 ? String(usdNum) : "";
                                        updateRow(row.localId, {
                                          surchargePercent: "",
                                          amountCOP: e.target.value,
                                          amountUSD: hasSurcharge ? preservedUSD : row.amountUSD,
                                        });
                                      }}
                                      placeholder="Ej.: 150000"
                                      className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                                      Importe por cuota (USD)
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      step="0.01"
                                      value={hasSurcharge ? usdNum || "" : row.amountUSD}
                                      onChange={(e) => {
                                        const preservedCOP = copNum > 0 ? String(copNum) : "";
                                        updateRow(row.localId, {
                                          surchargePercent: "",
                                          amountCOP: hasSurcharge ? preservedCOP : row.amountCOP,
                                          amountUSD: e.target.value,
                                        });
                                      }}
                                      placeholder="Ej.: 40"
                                      className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                                    />
                                  </div>
                                </div>
                              </>
                            ) : (
                              <div className="space-y-2">
                                <p className="text-[11px] text-gray-500 font-dm-sans">
                                  La suma de las cuotas debe coincidir con el precio al contado. Usa
                                  «Copiar a siguientes» para rellenar varias cuotas iguales.
                                </p>
                                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                  {Array.from(
                                    { length: validCount ? countNum : MIN_INSTALLMENTS },
                                    (_, idx) => (
                                      <div
                                        key={idx}
                                        className="rounded-lg border border-gray-200 bg-gray-50/60 p-2.5 space-y-2"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-xs font-semibold text-[#654177] font-dm-sans">
                                            Cuota {idx + 1}
                                          </span>
                                          {idx < (validCount ? countNum : MIN_INSTALLMENTS) - 1 && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const nextCOP = [...row.amountsCOP];
                                                const nextUSD = [...row.amountsUSD];
                                                const valCOP = nextCOP[idx] ?? "";
                                                const valUSD = nextUSD[idx] ?? "";
                                                const totalLen = validCount
                                                  ? countNum
                                                  : MIN_INSTALLMENTS;
                                                for (let j = idx + 1; j < totalLen; j++) {
                                                  nextCOP[j] = valCOP;
                                                  nextUSD[j] = valUSD;
                                                }
                                                updateRow(row.localId, {
                                                  amountsCOP: nextCOP,
                                                  amountsUSD: nextUSD,
                                                });
                                              }}
                                              className="text-[11px] font-medium text-[#4944a4] hover:underline py-1"
                                            >
                                              Copiar a siguientes
                                            </button>
                                          )}
                                        </div>
                                        <div className="grid grid-cols-2 gap-2">
                                          <div>
                                            <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                                              COP
                                            </label>
                                            <input
                                              type="number"
                                              min={0}
                                              step={1}
                                              value={row.amountsCOP[idx] ?? ""}
                                              onChange={(e) => {
                                                const next = [...row.amountsCOP];
                                                next[idx] = e.target.value;
                                                updateRow(row.localId, { amountsCOP: next });
                                              }}
                                              placeholder="Ej.: 500000"
                                              className="w-full min-h-[40px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                                            />
                                          </div>
                                          <div>
                                            <label className="block text-[11px] text-gray-600 font-dm-sans mb-0.5">
                                              USD
                                            </label>
                                            <input
                                              type="number"
                                              min={0}
                                              step="0.01"
                                              value={row.amountsUSD[idx] ?? ""}
                                              onChange={(e) => {
                                                const next = [...row.amountsUSD];
                                                next[idx] = e.target.value;
                                                updateRow(row.localId, { amountsUSD: next });
                                              }}
                                              placeholder="Ej.: 100"
                                              className="w-full min-h-[40px] px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm font-dm-sans bg-white focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                                            />
                                          </div>
                                        </div>
                                      </div>
                                    )
                                  )}
                                </div>
                              </div>
                            )}

                            <div>
                              <label className="block text-xs font-medium text-gray-700 font-dm-sans mb-1">
                                Etiqueta visible (opcional)
                              </label>
                              <input
                                type="text"
                                maxLength={60}
                                value={row.label}
                                onChange={(e) => updateRow(row.localId, { label: e.target.value })}
                                placeholder={`Ej.: ${row.count || 3} cuotas mensuales`}
                                className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-lg text-sm font-dm-sans focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                              />
                            </div>

                            {(totalCOP > 0 || totalUSD > 0) && (
                              <div className="bg-gray-50 rounded-lg p-2.5 text-xs font-dm-sans space-y-1">
                                {totalCOP > 0 && (
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span className="text-gray-700">
                                      Total COP: <strong>{formatCOP(totalCOP)}</strong>
                                    </span>
                                    {deltaCOP && (
                                      <span
                                        className={
                                          deltaCOP.tone === "warning"
                                            ? "text-amber-700 font-medium"
                                            : "text-gray-500"
                                        }
                                      >
                                        {deltaCOP.text}
                                      </span>
                                    )}
                                  </div>
                                )}
                                {totalUSD > 0 && (
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span className="text-gray-700">
                                      Total USD: <strong>{formatUSD(totalUSD)}</strong>
                                    </span>
                                    {deltaUSD && (
                                      <span
                                        className={
                                          deltaUSD.tone === "warning"
                                            ? "text-amber-700 font-medium"
                                            : "text-gray-500"
                                        }
                                      >
                                        {deltaUSD.text}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Pie fijo */}
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-4 sm:px-6 py-4 border-t border-gray-200 bg-gray-50">
                <button
                  type="button"
                  onClick={closeEditor}
                  disabled={saving}
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 text-sm font-medium font-dm-sans hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg bg-[#8A4BAF] hover:bg-[#654177] text-white text-sm font-medium font-dm-sans disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Guardar configuración
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
