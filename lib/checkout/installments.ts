export interface SanityInstallmentOption {
  count?: number | null;
  amountCOP?: number | null;
  amountUSD?: number | null;
  amountsCOP?: number[] | null;
  amountsUSD?: number[] | null;
  surchargePercent?: number | null;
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
  installmentAmounts: number[];
  hasVariableAmounts: boolean;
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
  installmentAmounts?: number[];
  totalAmount: number;
  baseAmount: number;
  intervalDays: number;
  graceDays: number;
}

export const MIN_INSTALLMENTS = 2;
export const MAX_INSTALLMENTS = 60;
const DEFAULT_INTERVAL_DAYS = 30;
const DEFAULT_GRACE_DAYS = 5;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function roundInstallmentMoney(value: number, currency: "COP" | "USD"): number {
  if (currency === "COP") {
    return Math.round(value);
  }
  return Math.round(value * 100) / 100;
}

export function sumInstallmentAmounts(amounts: number[], currency: "COP" | "USD"): number {
  return roundInstallmentMoney(
    amounts.reduce((sum, item) => sum + item, 0),
    currency
  );
}

export function hasDifferentInstallmentAmounts(amounts: number[]): boolean {
  if (amounts.length <= 1) {
    return false;
  }
  const first = amounts[0];
  return amounts.some((value) => value !== first);
}

export function summarizeInstallmentAmounts(
  amounts: number[],
  formatAmount: (value: number) => string
): string {
  if (amounts.length === 0) {
    return "";
  }
  const groups: { amount: number; count: number }[] = [];
  for (const amount of amounts) {
    const last = groups[groups.length - 1];
    if (last && last.amount === amount) {
      last.count++;
    } else {
      groups.push({ amount, count: 1 });
    }
  }
  return groups.map((group) => `${group.count} × ${formatAmount(group.amount)}`).join(" + ");
}

export function resolveOptionAmounts(
  option: SanityInstallmentOption | null | undefined,
  currency: "COP" | "USD",
  count: number,
  multiplier = 1
): number[] | null {
  if (!option || !Number.isInteger(count) || count < MIN_INSTALLMENTS || count > MAX_INSTALLMENTS) {
    return null;
  }
  const safeMultiplier = Number.isInteger(multiplier) && multiplier > 0 ? multiplier : 1;
  const rawList = currency === "COP" ? option.amountsCOP : option.amountsUSD;
  if (Array.isArray(rawList)) {
    if (rawList.length !== count) {
      return null;
    }
    const resolved: number[] = [];
    for (const entry of rawList) {
      if (typeof entry !== "number" || !Number.isFinite(entry) || entry <= 0) {
        return null;
      }
      const rounded = roundInstallmentMoney(entry * safeMultiplier, currency);
      if (rounded <= 0) {
        return null;
      }
      resolved.push(rounded);
    }
    return resolved;
  }

  const rawPerUnit = currency === "COP" ? option.amountCOP : option.amountUSD;
  if (typeof rawPerUnit !== "number" || !Number.isFinite(rawPerUnit) || rawPerUnit <= 0) {
    return null;
  }
  const rounded = roundInstallmentMoney(rawPerUnit * safeMultiplier, currency);
  if (rounded <= 0) {
    return null;
  }
  return Array.from({ length: count }, () => rounded);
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

function adaptInstallmentAmountsToDiscount(params: {
  option: SanityInstallmentOption;
  rawInstallmentAmounts: number[];
  originalBaseAmount: number;
  discountedBaseAmount: number;
  currency: "COP" | "USD";
  configuredCustom: boolean;
}): number[] | null {
  const {
    option,
    rawInstallmentAmounts,
    originalBaseAmount,
    discountedBaseAmount,
    currency,
    configuredCustom,
  } = params;
  const scale = currency === "COP" ? 1 : 100;
  const origBaseUnits = Math.round(originalBaseAmount * scale);
  const discBaseUnits = Math.round(discountedBaseAmount * scale);
  const origAmountsUnits = rawInstallmentAmounts.map((v) => Math.round(v * scale));
  const origTotalUnits = origAmountsUnits.reduce((sum, v) => sum + v, 0);
  const count = origAmountsUnits.length;

  if (discBaseUnits <= 0 || origBaseUnits <= 0 || origTotalUnits <= 0 || count < MIN_INSTALLMENTS) {
    return null;
  }

  let targetTotalUnits: number;
  if (configuredCustom) {
    targetTotalUnits = discBaseUnits;
  } else if (
    typeof option.surchargePercent === "number" &&
    Number.isFinite(option.surchargePercent) &&
    option.surchargePercent >= 0
  ) {
    targetTotalUnits =
      option.surchargePercent === 0
        ? discBaseUnits
        : Math.max(
            discBaseUnits,
            Math.round((discBaseUnits * (100 + option.surchargePercent)) / 100)
          );
  } else {
    const isZeroSurchargeCeiling =
      !hasDifferentInstallmentAmounts(origAmountsUnits) &&
      origAmountsUnits[0] === Math.ceil(origBaseUnits / count);
    if (isZeroSurchargeCeiling || origTotalUnits <= origBaseUnits) {
      targetTotalUnits = discBaseUnits;
    } else {
      targetTotalUnits = Math.max(
        discBaseUnits,
        Math.round((origTotalUnits * discBaseUnits) / origBaseUnits)
      );
    }
  }

  if (targetTotalUnits < count) {
    return null;
  }

  let adaptedUnits: number[];
  if (!hasDifferentInstallmentAmounts(origAmountsUnits)) {
    const baseInstallment = Math.floor(targetTotalUnits / count);
    const remainder = targetTotalUnits % count;
    adaptedUnits = Array.from(
      { length: count },
      (_, index) => baseInstallment + (index < remainder ? 1 : 0)
    );
  } else {
    const exact = origAmountsUnits.map((weight) => (targetTotalUnits * weight) / origTotalUnits);
    const floors = exact.map((value) => Math.floor(value));
    const remainder = targetTotalUnits - floors.reduce((sum, value) => sum + value, 0);
    const order = exact
      .map((value, index) => ({ index, frac: value - floors[index] }))
      .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.index - b.index));
    adaptedUnits = [...floors];
    for (let k = 0; k < remainder; k++) {
      adaptedUnits[order[k].index] += 1;
    }
    if (adaptedUnits.some((units) => units <= 0)) {
      return null;
    }
  }

  return adaptedUnits.map((units) => units / scale);
}

