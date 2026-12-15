"use client";

import {
  getAvailableInstallmentOptions,
  summarizeInstallmentAmounts,
  type SanityInstallmentsConfig,
} from "@/lib/checkout/installments";

interface InstallmentSelectorProps {
  config?: SanityInstallmentsConfig | null;
  currency: "COP" | "USD";
  basePrice: number;
  discountedBasePrice?: number;
  multiplier?: number;
  selectedCount: number;
  onSelect: (count: number) => void;
}

function formatMoney(value: number, currency: "COP" | "USD") {
  if (currency === "COP") {
    return new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

export function InstallmentSelector({
  config,
  currency,
  basePrice,
  discountedBasePrice,
  multiplier = 1,
  selectedCount,
  onSelect,
}: InstallmentSelectorProps) {
  const options = getAvailableInstallmentOptions(
    config,
    currency,
    basePrice,
    multiplier,
    discountedBasePrice
  );
  if (options.length === 0) {
    return null;
  }

  const hasDiscount =
    typeof discountedBasePrice === "number" &&
    Number.isFinite(discountedBasePrice) &&
    discountedBasePrice > 0 &&
    discountedBasePrice < basePrice;
  const effectiveBasePrice = hasDiscount ? discountedBasePrice : basePrice;
  const maxSurcharge = Math.max(...options.map((opt) => opt.surchargeAmount), 0);

  return (
    <fieldset className="space-y-3 min-w-0">
      <legend className="text-sm font-semibold text-[#654177] font-dm-sans mb-2">
        Modalidad de pago
      </legend>
      {hasDiscount && (
        <p className="text-xs text-green-700 font-dm-sans">
          Descuento aplicado sobre el total: las cuotas ya están adaptadas al nuevo importe.
        </p>
      )}

      {/* Pago único (incentivo principal) */}
      <label
        className={`flex items-start gap-3 p-3.5 sm:p-4 rounded-xl border cursor-pointer transition-colors min-w-0 ${
          selectedCount === 1
            ? "border-[#4944a4] bg-[#eef1fa]/60"
            : "border-gray-200 bg-white hover:border-gray-300"
        }`}
      >
        <input
          type="radio"
          name="installmentCount"
          value={1}
          checked={selectedCount === 1}
          onChange={() => onSelect(1)}
          className="mt-1 shrink-0"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-sm text-gray-900 font-dm-sans">
              Pago único (contado)
            </span>
            <span className="font-semibold text-sm text-[#4944a4] font-dm-sans">
              {hasDiscount && (
                <span className="mr-1.5 font-normal text-xs text-gray-400 line-through">
                  {formatMoney(basePrice, currency)}
                </span>
              )}
              {formatMoney(effectiveBasePrice, currency)} {currency}
            </span>
          </div>
          {maxSurcharge > 0 && (
            <p className="text-xs text-green-700 font-dm-sans">
              Mejor precio: ahorras hasta {formatMoney(maxSurcharge, currency)} {currency} frente al
              pago en cuotas.
            </p>
          )}
        </div>
      </label>

      {/* Opciones de cuotas configurables */}
      {options.map((option) => (
        <label
          key={option.count}
          className={`flex items-start gap-3 p-3.5 sm:p-4 rounded-xl border cursor-pointer transition-colors min-w-0 ${
            selectedCount === option.count
              ? "border-[#4944a4] bg-[#eef1fa]/60"
              : "border-gray-200 bg-white hover:border-gray-300"
          }`}
        >
          <input
            type="radio"
            name="installmentCount"
            value={option.count}
            checked={selectedCount === option.count}
            onChange={() => onSelect(option.count)}
            className="mt-1 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-sm text-gray-900 font-dm-sans">
                {option.label}
              </span>
              <span className="font-semibold text-sm text-[#654177] font-dm-sans">
                {option.hasVariableAmounts
                  ? `1.ª cuota: ${formatMoney(option.installmentAmount, currency)} ${currency}`
                  : `${formatMoney(option.installmentAmount, currency)} ${currency} / cuota`}
              </span>
            </div>
            <p className="text-xs text-gray-600 font-dm-sans break-words">
              Hoy pagas la 1.ª cuota ({formatMoney(option.installmentAmount, currency)} {currency}).{" "}
              {option.hasVariableAmounts && (
                <>
                  Detalle:{" "}
                  {summarizeInstallmentAmounts(option.installmentAmounts, (value) =>
                    formatMoney(value, currency)
                  )}
                  .{" "}
                </>
              )}
              Total financiado: {formatMoney(option.totalAmount, currency)} {currency}
              {option.surchargeAmount > 0
                ? ` (+${formatMoney(option.surchargeAmount, currency)} / +${option.surchargePercent}%)`
                : " · Sin recargo"}{" "}
              · Cada {option.intervalDays} días.
            </p>
          </div>
        </label>
      ))}

      <p className="text-xs text-gray-500 font-dm-sans">
        Si más adelante decides darte de baja del plan de cuotas, conservarás el acceso al servicio
        o formación hasta el final del período que ya hayas pagado.
      </p>
    </fieldset>
  );
}
