"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { PricingCard } from "./pricing-card";

import type { MembershipTier } from "@/types/membership";

interface PricingSectionProps {
  tiers: MembershipTier[];
  isAuthenticated: boolean;
  currentTierLevel?: number;
  currentTierId?: string; // ID del tier actual si el usuario ya tiene membresía
}

export function PricingSection({ tiers, isAuthenticated, currentTierId, currentTierLevel }: PricingSectionProps) {
  const router = useRouter();
  const [currency, setCurrency] = useState<"USD" | "EUR">("USD");
  const [billingInterval, setBillingInterval] = useState<"monthly" | "yearly">("monthly");
  const hasEURPricing = tiers.some(
    (tier) => tier.pricing.monthlyPriceEUR || tier.pricing.yearlyPriceEUR
  );

  const handleSelectTier = (tierId: string) => {
    const selection = new URLSearchParams({ tier: tierId, interval: billingInterval, currency });
    const checkoutUrl = `/membresia/checkout?${selection}`;

    if (!isAuthenticated) {
      // Guardar selección y redirigir a login
      sessionStorage.setItem("selectedTier", tierId);
      sessionStorage.setItem("selectedInterval", billingInterval);
      sessionStorage.setItem("selectedCurrency", currency);
      router.push(`/auth/signin?callbackUrl=${encodeURIComponent(checkoutUrl)}`);
      return;
    }

    // Redirigir a checkout
    router.push(checkoutUrl);
  };

  // Ordenar tiers por precio (para mostrar de menor a mayor)
  const sortedTiers = [...tiers].sort((a, b) => {
    const getPrice = (tier: MembershipTier) => {
      if (billingInterval === "monthly") {
        if (currency === "EUR") {
          return tier.pricing.monthlyPriceEUR || 0;
        }
        return tier.pricing.monthlyPriceUSD || 0;
      }

      if (currency === "EUR") {
        return tier.pricing.yearlyPriceEUR || 0;
      }
      return tier.pricing.yearlyPriceUSD || 0;
    };

    const priceA = getPrice(a);
    const priceB = getPrice(b);

    return priceA - priceB;
  });

  return (
    <div>
      {/* Controles de selección */}
      <div className="flex flex-col items-center justify-center gap-3 sm:gap-4 mb-8 sm:mb-12">
        {/* Toggle de intervalo de facturación */}
        <div className="inline-flex items-center bg-white rounded-lg p-1 sm:p-1.5 border border-gray-200">
          <button
            type="button"
            aria-pressed={billingInterval === "monthly"}
            onClick={() => setBillingInterval("monthly")}
            className={`min-h-11 px-4 sm:px-6 py-2 sm:py-2.5 rounded-md font-dm-sans font-medium text-xs sm:text-sm transition-all ${
              billingInterval === "monthly"
                ? "bg-[#4944a4] text-white shadow-sm"
                : "text-[#654177] hover:text-[#8A4BAF]"
            }`}
          >
            Mensual
          </button>
          <button
            type="button"
            aria-pressed={billingInterval === "yearly"}
            onClick={() => setBillingInterval("yearly")}
            className={`min-h-11 px-4 sm:px-6 py-2 sm:py-2.5 rounded-md font-dm-sans font-medium text-xs sm:text-sm transition-all relative ${
              billingInterval === "yearly"
                ? "bg-[#4944a4] text-white shadow-sm"
                : "text-[#654177] hover:text-[#8A4BAF]"
            }`}
          >
            Anual
            <span className="absolute -top-2 -right-2 bg-green-500 text-white text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 rounded-full">
              Ahorra
            </span>
          </button>
        </div>

        {/* Toggle de moneda */}
        <div className="inline-flex items-center bg-white rounded-lg p-1 sm:p-1.5 border border-gray-200">
          <button
            type="button"
            aria-pressed={currency === "USD"}
            onClick={() => setCurrency("USD")}
            className={`min-h-11 px-4 sm:px-6 py-2 sm:py-2.5 rounded-md font-dm-sans font-medium text-xs sm:text-sm transition-all ${
              currency === "USD"
                ? "bg-[#4944a4] text-white shadow-sm"
                : "text-[#654177] hover:text-[#8A4BAF]"
            }`}
          >
            🌍 USD
          </button>
          {hasEURPricing && (
            <button
              type="button"
              aria-pressed={currency === "EUR"}
              onClick={() => setCurrency("EUR")}
              className={`min-h-11 px-4 sm:px-6 py-2 sm:py-2.5 rounded-md font-dm-sans font-medium text-xs sm:text-sm transition-all ${
                currency === "EUR"
                  ? "bg-[#4944a4] text-white shadow-sm"
                  : "text-[#654177] hover:text-[#8A4BAF]"
              }`}
            >
              🇪🇺 EUR
            </button>
          )}
        </div>
      </div>

      {/* Grid de pricing cards */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 items-stretch gap-4 sm:gap-6 lg:gap-8 max-w-4xl mx-auto px-2 sm:px-0"
        id="pricing"
      >
        {sortedTiers.map((tier) => {
          // Obtener el tierLevel del plan actual del usuario
          const currentTier = currentTierId ? tiers.find((t) => t._id === currentTierId) : null;
          const currentTierOrder = currentTierLevel ?? currentTier?.tierLevel;

          return (
            <PricingCard
              key={tier._id}
              tier={tier}
              currency={currency}
              billingInterval={billingInterval}
              onSelect={handleSelectTier}
              isPopular={tier.popularityBadge === "popular"}
              isCurrentPlan={currentTierId === tier._id}
              currentTierOrder={currentTierOrder}
            />
          );
        })}
      </div>

      {/* Información adicional */}
      <div className="text-center mt-12 text-sm text-[#654177]/70 font-dm-sans">
        <p>
          Todos los planes se renuevan automáticamente.{" "}
          <span className="font-medium text-[#654177]">Puedes cancelar cuando quieras</span> desde
          tu panel de control.
        </p>
        <p className="mt-2">
          Renovación mediante PayPal en la moneda indicada, también desde Colombia. Tu banco o
          PayPal puede aplicar su propia conversión si utiliza otra moneda.
        </p>
      </div>
    </div>
  );
}
