import { createHash, randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { getBrebConfiguration } from "@/lib/breb";
import { quoteCatalogItem } from "@/lib/checkout/catalog-quote";
import { applyCheckoutDiscount } from "@/lib/checkout/discounts";
import { allowOrderInBrowser } from "@/lib/order-access";
import { processApprovedPayment } from "@/lib/payment-processor";
import { createPayPalOrder, isPayPalConfigured } from "@/lib/paypal";
import { prisma } from "@/lib/prisma";
import { getAppUrl } from "@/lib/utils";

import { checkoutMethods, manualCheckoutResult, type CheckoutMethod } from "./payment-methods";

type DigitalCheckout = {
  method: CheckoutMethod;
  currency: "USD" | "COP";
  body: {
    productId?: string;
    amount?: number;
    products?: { id: string; amount: number }[];
    checkoutKey?: string;
    discountCode?: string;
    expectedFinalAmount?: number;
    installmentCount?: number;
    guestName?: string;
  };
  email: string;
  userId?: string;
  name?: string;
};

const inCents = (amount: number) => Math.round(amount * 100);

export async function checkoutDigitalProducts({
  method,
  currency,
  body,
  email,
  userId,
  name,
}: DigitalCheckout) {
  if (
    (body.products && body.productId) ||
    (body.products && !body.checkoutKey)
  ) {
    throw new Error("Revisa los datos de la compra.");
  }
  const selection =
    body.products ?? (body.productId ? [{ id: body.productId, amount: body.amount }] : []);
  const ids = selection.map(({ id }) => id);
  if (!ids.length || new Set(ids).size !== ids.length) {
    throw new Error("Selecciona productos diferentes para continuar.");
  }
  const hasInstallments = Boolean(body.installmentCount && body.installmentCount > 1);
  const buyer = userId
    ? await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, emailVerified: true },
      })
    : null;
  if (userId && !buyer?.email) {
    throw new Error("Tu cuenta necesita un correo para recibir la compra.");
  }
  const recipient = (buyer?.email || email).trim().toLowerCase();
  if (hasInstallments && selection.length > 1) {
    throw new Error("El pago en cuotas aplica a un solo producto por pedido.");
  }
  const quotes = await Promise.all(
    selection.map(async ({ id, amount }) => {
      const quote = await quoteCatalogItem({
        productType: "product",
        productId: id,
        currency,
        installmentCount: hasInstallments ? body.installmentCount : undefined,
        snapshotProductFiles: true,
      });
      const cents = inCents(quote.amount);
      if (cents < 1 || (amount !== undefined && inCents(amount) !== cents)) {
        throw new Error("El precio ha cambiado. Actualiza el carrito antes de pagar.");
      }
      return { ...quote, cents };
    })
  );
  const hasDrive = quotes.some((quote) => quote.driveDelivery);
  if (hasDrive && !buyer?.emailVerified) {
    return NextResponse.json(
      { error: "Inicia sesión con un correo verificado para recibir el acceso en Drive." },
      { status: 403 }
    );
  }
  const total = quotes.reduce((sum, quote) => sum + quote.cents, 0);
  if (body.amount !== undefined && inCents(body.amount) !== total) {
    throw new Error("El importe no coincide con el precio actual.");
  }
  const fullBaseCents = quotes.reduce(
    (sum, quote) => sum + inCents(quote.baseAmount ?? quote.amount),
    0
  );
  if (total > 9_999_999_999 || fullBaseCents > 9_999_999_999) {
    throw new Error("El importe supera el límite del pedido.");
  }
  const discount = await applyCheckoutDiscount({
    discountCode: body.discountCode,
    userId,
    productType: "product",
    amount: fullBaseCents / 100,
    currency,
  });
  const free = discount.finalAmount === 0;
  let installmentPlan =
    !free && quotes.length === 1 ? quotes[0].metadata.installmentPlan : undefined;
  if (!free && hasInstallments && discount.discountAmount > 0) {
    const singleQuote = quotes[0];
    if (!singleQuote.installmentConfig) {
      throw new Error(
        `El pago en ${body.installmentCount} cuotas no está disponible para esta compra.`
      );
    }
    const { resolveSelectedInstallmentOption } = await import("@/lib/checkout/installments");
    const adapted = resolveSelectedInstallmentOption(
      singleQuote.installmentConfig,
      currency,
      fullBaseCents / 100,
      body.installmentCount,
      1,
      discount.finalAmount
    );
    if (!adapted) {
      throw new Error(
        `El pago en ${body.installmentCount} cuotas no está disponible para esta compra.`
      );
    }
    installmentPlan = {
      totalInstallments: adapted.count,
      installmentNumber: 1,
      installmentAmount: adapted.installmentAmount,
      installmentAmounts: adapted.installmentAmounts,
      totalAmount: adapted.totalAmount,
      baseAmount: adapted.baseAmount,
      intervalDays: adapted.intervalDays,
      graceDays: adapted.graceDays,
    };
  }
  const payableAmount = free
    ? 0
    : installmentPlan
      ? installmentPlan.installmentAmount
      : discount.finalAmount;
  if (
    body.discountCode &&
    (body.expectedFinalAmount === undefined ||
      inCents(body.expectedFinalAmount) !== inCents(payableAmount))
  ) {
    throw new Error("El importe ha cambiado. Vuelve a aplicar el código antes de pagar.");
  }
  const lineAmountCents = (quote: (typeof quotes)[number]) =>
    installmentPlan ? inCents(installmentPlan.installmentAmount) : quote.cents;
  const breb = !free && method === "breb" ? getBrebConfiguration() : null;
  if ((breb && !breb.enabled) || (!free && method === "paypal" && !isPayPalConfigured())) {
    return NextResponse.json({ error: "El método de pago no está disponible." }, { status: 503 });
  }
  const { paymentMethod, prefix } = free
    ? { paymentMethod: "FREE" as const, prefix: "FREE" }
    : checkoutMethods[method];
  const checkoutKeyHash = body.checkoutKey
    ? createHash("sha256").update(body.checkoutKey).digest("hex")
    : null;

  const order = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`digital-checkout:${recipient}`}))`;
    const existingBuyerId =
      userId ??
      (
        await tx.user.findUnique({
          where: { email: recipient },
          select: { id: true },
        })
      )?.id;
    if (
      existingBuyerId &&
      (await tx.entitlement.findFirst({
        where: {
          userId: existingBuyerId,
          type: "PRODUCT",
          resourceId: { in: ids },
          revoked: false,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      }))
    ) {
      throw new Error("Uno de los productos ya está disponible en Mis compras.");
    }
    const existing = await tx.order.findFirst({
      where: {
        orderType: "PRODUCT",
        paymentStatus: { in: ["PENDING", "PROCESSING", "COMPLETED"] },
        OR: [{ guestEmail: recipient }, ...(existingBuyerId ? [{ userId: existingBuyerId }] : [])],
        digitalProducts: { some: { productId: { in: ids } } },
      },
      include: { digitalProducts: true },
    });
    if (existing) {
      const metadata = existing.metadata as {
        checkoutKeyHash?: string;
        installmentPlan?: unknown;
      } | null;
      const sameBuyer = userId
        ? existing.userId === userId
        : !!checkoutKeyHash && metadata?.checkoutKeyHash === checkoutKeyHash;
      if (
        sameBuyer &&
        existing.paymentStatus === "PENDING" &&
        existing.paymentMethod === paymentMethod &&
        existing.currency === currency &&
        (existing.discountCodeId ?? null) === (discount.discountCodeId ?? null) &&
        (existing.discountCode ?? null) === (discount.discountCode ?? null) &&
        inCents(Number(existing.amount)) === inCents(payableAmount) &&
        JSON.stringify(metadata?.installmentPlan ?? null) === JSON.stringify(installmentPlan ?? null) &&
        existing.digitalProducts.length === quotes.length &&
        existing.digitalProducts.every((line) =>
          quotes.some(
            (quote) =>
              quote.productId === line.productId &&
              lineAmountCents(quote) === inCents(Number(line.amount))
          )
        )
      ) {
        return existing;
      }
      throw new Error(
        "Ya existe un pedido con uno de estos productos. Revisa su estado antes de volver a pagar."
      );
    }
    await discount.reserveUse?.(tx);
    return tx.order.create({
      data: {
        userId,
        guestEmail: userId ? null : recipient,
        guestName: userId ? null : body.guestName,
        orderNumber: `${prefix}-${randomUUID()}`,
        orderType: "PRODUCT",
        itemId: quotes[0].productId,
        itemName: quotes.map(({ productName }) => productName).join(", "),
        amount: payableAmount,
        originalAmount: discount.originalAmount,
        discountCodeId: discount.discountCodeId,
        discountCode: discount.discountCode,
        discountAmount: discount.discountAmount || null,
        currency,
        paymentMethod,
        paymentStatus: free ? "COMPLETED" : "PENDING",
        metadata: {
          productType: "product",
          digitalProductOrder: true,
          customerEmail: recipient,
          customerName: name || body.guestName || null,
          isGuestCheckout: !userId,
          brebSimulation: breb?.simulation ?? false,
          checkoutKeyHash,
          ...(hasDrive ? { deliveryProvider: "GOOGLE_DRIVE" } : {}),
          ...(installmentPlan ? { installmentPlan } : {}),
        },
        digitalProducts: {
          create: quotes.map((quote) => ({
            productId: quote.productId,
            title: quote.productName,
            amount: lineAmountCents(quote) / 100,
            currency,
            ...(quote.legacyFiles ? { legacyFiles: quote.legacyFiles } : {}),
            ...(quote.driveDelivery
              ? {
                  driveDelivery: { create: { ...quote.driveDelivery, recipientEmail: recipient } },
                }
              : {}),
          })),
        },
      },
      include: { digitalProducts: true },
    });
  });

  const reference = order.orderNumber;
  await allowOrderInBrowser(reference);
  if (free) {
    const result = await processApprovedPayment(order);
    if (!result.success) {
      return NextResponse.json({error: "Pedido recibido. La entrega requiere revisión. No repitas el pedido."}, {status: 500});
    }
    return NextResponse.json({success: true, reference, freeOrder: true, redirectUrl: `/pago/confirmacion?ref=${reference}`});
  }
  if (method !== "paypal") {
    return NextResponse.json({ success: true, ...manualCheckoutResult(method, reference) });
  }
  const metadata = (order.metadata || {}) as { paypalOrderId?: string; paypalApprovalUrl?: string };
  if (metadata.paypalOrderId && metadata.paypalApprovalUrl) {
    return NextResponse.json({ success: true, reference, approvalUrl: metadata.paypalApprovalUrl });
  }
  // PayPal retains create idempotency keys for six hours by default. Leave an
  // uncertain order pending beyond that window for reconciliation.
  if (Date.now() - order.createdAt.getTime() >= 5 * 60 * 60_000) {
    return NextResponse.json(
      { error: "El pedido requiere revisión. No repitas el pago." },
      { status: 409 }
    );
  }
  const result = await createPayPalOrder(
    {
      amount: Number(order.amount),
      currency,
      reference,
      description: order.itemName.slice(0, 127),
      customerEmail: recipient,
      returnUrl: `${getAppUrl()}/pago/confirmacion?ref=${reference}`,
      cancelUrl: `${getAppUrl()}/pago/cancelado?ref=${reference}`,
    },
    order.id
  );
  if (!result.success || !result.orderId || !result.approvalUrl) {
    return NextResponse.json(
      { error: "PayPal no ha confirmado el pedido. Reintenta desde esta página." },
      { status: 502 }
    );
  }
  await prisma.order.updateMany({
    where: { id: order.id, paymentStatus: "PENDING" },
    data: {
      metadata: {
        ...metadata,
        paypalOrderId: result.orderId,
        paypalApprovalUrl: result.approvalUrl,
      },
    },
  });
  return NextResponse.json({ success: true, reference, approvalUrl: result.approvalUrl });
}
