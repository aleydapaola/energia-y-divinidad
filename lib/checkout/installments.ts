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
    if (totalAmount < baseAmount) {
      // Regla comercial: pagar en cuotas nunca puede quedar por debajo del precio al contado.
      continue;
    }
    const surchargeAmount = roundInstallmentMoney(totalAmount - baseAmount, currency);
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

export const INSTALLMENT_ITEM_TYPES = ["course", "session", "pack", "event", "product"] as const;
export type InstallmentItemType = (typeof INSTALLMENT_ITEM_TYPES)[number];

export interface NormalizedInstallmentOptionInput {
  count: number;
  amountCOP: number;
  amountUSD: number;
  surchargePercent?: number;
  label?: string;
}

export interface NormalizedInstallmentConfigInput {
  itemType: InstallmentItemType;
  itemKey: string;
  enabled: boolean;
  intervalDays: number;
  graceDays: number;
  options: NormalizedInstallmentOptionInput[];
}

export function suggestInstallmentAmount(
  basePrice: number,
  count: number,
  currency: "COP" | "USD",
  surchargePercent = 0
): number {
  if (!Number.isFinite(basePrice) || basePrice <= 0 || !Number.isInteger(count) || count < 2) {
    return 0;
  }
  if (!Number.isFinite(surchargePercent) || surchargePercent < 0) {
    return 0;
  }

  const scale = currency === "COP" ? 1 : 100;
  const baseUnits = Math.round(basePrice * scale);
  const targetUnitsPerInstallment = (baseUnits * (100 + surchargePercent)) / (100 * count);
  const minimumUnitsPerInstallment = Math.ceil(baseUnits / count);
  return Math.max(Math.ceil(targetUnitsPerInstallment), minimumUnitsPerInstallment) / scale;
}

