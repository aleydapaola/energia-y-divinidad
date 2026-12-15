/**
 * Discount Codes Library
 * Handles validation and usage tracking of discount codes managed in Sanity
 */

import { prisma } from "@/lib/prisma";
import { client } from "@/sanity/lib/client";
import { DISCOUNT_CODE_BY_CODE_QUERY } from "@/sanity/lib/queries";

import type { PurchaseKind } from "@/lib/checkout/catalog-quote";
import type { Prisma } from "@prisma/client";

export type ReserveDiscount = (tx: Prisma.TransactionClient) => Promise<void>;

export interface SanityDiscountCode {
  _id: string;
  code: string;
  description?: string;
  active: boolean;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  currency?: string;
  usageType: "single_use" | "multi_use";
  maxUses?: number;
  validFrom?: string;
  validUntil?: string;
  minPurchaseAmount?: number;
  minPurchaseAmountUSD?: number;
  applicableCategories?: PurchaseKind[];
  appliesToCourses?: { _id: string; title: string }[];
}

export interface DiscountValidationResult {
  valid: boolean;
  reserveUse?: ReserveDiscount;
  discountCode?: SanityDiscountCode;
  discountAmount?: number;
  finalAmount?: number;
  error?: string;
}

/**
 * Get discount code from Sanity by code string
 */
export async function getDiscountCodeByCode(code: string): Promise<SanityDiscountCode | null> {
  const discountCode = await client.fetch<SanityDiscountCode | null>(DISCOUNT_CODE_BY_CODE_QUERY, {
    code: code.trim().toUpperCase(),
  });
  return discountCode;
}

/**
 * Get usage count for a discount code from Prisma
 */
export async function getDiscountUsageCount(discountCodeId: string): Promise<number> {
  const count = await prisma.discountUsage.count({
    where: { discountCodeId },
  });
  return count;
}

/**
 * Check if a user has already used a single-use discount code
 */
export async function hasUserUsedCode(discountCodeId: string, userId: string): Promise<boolean> {
  const usage = await prisma.discountUsage.findFirst({
    where: {
      discountCodeId,
      userId,
    },
  });
  return !!usage;
}

/**
 * Calculate discount amount based on type and value
 */
export function calculateDiscount(
  originalAmount: number,
  discountType: "percentage" | "fixed_amount",
  discountValue: number,
  currency: "COP" | "USD" = "COP"
): number {
  const scale = currency === "USD" ? 100 : 1;
  const units = Math.round(originalAmount * scale);
  const savings = discountType === "percentage"
    ? Math.round((units * discountValue) / 100)
    : Math.round(discountValue * scale);
  return Math.min(units, savings) / scale;
}

// Reserve only when inserting a new order. Reopening the same pending order
// must not compete with itself. Count each purchase once across payment states.
function reserveLimitedCode(id: string, limit: number): ReserveDiscount {
  return async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"discount:" + id}))`;
    const [result] = await tx.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) AS count FROM (
        SELECT "orderId" FROM discount_usages WHERE "discountCodeId" = ${id}
        UNION
        SELECT o.id FROM orders o LEFT JOIN checkout_holds h ON h."orderId" = o.id
        WHERE o."discountCodeId" = ${id}
          AND (o."paymentStatus" IN ('COMPLETED', 'PROCESSING') OR
            (o."paymentStatus" = 'PENDING' AND
              (h.id IS NULL OR h.state IN ('CAPTURING', 'REPORTED') OR
                (h.state = 'HELD' AND h."expiresAt" > NOW()))))
      ) claimed`;
    if (Number(result.count) >= limit) {
      const error = new Error("Este código ya se utilizó o está reservado en otro pedido.");
      error.name = "DiscountLimitError";
      throw error;
    }
  };
}

/**
 * Validate a discount code for a purchase
 */
