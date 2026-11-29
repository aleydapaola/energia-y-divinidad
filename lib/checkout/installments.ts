export interface SanityInstallmentOption {
  count?: number | null;
  amountCOP?: number | null;
  amountUSD?: number | null;
  label?: string | null;
}

export interface SanityInstallmentsConfig {
  enabled?: boolean | null;
  intervalDays?: number | null;
  graceDays?: number | null;
  options?: SanityInstallmentOption[] | null;
}

export interface ResolvedInstallmentOption {
  count: number;
  label: string;
  currency: "COP" | "USD";
  baseAmount: number;
  installmentAmount: number;
  totalAmount: number;
  surchargeAmount: number;
  surchargePercent: number;
  intervalDays: number;
  graceDays: number;
}

export interface InstallmentMetadataPayload {
  totalInstallments: number;
  installmentNumber: number;
  installmentAmount: number;
  totalAmount: number;
  baseAmount: number;
  intervalDays: number;
  graceDays: number;
}

const DEFAULT_INTERVAL_DAYS = 30;
const DEFAULT_GRACE_DAYS = 5;
const MIN_INSTALLMENTS = 2;
const MAX_INSTALLMENTS = 24;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function roundInstallmentMoney(value: number, currency: "COP" | "USD"): number {
  if (currency === "COP") {
    return Math.round(value);
  }
  return Math.round(value * 100) / 100;
}

export function normalizeIntervalDays(intervalDays?: number | null): number {
  if (typeof intervalDays !== "number" || !Number.isFinite(intervalDays)) {
    return DEFAULT_INTERVAL_DAYS;
  }
  return Math.min(90, Math.max(7, Math.round(intervalDays)));
}

export function normalizeGraceDays(graceDays?: number | null): number {
  if (typeof graceDays !== "number" || !Number.isFinite(graceDays)) {
    return DEFAULT_GRACE_DAYS;
  }
  return Math.min(30, Math.max(0, Math.round(graceDays)));
}

export function getAvailableInstallmentOptions(
  config: SanityInstallmentsConfig | null | undefined,
  currency: "COP" | "USD",
  basePrice: number,
  multiplier = 1
): ResolvedInstallmentOption[] {
  if (!config?.enabled || !Array.isArray(config.options) || basePrice <= 0) {
    return [];
  }

  const safeMultiplier = Number.isInteger(multiplier) && multiplier > 0 ? multiplier : 1;
  const intervalDays = normalizeIntervalDays(config.intervalDays);
  const graceDays = normalizeGraceDays(config.graceDays);
  const baseAmount = roundInstallmentMoney(basePrice, currency);

  const byCount = new Map<number, ResolvedInstallmentOption>();

  for (const option of config.options) {
    const count = option?.count;
    if (
      typeof count !== "number" ||
      !Number.isInteger(count) ||
      count < MIN_INSTALLMENTS ||
      count > MAX_INSTALLMENTS
    ) {
      continue;
    }

    const rawPerUnit = currency === "COP" ? option.amountCOP : option.amountUSD;
    if (typeof rawPerUnit !== "number" || !Number.isFinite(rawPerUnit) || rawPerUnit <= 0) {
      continue;
    }

    const installmentAmount = roundInstallmentMoney(rawPerUnit * safeMultiplier, currency);
    if (installmentAmount <= 0) {
      continue;
    }

    const totalAmount = roundInstallmentMoney(installmentAmount * count, currency);
    const surchargeAmount = roundInstallmentMoney(Math.max(0, totalAmount - baseAmount), currency);
    const surchargePercent =
      baseAmount > 0 ? Math.round((surchargeAmount / baseAmount) * 1000) / 10 : 0;

    byCount.set(count, {
      count,
      label: option.label?.trim() || `${count} cuotas`,
      currency,
      baseAmount,
      installmentAmount,
      totalAmount,
      surchargeAmount,
      surchargePercent,
      intervalDays,
      graceDays,
    });
  }

  return Array.from(byCount.values()).sort((a, b) => a.count - b.count);
}

export function resolveSelectedInstallmentOption(
  config: SanityInstallmentsConfig | null | undefined,
  currency: "COP" | "USD",
  basePrice: number,
  installmentCount?: number | null,
  multiplier = 1
): ResolvedInstallmentOption | null {
  if (installmentCount == null || installmentCount === 1) {
    return null;
  }

  if (
    !Number.isInteger(installmentCount) ||
    installmentCount < MIN_INSTALLMENTS ||
    installmentCount > MAX_INSTALLMENTS
  ) {
    throw new Error("Número de cuotas inválido.");
  }

  const options = getAvailableInstallmentOptions(config, currency, basePrice, multiplier);
  const selected = options.find((opt) => opt.count === installmentCount);

  if (!selected) {
    throw new Error(`El pago en ${installmentCount} cuotas no está disponible para esta compra.`);
  }

  return selected;
}

export function addDaysUtc(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

export function buildInstallmentSchedule(params: {
  count: number;
  installmentAmount: number;
  intervalDays: number;
  startedAt: Date;
}) {
  const { count, installmentAmount, intervalDays, startedAt } = params;
  return Array.from({ length: count }, (_, index) => {
    const installmentNumber = index + 1;
    return {
      installmentNumber,
      amount: installmentAmount,
      dueDate: addDaysUtc(startedAt, index * intervalDays),
      status: installmentNumber === 1 ? ("PAID" as const) : ("PENDING" as const),
      paidAt: installmentNumber === 1 ? startedAt : null,
    };
  });
}

/**
 * Calcula hasta qué fecha está cubierto el acceso según las cuotas efectivamente pagadas.
 * - Si el usuario pagó todas las cuotas -> null (acceso completo sin vencimiento).
 * - Si se da de baja o tiene cuotas pendientes -> conserva acceso hasta startedAt + paidCount * intervalDays.
 */
export function computePaidThroughDate(params: {
  startedAt: Date;
  paidCount: number;
  totalCount: number;
  intervalDays: number;
}): Date | null {
  const { startedAt, paidCount, totalCount, intervalDays } = params;
  if (paidCount >= totalCount) {
    return null;
  }
  const safePaid = Math.max(0, paidCount);
  return addDaysUtc(startedAt, safePaid * intervalDays);
}