export function getAvailableInstallmentOptions(
  config: SanityInstallmentsConfig | null | undefined,
  currency: "COP" | "USD",
  basePrice: number,
  multiplier = 1,
  discountedBasePrice?: number
): ResolvedInstallmentOption[] {
  if (!config?.enabled || !Array.isArray(config.options) || basePrice <= 0) {
    return [];
  }

  const safeMultiplier = Number.isInteger(multiplier) && multiplier > 0 ? multiplier : 1;
  const intervalDays = normalizeIntervalDays(config.intervalDays);
  const graceDays = normalizeGraceDays(config.graceDays);
  const originalBaseAmount = roundInstallmentMoney(basePrice, currency);
  const roundedDiscounted =
    typeof discountedBasePrice === "number" && Number.isFinite(discountedBasePrice)
      ? roundInstallmentMoney(discountedBasePrice, currency)
      : undefined;
  const hasDiscount = roundedDiscounted !== undefined && roundedDiscounted < originalBaseAmount;
  if (hasDiscount && roundedDiscounted <= 0) {
    return [];
  }
  const effectiveBaseAmount = hasDiscount ? roundedDiscounted : originalBaseAmount;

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

    const rawInstallmentAmounts = resolveOptionAmounts(option, currency, count, safeMultiplier);
    if (!rawInstallmentAmounts || rawInstallmentAmounts.length !== count) {
      continue;
    }

    const rawTotalAmount = sumInstallmentAmounts(rawInstallmentAmounts, currency);
    const configuredAmounts = currency === "COP" ? option.amountsCOP : option.amountsUSD;
    const configuredCustom = Array.isArray(configuredAmounts);
    if (configuredCustom ? rawTotalAmount !== originalBaseAmount : rawTotalAmount < originalBaseAmount) {
      continue;
    }

    const installmentAmounts = hasDiscount
      ? adaptInstallmentAmountsToDiscount({
          option,
          rawInstallmentAmounts,
          originalBaseAmount,
          discountedBaseAmount: effectiveBaseAmount,
          currency,
          configuredCustom,
        })
      : rawInstallmentAmounts;
    if (!installmentAmounts || installmentAmounts.length !== count) {
      continue;
    }

    const installmentAmount = installmentAmounts[0];
    const totalAmount = sumInstallmentAmounts(installmentAmounts, currency);
    const surchargeAmount = roundInstallmentMoney(totalAmount - effectiveBaseAmount, currency);
    const surchargePercent =
      effectiveBaseAmount > 0 ? Math.round((surchargeAmount / effectiveBaseAmount) * 1000) / 10 : 0;

    byCount.set(count, {
      count,
      label: option.label?.trim() || `${count} cuotas`,
      currency,
      baseAmount: effectiveBaseAmount,
      installmentAmount,
      installmentAmounts,
      hasVariableAmounts: hasDifferentInstallmentAmounts(installmentAmounts),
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
  multiplier = 1,
  discountedBasePrice?: number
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

  const options = getAvailableInstallmentOptions(
    config,
    currency,
    basePrice,
    multiplier,
    discountedBasePrice
  );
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
  installmentAmounts?: number[];
  intervalDays: number;
  startedAt: Date;
}) {
  const { count, installmentAmount, installmentAmounts, intervalDays, startedAt } = params;
  const hasCustom = Array.isArray(installmentAmounts) && installmentAmounts.length === count;
  return Array.from({ length: count }, (_, index) => {
    const installmentNumber = index + 1;
    return {
      installmentNumber,
      amount: hasCustom ? installmentAmounts[index] : installmentAmount,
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
  amountsCOP?: number[];
  amountsUSD?: number[];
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

    const parsePerInstallmentList = (
      rawList: unknown,
      currency: "COP" | "USD"
    ): number[] | undefined => {
      if (rawList === undefined || rawList === null) {
        return undefined;
      }
      if (!Array.isArray(rawList)) {
        throw new Error(`Lista de importes ${currency} inválida para ${count} cuotas.`);
      }
      if (rawList.length === 0) {
        return undefined;
      }
      if (rawList.length !== count) {
        throw new Error(
          `Debes indicar exactamente ${count} importes en ${currency} (uno por cada cuota).`
        );
      }
      const parsed = rawList.map((entry, idx) => {
        const value = typeof entry === "number" ? entry : Number(entry);
        if (!Number.isFinite(value) || value < 0) {
          throw new Error(`Importe ${currency} inválido en la cuota ${idx + 1}.`);
        }
        return roundInstallmentMoney(value, currency);
      });
      if (parsed.every((value) => value === 0)) {
        return undefined;
      }
      if (parsed.some((value) => value <= 0)) {
        throw new Error(
          `Todas las cuotas en ${currency} deben tener un importe mayor a 0 para la opción de ${count} cuotas.`
        );
      }
      return parsed;
    };

    const customAmountsCOP =
      surchargePercent === undefined ? parsePerInstallmentList(rec.amountsCOP, "COP") : undefined;
    const customAmountsUSD =
      surchargePercent === undefined ? parsePerInstallmentList(rec.amountsUSD, "USD") : undefined;

    let parsedCOP = Number(rec.amountCOP ?? 0);
    if (customAmountsCOP !== undefined) {
      parsedCOP = customAmountsCOP[0];
    } else if (surchargePercent !== undefined) {
      parsedCOP = suggestInstallmentAmount(baseCOP, count, "COP", surchargePercent);
    }

    let parsedUSD = Number(rec.amountUSD ?? 0);
    if (customAmountsUSD !== undefined) {
      parsedUSD = customAmountsUSD[0];
    } else if (surchargePercent !== undefined) {
      parsedUSD = suggestInstallmentAmount(baseUSD, count, "USD", surchargePercent);
    }

    if (!Number.isFinite(parsedCOP) || parsedCOP < 0) {
      throw new Error(`Importe COP inválido para la opción de ${count} cuotas.`);
    }
    if (!Number.isFinite(parsedUSD) || parsedUSD < 0) {
      throw new Error(`Importe USD inválido para la opción de ${count} cuotas.`);
    }

    const amountCOP = roundInstallmentMoney(parsedCOP, "COP");
    const amountUSD = roundInstallmentMoney(parsedUSD, "USD");

    const effectiveAmountsCOP =
      customAmountsCOP ?? (amountCOP > 0 ? Array.from({ length: count }, () => amountCOP) : null);
    const effectiveAmountsUSD =
      customAmountsUSD ?? (amountUSD > 0 ? Array.from({ length: count }, () => amountUSD) : null);

    if (
      !effectiveAmountsCOP &&
      !effectiveAmountsUSD &&
      (surchargePercent === undefined || hasCatalogPrices)
    ) {
      throw new Error(
        `Define al menos un importe mayor a 0 (COP o USD) para la opción de ${count} cuotas.`
      );
    }

    if (enabled) {
      if (baseCOP > 0 && effectiveAmountsCOP) {
        const totalCOP = sumInstallmentAmounts(effectiveAmountsCOP, "COP");
        if (customAmountsCOP && totalCOP !== baseCOP) {
          throw new Error(
            `La suma en ${count} cuotas ($${totalCOP.toLocaleString("es-CO")} COP) debe coincidir con el precio al contado ($${baseCOP.toLocaleString("es-CO")} COP).`
          );
        }
        if (totalCOP < baseCOP) {
          throw new Error(
            `El total en ${count} cuotas ($${totalCOP.toLocaleString("es-CO")} COP) no puede ser menor que el precio al contado ($${baseCOP.toLocaleString("es-CO")} COP).`
          );
        }
      }

      if (baseUSD > 0 && effectiveAmountsUSD) {
        const totalUSD = sumInstallmentAmounts(effectiveAmountsUSD, "USD");
        if (customAmountsUSD && totalUSD !== baseUSD) {
          throw new Error(
            `La suma en ${count} cuotas ($${totalUSD.toFixed(2)} USD) debe coincidir con el precio al contado ($${baseUSD.toFixed(2)} USD).`
          );
        }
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
      ...(customAmountsCOP ? { amountsCOP: customAmountsCOP } : {}),
      ...(customAmountsUSD ? { amountsUSD: customAmountsUSD } : {}),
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
    if (typeof count !== "number" || count < MIN_INSTALLMENTS) {
      continue;
    }
    const amountsCOP = resolveOptionAmounts(option, "COP", count);
    const amountsUSD = resolveOptionAmounts(option, "USD", count);

    if (
      priceCOP > 0 &&
      amountsCOP &&
      Array.isArray(option.amountsCOP) &&
      sumInstallmentAmounts(amountsCOP, "COP") !== roundInstallmentMoney(priceCOP, "COP")
    ) {
      return "Alguna opción de importes por cuota en COP no coincide con el precio al contado y quedará oculta en checkout hasta actualizarla.";
    }
    if (
      priceUSD > 0 &&
      amountsUSD &&
      Array.isArray(option.amountsUSD) &&
      sumInstallmentAmounts(amountsUSD, "USD") !== roundInstallmentMoney(priceUSD, "USD")
    ) {
      return "Alguna opción de importes por cuota en USD no coincide con el precio al contado y quedará oculta en checkout hasta actualizarla.";
    }
    if (
      priceCOP > 0 &&
      amountsCOP &&
      sumInstallmentAmounts(amountsCOP, "COP") < roundInstallmentMoney(priceCOP, "COP")
    ) {
      return "Alguna opción queda por debajo del precio contado actual en COP y quedará oculta en checkout hasta actualizar el importe.";
    }
    if (
      priceUSD > 0 &&
      amountsUSD &&
      sumInstallmentAmounts(amountsUSD, "USD") < roundInstallmentMoney(priceUSD, "USD")
    ) {
      return "Alguna opción queda por debajo del precio contado actual en USD y quedará oculta en checkout hasta actualizar el importe.";
    }
    if (
      !Array.isArray(option.amountsCOP) &&
      typeof option.surchargePercent === "number" &&
      priceCOP > 0 &&
      amountsCOP
    ) {
      const totalCOP = sumInstallmentAmounts(amountsCOP, "COP");
      const effectivePct = ((totalCOP - priceCOP) / priceCOP) * 100;
      if (effectivePct > option.surchargePercent + 1.5) {
        return "El precio al contado en COP bajó y las cuotas guardadas aplican un recargo mayor al configurado; revísalas para actualizarlas.";
      }
    }
    if (
      !Array.isArray(option.amountsUSD) &&
      typeof option.surchargePercent === "number" &&
      priceUSD > 0 &&
      amountsUSD
    ) {
      const totalUSD = sumInstallmentAmounts(amountsUSD, "USD");
      const effectivePct = ((totalUSD - priceUSD) / priceUSD) * 100;
      if (effectivePct > option.surchargePercent + 1.5) {
        return "El precio al contado en USD bajó y las cuotas guardadas aplican un recargo mayor al configurado; revísalas para actualizarlas.";
      }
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
