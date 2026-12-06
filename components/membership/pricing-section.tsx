"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  buildMembershipAuthRedirectUrl,
  buildMembershipCheckoutUrl,
  calculateAnnualSavings,
  formatMembershipAmount,
  formatSavingsLabel,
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

  const renewalLabel =
    billingInterval === "yearly" ? "Renovación anual automática" : "Renovación mensual automática";

  return (
    <div>
      {/* Controles de selección */}
      <div className="flex flex-col items-center justify-center gap-3 sm:gap-4 mb-6 sm:mb-8">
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

      {/* Resumen comparativo compacto antes de las descripciones largas (mobile-first) */}
      {sortedTiers.length > 1 && (
        <section
          aria-label="Resumen comparativo de planes"
          className="max-w-4xl mx-auto mb-8 sm:mb-10"
        >
          <h3 className="sr-only">Comparación rápida de niveles</h3>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
            {sortedTiers.map((tier) => {
              const tierPrice = getTierPrice(tier, currency, billingInterval);
              const available = hasValidTierPrice(tierPrice);
              const savings =
                billingInterval === "yearly" ? calculateAnnualSavings(tier, currency) : null;
              const isCurrent = currentTierId === tier._id;
              const cardAnchor = `#plan-${tier.slug?.current || tier._id}`;

              return (
                <div
                  key={`summary-${tier._id}`}
                  className="rounded-xl border border-[#8A4BAF]/25 bg-white p-3 sm:p-5 shadow-sm flex flex-col justify-between min-w-0"
                >
                  <div className="space-y-1.5">
                    <p
                      className="font-gazeta text-lg sm:text-xl leading-tight break-words"
                      style={{ color: tier.color || "#654177" }}
                    >
                      {tier.name}
                    </p>
                    {tier.tagline && (
                      <p className="text-xs sm:text-sm text-[#654177]/80 line-clamp-2">
                        {tier.tagline}
                      </p>
                    )}
                    <p className="pt-1 font-dm-sans text-lg sm:text-2xl font-bold text-[#654177] break-words">
                      {available ? (
                        <>
                          {formatMembershipAmount(tierPrice, currency)}{" "}
                          <span className="text-xs sm:text-sm font-medium">
                            {currency} / {billingInterval === "yearly" ? "año" : "mes"}
                          </span>
                        </>
                      ) : (
                        <span className="text-sm font-medium">No disponible</span>
                      )}
                    </p>
                    {available && savings && (
                      <p className="text-xs font-medium text-green-700">
                        {formatSavingsLabel(savings, currency)}
                      </p>
                    )}
                    {tier.trialPeriod?.enabled && tier.trialPeriod.durationDays && (
                      <p className="text-xs text-[#8A4BAF] font-medium">
                        Prueba gratis de {tier.trialPeriod.durationDays} días
                      </p>
                    )}
                    <p className="text-[11px] sm:text-xs text-[#654177]/70">{renewalLabel}</p>
                  </div>

                  <div className="mt-3 pt-2 border-t border-gray-100 flex flex-col gap-1.5">
                    {!isCurrent && available && (
                      <button
                        type="button"
                        onClick={() => handleSelectTier(tier._id)}
                        className="w-full min-h-11 rounded-lg bg-[#4944a4] px-2.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#3d3a8a] transition-colors"
                      >
                        Elegir {tier.name}
                      </button>
                    )}
                    <a
                      href={cardAnchor}
                      className="inline-flex min-h-11 items-center justify-center text-xs sm:text-sm font-medium text-[#4944a4] underline"
                    >
                      Ver beneficios de {tier.name}
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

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