export async function validateDiscountCode(params: {
  code: string;
  userId: string;
  productType: PurchaseKind;
  courseIds?: string[];
  coursePrices?: {id: string; price: number}[];
  amount: number;
  currency: "COP" | "USD";
}): Promise<DiscountValidationResult> {
  const { code, userId: _userId, productType, courseIds = [], amount, currency } = params;

  if (!["session", "pack", "course", "product"].includes(productType)) {
    return { valid: false, error: "Los códigos solo aplican a Canalización, Productos y Academia." };
  }
  // 1. Get discount code from Sanity
  const discountCode = await getDiscountCodeByCode(code);

  if (!discountCode) {
    return { valid: false, error: "Código de descuento no encontrado" };
  }

  // 2. Check if code is active
  if (!discountCode.active) {
    return { valid: false, error: "Este código de descuento está desactivado" };
  }

  // 3. Check validity dates
  const now = new Date();

  if (discountCode.validFrom) {
    const validFrom = new Date(discountCode.validFrom);
    if (now < validFrom) {
      return { valid: false, error: "Este código de descuento aún no es válido" };
    }
  }

  if (discountCode.validUntil) {
    const validUntil = new Date(discountCode.validUntil);
    if (now > validUntil) {
      return { valid: false, error: "Este código de descuento ha expirado" };
    }
  }

  const limit = discountCode.usageType === "single_use" ? 1 : discountCode.maxUses;
  if (limit != null && (await getDiscountUsageCount(discountCode._id)) >= limit) {
    return { valid: false, error: "Este código de descuento ha alcanzado su límite de usos" };
  }
  if (discountCode.applicableCategories?.length && !discountCode.applicableCategories.includes(productType === "pack" ? "session" : productType)) {
    return { valid: false, error: "Este código no aplica a este tipo de compra" };
  }
  let eligibleAmount = amount;
  if (discountCode.appliesToCourses?.length) {
    if (productType !== "course") {
      return { valid: false, error: "Este código solo aplica para cursos" };
    }
    const ids = new Set(discountCode.appliesToCourses.map((course) => course?._id));
    if (params.coursePrices) {
      eligibleAmount = params.coursePrices.reduce(
        (sum, item) => sum + (ids.has(item.id) ? Math.round(item.price * 100) : 0), 0
      ) / 100;
    } else if (!courseIds.length || !courseIds.every((id) => ids.has(id))) {
      eligibleAmount = 0;
    }
    if (eligibleAmount <= 0) {
      return { valid: false, error: "Este código no aplica a los cursos seleccionados" };
    }
  }

  const minimum = currency === "USD" ? discountCode.minPurchaseAmountUSD : discountCode.minPurchaseAmount;
  if (minimum && eligibleAmount < minimum) {
    const formattedMin = new Intl.NumberFormat("es-CO", {
      style: "currency", currency, currencyDisplay: "code",
      maximumFractionDigits: currency === "USD" ? 2 : 0,
    }).format(minimum);
    return { valid: false, error: `El monto mínimo de compra es ${formattedMin}` };
  }

  if (!Number.isFinite(discountCode.discountValue) || discountCode.discountValue <= 0 ||
    !["percentage", "fixed_amount"].includes(discountCode.discountType) ||
    (discountCode.discountType === "percentage" && discountCode.discountValue > 100)) {
    return { valid: false, error: "El valor del código no es válido" };
  }
  // 7. Check currency for fixed amount discounts
  if (discountCode.discountType === "fixed_amount" && discountCode.currency !== currency) {
    return {
      valid: false,
      error: `Este código solo aplica para pagos en ${discountCode.currency}`,
    };
  }

  // 8. Calculate discount amount
  const discountAmount = calculateDiscount(
    eligibleAmount,
    discountCode.discountType,
    discountCode.discountValue,
    currency
  );
  if (discountAmount <= 0 || discountAmount > amount) {
    return { valid: false, error: "Este código no reduce el importe de la compra" };
  }
  const finalAmount = (Math.round(amount * 100) - Math.round(discountAmount * 100)) / 100;

  return {
    valid: true,
    reserveUse: limit == null ? undefined : reserveLimitedCode(discountCode._id, limit),
    discountCode,
    discountAmount,
    finalAmount,
  };
}

/**
 * Record usage of a discount code after successful payment
 */
export async function recordDiscountUsage(params: {
  discountCodeId: string;
  discountCode: string;
  userId: string;
  orderId: string;
  discountAmount: number;
  currency: string;
}, db: Pick<Prisma.TransactionClient, "discountUsage"> = prisma): Promise<void> {
  const { discountCodeId, discountCode, userId, orderId, discountAmount, currency } = params;

  await db.discountUsage.upsert({
    where: {discountCodeId_orderId: {discountCodeId, orderId}},
    update: {},
    create: {
      discountCodeId,
      discountCode: discountCode.toUpperCase(),
      userId,
      orderId,
      discountAmount,
      currency,
    },
  });
}

/**
 * Format discount for display
 */
export function formatDiscount(discountCode: SanityDiscountCode): string {
  if (discountCode.discountType === "percentage") {
    return `${discountCode.discountValue}%`;
  }

  const currency = discountCode.currency || "COP";
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    maximumFractionDigits: currency === "USD" ? 2 : 0,
  }).format(discountCode.discountValue);
}
