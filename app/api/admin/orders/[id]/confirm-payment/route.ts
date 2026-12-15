import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { protectCheckoutPayment } from "@/lib/checkout/holds";
import { processApprovedPayment } from "@/lib/payment-processor";
import { prisma } from "@/lib/prisma";

import type { Prisma } from "@prisma/client";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const actor = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, email: true },
  });
  if (actor?.role !== "ADMIN") {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const body = z
    .object({
      paymentMethodName: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .regex(/^[^<>\p{Cc}]+$/u)
        .optional(),
      transactionReference: z
        .string()
        .trim()
        .min(3)
        .max(120)
        .regex(/^[^<>\p{Cc}]+$/u),
      // The account QR carries no amount, so the operator must state what arrived.
      receivedAmount: z.number().positive().finite(),
      verifiedInAccount: z.literal(true),
      amountDiscrepancyReason: z.string().trim().min(5).max(500).optional(),
      notes: z.string().max(2000).optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json(
      { error: "Comprueba el ingreso en la cuenta e indica su referencia e importe." },
      { status: 400 }
    );
  }
  const { id } = await params;
  const order = await prisma.order.findUnique({ where: { id }, include: { user: true } });
  if (!order) {
    return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
  }
  const expectedAmount = Math.round(Number(order.amount) * 100) / 100;
  const receivedAmount = Math.round(body.data.receivedAmount * 100) / 100;
  const amountMatches = receivedAmount === expectedAmount;
  const isOther = order.paymentMethod === "OTHER_MANUAL";
  const methodName = isOther ? body.data.paymentMethodName : undefined;
  if (isOther && !methodName) {
    return NextResponse.json({ error: "Indica el medio de pago acordado." }, { status: 400 });
  }
  if (isOther && (!amountMatches || receivedAmount !== body.data.receivedAmount)) {
    return NextResponse.json(
      {
        error: `El ingreso debe coincidir con el pedido de ${expectedAmount} ${order.currency}. Revisa el importe y la moneda antes de confirmar.`,
      },
      { status: 409 }
    );
  }
  if (!amountMatches && !body.data.amountDiscrepancyReason) {
    return NextResponse.json(
      {
        error: `El importe recibido (${receivedAmount} ${order.currency}) no coincide con el del pedido (${expectedAmount} ${order.currency}). No se confirma: revisa el ingreso o justifica la diferencia.`,
        expectedAmount,
        receivedAmount,
      },
      { status: 409 }
    );
  }
  if (!isOther && order.paymentMethod !== "BREB_MANUAL") {
    return NextResponse.json(
      {
        error:
          "Solo se pueden confirmar los pagos por Bre-B u otro medio acordado. Los pedidos históricos requieren revisión.",
      },
      { status: 400 }
    );
  }
  try {
    await protectCheckoutPayment(order.id, "REPORTED", { allowExpired: true });
  } catch {
    return NextResponse.json(
      {
        error:
          "La hora o plaza ya no está disponible. Revisa el ingreso y contacta con el cliente para resolverlo; no vuelvas a cobrar ni confirmes otra reserva.",
      },
      { status: 409 }
    );
  }
  const digitalOrder = (order.metadata as { digitalProductOrder?: boolean } | null)
    ?.digitalProductOrder;
  const transactionReference = body.data.transactionReference;
  const operatorId = session.user.id;
  const finalize = async (tx: Prisma.TransactionClient) => {
    if (digitalOrder) {
      const changed = await tx.order.updateMany({
        where: { id, paymentStatus: "PROCESSING" },
        data: { paymentStatus: "COMPLETED" },
      });
      if (!changed.count) {
        return;
      }
    } else {
      await tx.order.update({ where: { id }, data: { paymentStatus: "COMPLETED" } });
    }
    await tx.manualPayment.upsert({
      where: { orderId: id },
      create: {
        orderId: id,
        paymentMethod: order.paymentMethod,
        referenceNumber: body.data.transactionReference,
        approved: true,
        approvedAt: new Date(),
        approvedBy: operatorId,
      },
      update: { approved: true, approvedAt: new Date(), approvedBy: operatorId },
    });
    await tx.auditLog.create({
      data: {
        actorId: operatorId,
        actorEmail: actor.email || "",
        entityType: "order",
        entityId: id,
        action: "MANUAL_PAYMENT_CONFIRMATION",
        before: { paymentStatus: "PENDING" },
        after: { paymentStatus: "COMPLETED" },
        reason:
          body.data.amountDiscrepancyReason ||
          body.data.notes ||
          (process.env.VERCEL_ENV !== "production" &&
          (isOther || (order.metadata as { brebSimulation?: boolean } | null)?.brebSimulation)
            ? "Simulación de Preview comprobada; no se ha recibido dinero real"
            : "Ingreso comprobado en la cuenta receptora"),
        metadata: {
          ...(methodName ? { paymentMethodName: methodName } : {}),
          transactionReference: body.data.transactionReference,
          expectedAmount,
          receivedAmount,
          amountMatches,
        },
      },
    });
  };

  // Serialize settlement by transaction reference. A transfer cannot settle two orders.
  const claimed = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`manual-payment:${body.data.transactionReference}`}))`;
    const used = await tx.order.findFirst({
      where: {
        id: { not: id },
        paymentMethod: { in: ["BREB_MANUAL", "OTHER_MANUAL"] },
        paymentStatus: { in: ["PROCESSING", "COMPLETED"] },
        metadata: { path: ["transactionReference"], equals: body.data.transactionReference },
      },
    });
    if (used) {
      return false;
    }
    const result = await tx.order.updateMany({
      where: {
        id,
        paymentStatus: "PENDING",
        amount: order.amount,
        currency: order.currency,
        paymentMethod: order.paymentMethod,
      },
      data: {
        paymentStatus: "PROCESSING",
        metadata: {
          ...(order.metadata as object),
          ...(methodName ? { paymentMethodName: methodName } : {}),
          transactionReference: body.data.transactionReference,
          receivedAmount,
          amountMatches,
          amountDiscrepancyReason: amountMatches ? null : body.data.amountDiscrepancyReason || null,
          manuallyConfirmedBy: session.user.id,
          manuallyConfirmedAt: new Date().toISOString(),
          confirmationNotes: body.data.notes || null,
        },
      },
    });
    if (result.count || !digitalOrder) {
      return result.count === 1;
    }
    return !!(await tx.order.findFirst({
      where: {
        id,
        paymentStatus: { in: ["PROCESSING", "COMPLETED"] },
        metadata: { path: ["transactionReference"], equals: transactionReference },
      },
    }));
  });
  if (!claimed) {
    return NextResponse.json(
      { error: "Pedido ya procesado o referencia utilizada en otro pedido." },
      { status: 409 }
    );
  }
  if (digitalOrder) {
    await prisma.$transaction(finalize);
  }
  const claimedOrder = await prisma.order.findUniqueOrThrow({
    where: { id },
    include: { user: true },
  });
  const result = await processApprovedPayment(
    { ...claimedOrder, paymentStatus: "COMPLETED" },
    { transactionId: body.data.transactionReference }
  );
  if (!result.success) {
    if (!digitalOrder) {
      await prisma.order.updateMany({
        where: { id, paymentStatus: "PROCESSING" },
        data: { paymentStatus: "PENDING" },
      });
    }
    return NextResponse.json(
      { error: "El pago requiere revisión. No vuelvas a cobrar; puedes reintentar la entrega." },
      { status: 500 }
    );
  }
  if (!digitalOrder) {
    await prisma.$transaction(finalize);
  }
  if (
    !digitalOrder &&
    (order.metadata as { deliveryProvider?: string } | null)?.deliveryProvider === "GOOGLE_DRIVE"
  ) {
    try {
      const { deliverOrderDriveProducts } =
        await import("@/lib/digital-products/drive-auto-delivery");
      await deliverOrderDriveProducts(order.id);
    } catch {
      console.warn("Entrega Drive pendiente; no se vuelve a confirmar el cobro.");
    }
  }
  return NextResponse.json({ success: true });
}
