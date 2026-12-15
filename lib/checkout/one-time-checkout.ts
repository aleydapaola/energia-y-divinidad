import { randomUUID } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { getBrebConfiguration } from "@/lib/breb";
import { quoteCatalogItem } from "@/lib/checkout/catalog-quote";
import { applyCheckoutDiscount } from "@/lib/checkout/discounts";
import { createHeldCheckoutOrder, releaseUnpaidCheckoutHold } from "@/lib/checkout/holds";
import { assertEventCapacity } from "@/lib/events/capacity";
import { allowOrderInBrowser } from "@/lib/order-access";
import { processApprovedPayment } from "@/lib/payment-processor";
import { createPayPalOrder, isPayPalConfigured } from "@/lib/paypal";
import { prisma } from "@/lib/prisma";
import { applyRateLimit } from "@/lib/rate-limit";
import { assertSessionTimeAvailable, schedulingConfig } from "@/lib/session-scheduling";
import { getAppUrl } from "@/lib/utils";

import { checkoutMethods, manualCheckoutResult, type CheckoutMethod } from "./payment-methods";

const inputSchema = z.object({
  productType: z.enum(["session", "pack", "event", "course", "product"]),
  productId: z.string().min(1).max(150).optional(),
  products: z
    .array(
      z.object({
        id: z.string().min(1).max(150),
        amount: z.number().positive().finite(),
      })
    )
    .min(1)
    .max(20)
    .optional(),
  checkoutKey: z.string().uuid().optional(),
  guestEmail: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((email) => email.toLowerCase())
    .optional(),
  guestName: z.string().max(120).optional(),
  guestPhone: z.string().max(40).optional(),
  scheduledAt: z.string().datetime().optional(),
  seats: z.number().int().min(1).max(100).optional(),
  notes: z.string().max(2000).optional(),
  discountCode: z.string().max(100).optional(),
  installmentCount: z.number().int().min(1).max(60).optional(),
  currency: z.enum(["COP", "USD"]).optional(),
  amount: z.number().nonnegative().finite().optional(),
  expectedFinalAmount: z.number().nonnegative().finite().optional(),
});

