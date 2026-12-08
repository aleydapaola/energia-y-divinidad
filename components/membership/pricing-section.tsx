"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  buildMembershipAuthRedirectUrl,
  buildMembershipCheckoutUrl,
  calculateAnnualSavings,
  formatMembershipAmount,
  getTierPrice,
  hasValidTierPrice,
} from "@/lib/membership-pricing";

import { PricingCard } from "./pricing-card";

import type { MembershipTier } from "@/types/membership";

interface PricingSectionProps {
  tiers: MembershipTier[];
  isAuthenticated: boolean;
  currentTierLevel?: number;
  currentTierId?: string; // ID del tier actual si el usuario ya tiene membresía
}

export function PricingSection({
  tiers,
  isAuthenticated,
  currentTierId,
  currentTierLevel,
}: PricingSectionProps) {
  const router = useRouter();
  const [currency, setCurrency] = useState<"USD" | "EUR">("USD");
  const [billingInterval, setBillingInterval] = useState<"monthly" | "yearly">("monthly");
  const [selectedTierId, setSelectedTierId] = useState<string | null>(null);
  const hasEURPricing = tiers.some(
    (tier) => tier.pricing.monthlyPriceEUR || tier.pricing.yearlyPriceEUR
  );

  const handleSelectTier = (tierId: string) => {
    const checkoutUrl = buildMembershipCheckoutUrl(tierId, billingInterval, currency);

    if (!isAuthenticated) {
      // Guardar selección y redirigir a login conservando nivel, periodo y moneda
      sessionStorage.setItem("selectedTier", tierId);
      sessionStorage.setItem("selectedInterval", billingInterval);
      sessionStorage.setItem("selectedCurrency", currency);
      router.push(buildMembershipAuthRedirectUrl(tierId, billingInterval, currency));
      return;
    }

    // Redirigir a checkout
    router.push(checkoutUrl);
  };

  // Ordenar tiers por precio (para mostrar de menor a mayor)
  const sortedTiers = [...tiers].sort((a, b) => {
    const priceA = getTierPrice(a, currency, billingInterval) ?? 0;
    const priceB = getTierPrice(b, currency, billingInterval) ?? 0;
    return priceA - priceB;
  });

  const anyTierSavesYearly = sortedTiers.some(
    (tier) => calculateAnnualSavings(tier, currency) !== null
  );

  const activeTierId =
    selectedTierId && sortedTiers.some((tier) => tier._id === selectedTierId)
      ? selectedTierId
      : (sortedTiers[0]?._id ?? null);

  const otherTiers = sortedTiers.filter((tier) => tier._id !== activeTierId);
  const gridColsClass =
    sortedTiers.length >= 3 ? "md:grid-cols-3 max-w-6xl" : "md:grid-cols-2 max-w-4xl";

  return (
    <div>
      {/* Controles de selección (en una sola fila compacta para ahorrar espacio en móvil) */}
      <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-4 mb-5 sm:mb-8">
        {/* Toggle de intervalo de facturación */}
        <div
          role="group"
          aria-label="Periodo de facturación"
          className="inline-flex items-center bg-white rounded-lg p-1 sm:p-1.5 border border-gray-200"
        >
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
            {anyTierSavesYearly && (
              <span className="absolute -top-2 -right-2 bg-green-600 text-white text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 rounded-full">
                Ahorra
              </span>
            )}
          </button>
        </div>

        {/* Toggle de moneda */}
        <div
          role="group"
          aria-label="Moneda de membresía"
          className="inline-flex items-center bg-white rounded-lg p-1 sm:p-1.5 border border-gray-200"
        >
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

      {/* Selector comparativo compacto solo en móvil (en escritorio los planes ya van lado a lado) */}
      {sortedTiers.length > 1 && (
        <div
          role="group"
          aria-label="Resumen comparativo de planes"
          className="md:hidden max-w-4xl mx-auto mb-6 rounded-2xl bg-white/70 p-1.5 border border-[#8A4BAF]/15"
        >
          <div className="grid grid-cols-2 gap-1.5">
            {sortedTiers.map((tier) => {
              const tierPrice = getTierPrice(tier, currency, billingInterval);
              const available = hasValidTierPrice(tierPrice);
              const savings =
                billingInterval === "yearly" ? calculateAnnualSavings(tier, currency) : null;
              const isSelected = activeTierId === tier._id;
              const isCurrent = currentTierId === tier._id;

              return (
                <button
                  key={`switcher-${tier._id}`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedTierId(tier._id)}
                  className={`min-h-11 rounded-xl px-3 py-2.5 text-left transition-all flex flex-col justify-between min-w-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4944a4] ${
                    isSelected
                      ? "bg-white border-2 border-[#8A4BAF] shadow-sm"
                      : "bg-transparent border border-transparent hover:bg-white/60"
                  }`}
                >
                  <span className="flex items-center justify-between gap-1 w-full">
                    <span
                      className="font-gazeta text-base leading-tight break-words"
                      style={{ color: tier.color || "#654177" }}
                    >
                      {tier.name}
                    </span>
                    {isCurrent ? (
                      <span className="shrink-0 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-green-800">
                        Actual
                      </span>
                    ) : (
                      tier.popularityBadge === "popular" && (
                        <span className="shrink-0 rounded-full bg-[#8A4BAF]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#654177]">
                          Popular
                        </span>
                      )
                    )}
                  </span>
                  <span className="mt-1 font-dm-sans text-sm font-bold text-[#654177] break-words">
                    {available ? (
                      <>
                        {formatMembershipAmount(tierPrice, currency)}
                        <span className="text-xs font-normal text-[#654177]/80">
                          {" "}
                          {currency}/{billingInterval === "yearly" ? "año" : "mes"}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs font-medium">No disponible</span>
                    )}
                  </span>
                  {available && savings && (
                    <span className="mt-0.5 text-[11px] font-medium text-green-700">
                      Ahorras {formatMembershipAmount(savings.savingsAmount, currency)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Grid de pricing cards (en móvil muestra solo el plan activo; en escritorio todos lado a lado) */}
      <div
        className={`grid grid-cols-1 ${gridColsClass} items-stretch gap-4 sm:gap-6 lg:gap-8 mx-auto px-2 sm:px-0`}
        id="pricing"
      >
        {sortedTiers.map((tier) => {
          // Obtener el tierLevel del plan actual del usuario
          const currentTier = currentTierId ? tiers.find((t) => t._id === currentTierId) : null;
          const currentTierOrder = currentTierLevel ?? currentTier?.tierLevel;
          const isSelected = sortedTiers.length <= 1 || activeTierId === tier._id;

          return (
            <div key={tier._id} className={isSelected ? "flex w-full" : "hidden md:flex w-full"}>
              <PricingCard
                tier={tier}
                currency={currency}
                billingInterval={billingInterval}
                onSelect={handleSelectTier}
                isPopular={tier.popularityBadge === "popular"}
                isCurrentPlan={currentTierId === tier._id}
                currentTierOrder={currentTierOrder}
              />
            </div>
          );
        })}
      </div>

      {/* Cambio rápido al pie de la tarjeta en móvil sin tener que subir */}
      {otherTiers.length > 0 && (
        <div className="md:hidden mt-4 flex flex-wrap items-center justify-center gap-2">
          {otherTiers.map((tier) => (
            <button
              key={`footer-switch-${tier._id}`}
              type="button"
              onClick={() => {
                setSelectedTierId(tier._id);
                document.getElementById("planes")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="min-h-11 rounded-full border border-[#8A4BAF]/30 bg-white px-4 py-2 text-sm font-semibold text-[#4944a4] hover:bg-[#f8f0f5] transition-colors"
            >
              Ver plan {tier.name} →
            </button>
          ))}
        </div>
      )}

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
