import type { MembershipTier } from "@/types/membership";

export type MembershipCurrency = "COP" | "USD" | "EUR";
export type MembershipBillingInterval = "monthly" | "yearly";

export interface AnnualSavings {
  monthlyCents: number;
  twelveMonthsCents: number;
  yearlyCents: number;
  savingsCents: number;
  savingsAmount: number;
  twelveMonthsAmount: number;
  percentApprox: number;
}

export function getTierPrice(
  tier: Pick<MembershipTier, "pricing">,
  currency: MembershipCurrency,
  interval: MembershipBillingInterval
): number | undefined {
  if (interval === "monthly") {
    if (currency === "COP") {
      return tier.pricing.monthlyPrice;
    }
    if (currency === "EUR") {
      return tier.pricing.monthlyPriceEUR;
    }
    return tier.pricing.monthlyPriceUSD;
  }

  if (currency === "COP") {
    return tier.pricing.yearlyPrice;
  }
  if (currency === "EUR") {
    return tier.pricing.yearlyPriceEUR;
  }
  return tier.pricing.yearlyPriceUSD;
}

export function hasValidTierPrice(amount: number | undefined): amount is number {
  return typeof amount === "number" && Number.isFinite(amount) && Math.round(amount * 100) > 0;
}

/**
 * Compares 12 monthly payments against the annual price in exact minor units
 * (cents) for the same currency. Returns null when data is incomplete or no
 * real savings exist so misleading claims stay hidden.
 */
export function calculateAnnualSavings(
  tier: Pick<MembershipTier, "pricing">,
  currency: MembershipCurrency
): AnnualSavings | null {
  const monthly = getTierPrice(tier, currency, "monthly");
  const yearly = getTierPrice(tier, currency, "yearly");

  if (!hasValidTierPrice(monthly) || !hasValidTierPrice(yearly)) {
    return null;
  }

  const monthlyCents = Math.round(monthly * 100);
  const yearlyCents = Math.round(yearly * 100);
  const twelveMonthsCents = monthlyCents * 12;
  const savingsCents = twelveMonthsCents - yearlyCents;

  if (savingsCents <= 0) {
    return null;
  }

  return {
    monthlyCents,
    twelveMonthsCents,
    yearlyCents,
    savingsCents,
    savingsAmount: savingsCents / 100,
    twelveMonthsAmount: twelveMonthsCents / 100,
    percentApprox: Math.round((savingsCents / twelveMonthsCents) * 100),
  };
}

export function formatMembershipAmount(
  amount: number | undefined,
  currency: MembershipCurrency
): string {
  if (amount === undefined || !Number.isFinite(amount)) {
    return "No disponible";
  }

  if (currency === "COP") {
    return new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: "COP",
      currencyDisplay: "code",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  }

  const hasFraction = Math.round(amount * 100) % 100 !== 0;
  return new Intl.NumberFormat(currency === "EUR" ? "es-ES" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatSavingsLabel(savings: AnnualSavings, currency: MembershipCurrency): string {
  const formatted = formatMembershipAmount(savings.savingsAmount, currency);
  const suffix = currency === "COP" ? "" : ` ${currency}`;
  if (savings.percentApprox > 0) {
    return `Ahorras ${formatted}${suffix} al año (aprox. ${savings.percentApprox}%)`;
  }
  return `Ahorras ${formatted}${suffix} al año`;
}

export function buildMembershipCheckoutUrl(
  tierId: string,
  interval: MembershipBillingInterval,
  currency: MembershipCurrency
): string {
  const selection = new URLSearchParams({ tier: tierId, interval, currency });
  return `/membresia/checkout?${selection}`;
}

export function buildMembershipAuthRedirectUrl(
  tierId: string,
  interval: MembershipBillingInterval,
  currency: MembershipCurrency
): string {
  const checkoutUrl = buildMembershipCheckoutUrl(tierId, interval, currency);
  return `/auth/signin?callbackUrl=${encodeURIComponent(checkoutUrl)}`;
}