export async function oneTimeCheckout(request: NextRequest, method: CheckoutMethod) {
  const limited = applyRateLimit(request, { maxRequests: 10, windowMs: 60000 });
  if (limited) {
    return limited;
  }
  try {
    const session = await auth();
    const body = inputSchema.parse(await request.json());
    const email = session?.user?.email || body.guestEmail;
    if (!email) {
      return NextResponse.json(
        { error: "Introduce tu correo para recibir el pedido." },
        { status: 400 }
      );
    }
    const currency = checkoutMethods[method].currency ?? body.currency;
    if (!currency) {
      return NextResponse.json({ error: "Selecciona la moneda del pedido." }, { status: 400 });
    }
    if (body.discountCode && body.productType === "event") {
      throw new Error("Los códigos de descuento no se aplican a eventos.");
    }
    if (body.productType === "product") {
      const { checkoutDigitalProducts } = await import("@/lib/checkout/digital-products");
      return await checkoutDigitalProducts({
        method,
        currency,
        body,
        email,
        userId: session?.user?.id,
        name: session?.user?.name ?? undefined,
      });
    }
    if (!body.productId || body.products || body.checkoutKey) {
      throw new Error("Revisa los datos de la compra.");
    }
    const quote = await quoteCatalogItem({
      ...body,
      productId: body.productId,
      currency,
      userId: session?.user?.id,
    });
    if (body.productType === "event") {
      await assertEventCapacity(
        prisma,
        { _id: quote.productId, capacity: quote.capacity },
        quote.metadata.seats
      );
    }
    // Fast validation; order + actual hold are committed under the shared resource lock below.
    if (body.productType === "session" && body.scheduledAt) {
      await assertSessionTimeAvailable(
        prisma,
        await schedulingConfig(),
        new Date(body.scheduledAt)
      );
    }
    const hasInstallments = Boolean(body.installmentCount && body.installmentCount > 1);
    const fullBaseAmount = quote.baseAmount ?? quote.amount;
    const discount = await applyCheckoutDiscount({
      discountCode: body.discountCode,
      userId: session?.user?.id,
      productType: body.productType,
      amount: fullBaseAmount,
      currency,
      courseIds: body.productType === "course" ? [quote.productId] : [],
    });
    const freeOrder = discount.finalAmount === 0;
    let installmentPlan = freeOrder ? undefined : quote.metadata.installmentPlan;
    if (!freeOrder && hasInstallments && discount.discountAmount > 0) {
      if (!quote.installmentConfig) {
        throw new Error(
          `El pago en ${body.installmentCount} cuotas no está disponible para esta compra.`
        );
      }
      const { resolveSelectedInstallmentOption } = await import("@/lib/checkout/installments");
      const adapted = resolveSelectedInstallmentOption(
        quote.installmentConfig,
        currency,
        fullBaseAmount,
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
    const payableAmount = freeOrder
      ? 0
      : installmentPlan
        ? installmentPlan.installmentAmount
        : discount.finalAmount;
    if (
      body.expectedFinalAmount !== undefined &&
      Math.round(body.expectedFinalAmount * 100) !== Math.round(payableAmount * 100)
    ) {
      throw new Error("El importe ha cambiado. Revisa el descuento antes de pagar.");
    }
    const breb = !freeOrder && method === "breb" ? getBrebConfiguration() : null;
    if (breb && !breb.enabled) {
      return NextResponse.json(
        { error: "Bre-B aún no está disponible. Puedes pagar con PayPal." },
        { status: 503 }
      );
    }
    if (!freeOrder && method === "paypal" && !isPayPalConfigured()) {
      return NextResponse.json({ error: "PayPal no está disponible." }, { status: 503 });
    }
    if (
      body.amount !== undefined &&
      Math.round(body.amount * 100) !== Math.round(quote.amount * 100)
    ) {
      throw new Error(
        "El precio ha cambiado. Recarga la página para revisar el importe antes de pagar."
      );
    }
    const prefix = freeOrder ? "FREE" : checkoutMethods[method].prefix;
    const reference = `${prefix}-${randomUUID()}`;
    await allowOrderInBrowser(reference);
    const { installmentPlan: _originalInstallmentPlan, ...baseQuoteMetadata } = quote.metadata;
    const order = await createHeldCheckoutOrder(
      {
        userId: session?.user?.id || null,
        guestEmail: session?.user?.id ? null : email,
        guestName: session?.user?.id ? null : body.guestName || null,
        orderNumber: reference,
        orderType: quote.orderType,
        itemId: quote.productId,
        itemName: quote.productName,
        amount: payableAmount,
        originalAmount: discount.originalAmount,
        discountAmount: discount.discountAmount,
        discountCodeId: discount.discountCodeId,
        discountCode: discount.discountCode,
        currency,
        paymentMethod: freeOrder ? "FREE" : checkoutMethods[method].paymentMethod,
        paymentStatus: freeOrder ? "COMPLETED" : "PENDING",
        metadata: {
          ...baseQuoteMetadata,
          ...(installmentPlan ? { installmentPlan } : {}),
          ...(body.productType === "course"
            ? { items: [{ id: quote.productId, name: quote.productName, price: payableAmount }] }
            : {}),
          isGuestCheckout: !session?.user?.id,
          customerEmail: email,
          customerName: session?.user?.name || body.guestName || null,
          customerPhone: body.guestPhone || null,
          notes: body.notes || null,
          brebSimulation: breb?.simulation ?? false,
        },
      },
      quote.capacity ?? null,
      prisma,
      discount.reserveUse
    );
    if (freeOrder) {
      const result = await processApprovedPayment(order);
      if (!result.success) {
        return NextResponse.json(
          { error: "Pedido recibido; la entrega requiere revisión." },
          { status: 500 }
        );
      }
      return NextResponse.json({
        success: true,
        reference,
        freeOrder: true,
        redirectUrl: `/pago/confirmacion?ref=${reference}`,
      });
    }
    if (method !== "paypal") {
      return NextResponse.json({
        success: true,
        ...manualCheckoutResult(method, order.orderNumber),
      });
    }
    const result = await createPayPalOrder({
      amount: payableAmount,
      currency,
      reference,
      description: quote.productName,
      customerEmail: email,
      returnUrl: `${getAppUrl()}/pago/confirmacion?ref=${reference}`,
      cancelUrl: `${getAppUrl()}/pago/cancelado?ref=${reference}`,
    });
    if (!result.success || !result.orderId || !result.approvalUrl) {
      await prisma.order.update({ where: { id: order.id }, data: { paymentStatus: "FAILED" } });
      await releaseUnpaidCheckoutHold(order.id);
      return NextResponse.json(
        { error: "No se pudo iniciar PayPal. Inténtalo de nuevo." },
        { status: 502 }
      );
    }
    await prisma.order.update({
      where: { id: order.id },
      data: { metadata: { ...(order.metadata as object), paypalOrderId: result.orderId } },
    });
    return NextResponse.json({ success: true, reference, approvalUrl: result.approvalUrl });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof z.ZodError
            ? "Revisa los datos de la compra."
            : error instanceof Error
              ? error.message
              : "No se pudo crear el pedido.",
      },
      { status: 400 }
    );
  }
}
