"use client";

import { Check, Loader2, Tag } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import type { AppliedDiscount } from "@/lib/stores/cart-store";

export type CheckoutDiscount = AppliedDiscount & {
  finalAmount: number;
  formattedDiscount: string;
};

interface Props {
  productType: "product" | "course" | "session" | "pack";
  amount: number;
  currency: "USD" | "COP";
  coursePrices?: { id: string; price: number }[];
  discount: AppliedDiscount | null;
  onChange: (discount: CheckoutDiscount | null) => void;
  onPendingChange: (pending: boolean) => void;
  disabled?: boolean;
}

// The parent keys the field by selection and currency. Ignore responses for a previous cart.
export function CheckoutDiscountField({
  productType, amount, currency, coursePrices, discount, onChange, onPendingChange, disabled,
}: Props) {
  const fieldId = useId();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    onPendingChange(false);
  }, [onPendingChange]);

  const clear = () => {
    setCode("");
    setError(null);
    onPendingChange(false);
    onChange(null);
  };

  const apply = async () => {
    if (!code.trim() || disabled || request.current) {return;}
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    onPendingChange(true);
    setError(null);
    try {
      const response = await fetch("/api/discount-codes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          code: code.trim().toUpperCase(), productType, amount, currency,
          courseIds: coursePrices?.map(item => item.id), coursePrices,
        }),
      });
      const data = await response.json();
      if (controller.signal.aborted) {return;}
      if (!response.ok || !data.valid) {
        setError(data.error || "Código no válido");
        return;
      }
      onChange({
        code: data.discountCode, discountCodeId: data.discountCodeId,
        discountType: data.discountType, discountValue: data.discountValue,
        discountAmount: data.discountAmount, finalAmount: data.finalAmount,
        formattedDiscount: data.formattedDiscount, currency,
      });
      setCode("");
      onPendingChange(false);
    } catch {
      if (!controller.signal.aborted) {setError("No se pudo validar el código. Inténtalo de nuevo.");}
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setLoading(false);
      }
    }
  };

  if (discount) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
        <span role="status" className="min-w-0 break-words">
          <Check className="mr-1 inline h-4 w-4" aria-hidden />
          Código <strong className="break-all">{discount.code}</strong> aplicado
          {discount.discountType === "percentage" && ` (−${discount.discountValue} %)`}
        </span>
        <button type="button" className="min-h-11 px-2 font-semibold underline" disabled={disabled}
          aria-label="Quitar código de descuento" onClick={clear}>Quitar</button>
      </div>
    );
  }
  return (
    <div className="space-y-2 font-dm-sans">
      <label htmlFor={fieldId} className="block text-sm font-medium text-[#654177]">
        Código de descuento
      </label>
      <div className="flex items-center gap-2">
        <span className="relative min-w-0 flex-1">
          <Tag aria-hidden className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input id={fieldId} type="text" autoCapitalize="characters" autoComplete="off" spellCheck={false}
            maxLength={100} value={code} disabled={loading || disabled} aria-invalid={!!error}
            placeholder="Introduce tu código"
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setError(null);
              onPendingChange(!!e.target.value.trim());
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); void apply(); }
            }}
            className="min-h-12 w-full min-w-0 rounded-xl border border-gray-300 pl-9 pr-2 text-base text-gray-900 focus:ring-2 focus:ring-[#8A4BAF]" />
        </span>
        <button type="button" disabled={disabled || loading || !code.trim()} onClick={apply}
          className="flex min-h-12 w-20 items-center justify-center rounded-[10px] bg-[#4944a4] font-semibold text-sm text-white disabled:opacity-60">
          {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Validando código"/> : "Aplicar"}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {code.trim() && !loading && (
        <div className="flex items-center justify-between gap-2 text-sm text-gray-700">
          <span>Aplica o borra el código para continuar.</span>
          <button type="button" onClick={clear} disabled={disabled}
            className="min-h-11 px-2 font-semibold text-[#4944a4] underline">Borrar</button>
        </div>
      )}
    </div>
  );
}
