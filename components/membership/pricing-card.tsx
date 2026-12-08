"use client";

import { Check, ChevronDown, Crown, ArrowUp, Sparkles } from "lucide-react";
import Link from "next/link";

import { membershipPresentationHref } from "@/lib/catalog-presentation";
import {
  calculateAnnualSavings,
  formatMembershipAmount,
  formatSavingsLabel,
  getTierPrice,
  hasValidTierPrice,
} from "@/lib/membership-pricing";

import type { MembershipTier } from "@/types/membership";

interface PricingCardProps {
  tier: MembershipTier;
  currency: "COP" | "USD" | "EUR";
  billingInterval: "monthly" | "yearly";
  onSelect: (tierId: string) => void;
  isPopular?: boolean;
  isCurrentPlan?: boolean; // Indica si este es el plan actual del usuario
  currentTierOrder?: number; // Orden del plan actual del usuario (para determinar upgrade/downgrade)
}

export function PricingCard({
  tier,
  currency,
  billingInterval,
  onSelect,
  isPopular,
  isCurrentPlan,
  currentTierOrder,
}: PricingCardProps) {
  const presentationHref = tier.hasPresentation
    ? membershipPresentationHref(tier.slug?.current)
    : undefined;

  // Determinar si es upgrade o downgrade (solo si el usuario tiene membresía)
  const userHasMembership = currentTierOrder !== undefined;
  const isUpgrade = userHasMembership && !isCurrentPlan && (tier.tierLevel || 0) > currentTierOrder;
  const isDowngrade =
    userHasMembership && !isCurrentPlan && (tier.tierLevel || 0) < currentTierOrder;

  const price = getTierPrice(tier, currency, billingInterval);
  const canSelect = hasValidTierPrice(price);
  const annualSavings =
    billingInterval === "yearly" ? calculateAnnualSavings(tier, currency) : null;

  const isPopularTier = isPopular || tier.popularityBadge === "popular";
  const borderColor = tier.color || "#654177";
  const ctaLabel = tier.ctaButtonText || "Comenzar Ahora";
  const ctaMentionsTier = ctaLabel.toLowerCase().includes(tier.name.toLowerCase());
  const cardId = `plan-${tier.slug?.current || tier._id}`;

  return (
    <div
      id={cardId}
      className={`scroll-mt-24 relative rounded-xl p-6 sm:p-8 transition-all flex flex-col ${
        isPopularTier
          ? "bg-gradient-to-b from-[#f8f0f5] to-white shadow-2xl border-[3px] ring-1 ring-[#5C4D9B]/20"
          : "bg-white shadow-lg border-2"
      }`}
      style={{ borderColor }}
    >
      {/* Current Plan badge */}
      {isCurrentPlan && (
        <div className="absolute -top-4 left-1/2 transform -translate-x-1/2 px-4 py-1 rounded-full text-white text-sm font-dm-sans font-semibold shadow-md bg-[#654177] flex items-center gap-1.5">
          <Crown className="w-4 h-4" />
          Tu Plan Actual
        </div>
      )}

      {/* Popular badge (solo si no es el plan actual) */}
      {isPopularTier && !isCurrentPlan && (
        <div className="absolute -top-4 left-1/2 transform -translate-x-1/2 px-4 py-1 rounded-full text-white text-sm font-dm-sans font-semibold shadow-md bg-[#8A4BAF]">
          Más Popular
        </div>
      )}

      {/* Icon */}
      {tier.icon?.asset?.url && (
        <div className="w-16 h-16 mb-4">
          <img
            src={tier.icon.asset.url}
            alt={tier.icon.alt || tier.name}
            className="w-full h-full object-contain"
          />
        </div>
      )}

      {/* Name & Tagline */}
      <h3 className="font-gazeta text-2xl mb-2" style={{ color: tier.color || "#654177" }}>
        {tier.name}
      </h3>
      {tier.tagline && <p className="text-[#654177]/70 font-dm-sans mb-6">{tier.tagline}</p>}

      {/* Price */}
      <div className="mb-6">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-3xl sm:text-4xl font-bold text-[#654177] font-dm-sans">
            {canSelect ? formatMembershipAmount(price, currency) : "No disponible"}
          </span>
          {canSelect && (
            <span className="text-[#654177] font-dm-sans">
              {currency === "COP" ? "" : `${currency} `}/{" "}
              {billingInterval === "yearly" ? "año" : "mes"}
            </span>
          )}
        </div>

        {canSelect && annualSavings && (
          <p className="text-sm text-green-700 font-dm-sans font-medium mt-1">
            {formatSavingsLabel(annualSavings, currency)}
          </p>
        )}
      </div>

      {/* CTA Button */}
      {isCurrentPlan ? (
        <div className="w-full py-3 px-6 rounded-lg font-dm-sans font-semibold text-center bg-[#f8f0f5] text-[#8A4BAF] mb-6 border-2 border-[#8A4BAF]">
          <div className="flex items-center justify-center gap-2">
            <Crown className="w-4 h-4" />
            Tu Plan Activo
          </div>
        </div>
      ) : !canSelect ? (
        <p className="mb-6 rounded-lg bg-[#f8f0f5] p-3 text-sm text-[#654177]">
          Este plan no está disponible en la moneda o el período seleccionado.
        </p>
      ) : isUpgrade ? (
        <div className="mb-6">
          <button
            type="button"
            onClick={() => onSelect(tier._id)}
            className="w-full min-h-11 py-3 px-6 rounded-lg font-dm-sans font-semibold text-white transition-all bg-gradient-to-r from-[#8A4BAF] to-[#5C4D9B] hover:from-[#7a3d9f] hover:to-[#4c3d8b] flex items-center justify-center gap-2"
          >
            <ArrowUp className="w-4 h-4" />
            Mejorar a {tier.name}
          </button>
          <p className="text-xs text-center text-green-600 font-dm-sans mt-2 flex items-center justify-center gap-1">
            <Sparkles className="w-3 h-3" />
            Desbloquea más beneficios
          </p>
        </div>
      ) : isDowngrade ? (
        <div className="mb-6">
          <button
            type="button"
            onClick={() => onSelect(tier._id)}
            className="w-full min-h-11 py-3 px-6 rounded-lg font-dm-sans font-semibold text-[#654177] transition-all bg-gray-100 hover:bg-gray-200 border border-gray-300"
          >
            Cambiar a {tier.name}
          </button>
          <p className="text-xs text-center text-gray-500 font-dm-sans mt-2">
            Puedes cambiar de plan en cualquier momento
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onSelect(tier._id)}
          className="w-full min-h-11 py-3 px-6 rounded-lg font-dm-sans font-semibold text-white transition-all bg-[#4944a4] hover:bg-[#3d3a8a] mb-6"
        >
          {ctaLabel}
          {!ctaMentionsTier && <span className="sr-only"> — Plan {tier.name}</span>}
        </button>
      )}

      {presentationHref && (
        <Link
          href={presentationHref}
          className="mb-4 inline-flex min-h-11 items-center self-start text-[#4944a4] underline"
        >
          Ver detalles de {tier.name}
        </Link>
      )}

      {/* Features */}
      <div className="space-y-1.5 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-1">
          <p className="text-sm font-dm-sans font-semibold text-[#654177]">Incluye:</p>
          {tier.features?.some((f) => f.included && f.description) && (
            <p className="text-xs font-dm-sans text-[#654177]/65">
              Pulsa un beneficio para ver el detalle
            </p>
          )}
        </div>
        {tier.features
          ?.filter((f) => f.included)
          .map((feature, index) =>
            feature.description ? (
              <details key={index} className="group rounded-lg">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-2 -mx-2 py-2 text-sm text-[#654177] font-dm-sans transition-colors hover:bg-[#f8f0f5]/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4944a4] [&::-webkit-details-marker]:hidden">
                  <span className="flex items-start gap-2.5 min-w-0">
                    <Check
                      className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="font-medium leading-snug">{feature.feature}</span>
                  </span>
                  <ChevronDown
                    className="w-4 h-4 text-[#8A4BAF] flex-shrink-0 transition-transform duration-200 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="pl-7 pr-2 pb-2.5 pt-0.5 text-xs leading-relaxed text-[#654177]/80 font-dm-sans">
                  {feature.description}
                </p>
              </details>
            ) : (
              <div key={index} className="flex items-start gap-2.5 py-1.5">
                <Check className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-sm text-[#654177] font-dm-sans leading-snug">
                  {feature.feature}
                </p>
              </div>
            )
          )}
      </div>

      {/* Trial Period */}
      {tier.trialPeriod?.enabled && tier.trialPeriod.durationDays && (
        <div className="mt-6 pt-4 border-t border-gray-200">
          <p className="text-sm text-center text-[#8A4BAF] font-dm-sans font-medium">
            Prueba gratis por {tier.trialPeriod.durationDays} días
          </p>
        </div>
      )}
    </div>
  );
}