export function validateInstallmentConfigInput(raw: {
  itemType?: unknown;
  itemKey?: unknown;
  enabled?: unknown;
  intervalDays?: unknown;
  graceDays?: unknown;
  options?: unknown;
  basePriceCOP?: number | null;
  basePriceUSD?: number | null;
}): NormalizedInstallmentConfigInput {
  const itemType = typeof raw.itemType === "string" ? raw.itemType.trim() : "";
  if (!INSTALLMENT_ITEM_TYPES.includes(itemType as InstallmentItemType)) {
    throw new Error("Tipo de producto/servicio inválido.");
  }

  const itemKey = typeof raw.itemKey === "string" ? raw.itemKey.trim() : "";
  if (!itemKey || itemKey.length > 160) {
    throw new Error("Identificador del producto/servicio inválido.");
  }
  if (itemType === "session" && itemKey !== "single") {
    throw new Error("La clave para sesión individual debe ser 'single'.");
  }
  if (itemType === "pack" && itemKey !== "pack") {
    throw new Error("La clave para pack de sesiones debe ser 'pack'.");
  }

  const enabled = Boolean(raw.enabled);
  const rawInterval =
    typeof raw.intervalDays === "number" ? raw.intervalDays : Number(raw.intervalDays);
  const rawGrace = typeof raw.graceDays === "number" ? raw.graceDays : Number(raw.graceDays);
  const intervalDays = normalizeIntervalDays(
    Number.isFinite(rawInterval) ? rawInterval : DEFAULT_INTERVAL_DAYS
  );
  const graceDays = normalizeGraceDays(Number.isFinite(rawGrace) ? rawGrace : DEFAULT_GRACE_DAYS);

  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  const hasCatalogPrices = raw.basePriceCOP !== undefined || raw.basePriceUSD !== undefined;
  const baseCOP = roundInstallmentMoney(raw.basePriceCOP ?? 0, "COP");
  const baseUSD = roundInstallmentMoney(raw.basePriceUSD ?? 0, "USD");
  const seenCounts = new Set<number>();
  const normalizedOptions: NormalizedInstallmentOptionInput[] = [];

  for (const item of rawOptions) {
    if (!item || typeof item !== "object") {
      throw new Error("Formato de opción de cuotas inválido.");
    }
    const rec = item as Record<string, unknown>;
    const count = typeof rec.count === "number" ? rec.count : Number(rec.count);
    if (!Number.isInteger(count) || count < MIN_INSTALLMENTS || count > MAX_INSTALLMENTS) {
      throw new Error(
        `El número de cuotas debe ser un entero entre ${MIN_INSTALLMENTS} y ${MAX_INSTALLMENTS}.`
      );
    }
    if (seenCounts.has(count)) {
      throw new Error(`No puede haber opciones duplicadas con ${count} cuotas.`);
    }
    seenCounts.add(count);

    const surchargePercent = rec.surchargePercent;
    if (
      surchargePercent !== undefined &&
      (typeof surchargePercent !== "number" ||
        !Number.isFinite(surchargePercent) ||
        surchargePercent < 0)
    ) {
      throw new Error(`El recargo para ${count} cuotas debe ser 0 o mayor.`);
    }

    const parsedCOP =
      surchargePercent === undefined
        ? Number(rec.amountCOP ?? 0)
        : suggestInstallmentAmount(baseCOP, count, "COP", surchargePercent);
    const parsedUSD =
      surchargePercent === undefined
        ? Number(rec.amountUSD ?? 0)
        : suggestInstallmentAmount(baseUSD, count, "USD", surchargePercent);

    if (!Number.isFinite(parsedCOP) || parsedCOP < 0) {
      throw new Error(`Importe COP inválido para la opción de ${count} cuotas.`);
    }
    if (!Number.isFinite(parsedUSD) || parsedUSD < 0) {
      throw new Error(`Importe USD inválido para la opción de ${count} cuotas.`);
    }

    const amountCOP = roundInstallmentMoney(parsedCOP, "COP");
    const amountUSD = roundInstallmentMoney(parsedUSD, "USD");

    if (amountCOP <= 0 && amountUSD <= 0 && (surchargePercent === undefined || hasCatalogPrices)) {
      throw new Error(
        `Define al menos un importe mayor a 0 (COP o USD) para la opción de ${count} cuotas.`
      );
    }

    if (enabled) {
      if (baseCOP > 0 && amountCOP > 0) {
        const totalCOP = roundInstallmentMoney(amountCOP * count, "COP");
        if (totalCOP < baseCOP) {
          throw new Error(
            `El total en ${count} cuotas ($${totalCOP.toLocaleString("es-CO")} COP) no puede ser menor que el precio al contado ($${baseCOP.toLocaleString("es-CO")} COP).`
          );
        }
      }

      if (baseUSD > 0 && amountUSD > 0) {
        const totalUSD = roundInstallmentMoney(amountUSD * count, "USD");
        if (totalUSD < baseUSD) {
          throw new Error(
            `El total en ${count} cuotas ($${totalUSD.toFixed(2)} USD) no puede ser menor que el precio al contado ($${baseUSD.toFixed(2)} USD).`
          );
        }
      }
    }

    const rawLabel = typeof rec.label === "string" ? rec.label.trim() : "";
    if (rawLabel.length > 60) {
      throw new Error("La etiqueta de cuota no puede superar los 60 caracteres.");
    }

    normalizedOptions.push({
      count,
      amountCOP,
      amountUSD,
      ...(surchargePercent !== undefined ? { surchargePercent } : {}),
      ...(rawLabel ? { label: rawLabel } : {}),
    });
  }

  if (enabled && normalizedOptions.length === 0) {
    throw new Error("Añade al menos una opción de cuotas antes de activar el pago en cuotas.");
  }

  normalizedOptions.sort((a, b) => a.count - b.count);

  return {
    itemType: itemType as InstallmentItemType,
    itemKey,
    enabled,
    intervalDays,
    graceDays,
    options: normalizedOptions,
  };
}

export function computeInstallmentPriceWarning(
  config: SanityInstallmentsConfig | null | undefined,
  priceCOP: number,
  priceUSD: number
): string | null {
  if (!config?.enabled || !Array.isArray(config.options) || config.options.length === 0) {
    return null;
  }

  for (const option of config.options) {
    const count = option?.count;
    if (typeof count !== "number" || count < 2) {
      continue;
    }
    const amountCOP = typeof option.amountCOP === "number" ? option.amountCOP : 0;
    const amountUSD = typeof option.amountUSD === "number" ? option.amountUSD : 0;

    if (
      priceCOP > 0 &&
      amountCOP > 0 &&
      roundInstallmentMoney(amountCOP * count, "COP") < roundInstallmentMoney(priceCOP, "COP")
    ) {
      return "Alguna opción queda por debajo del precio contado actual en COP y quedará oculta en checkout hasta actualizar el importe.";
    }
    if (
      priceUSD > 0 &&
      amountUSD > 0 &&
      roundInstallmentMoney(amountUSD * count, "USD") < roundInstallmentMoney(priceUSD, "USD")
    ) {
      return "Alguna opción queda por debajo del precio contado actual en USD y quedará oculta en checkout hasta actualizar el importe.";
    }
  }

  return null;
}

export const INSTALLMENT_BUSINESS_TIME_ZONE = "America/Bogota";

export function formatInstallmentDate(iso: string): string {
  return new Date(iso).toLocaleDateString("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: INSTALLMENT_BUSINESS_TIME_ZONE,
  });
}
