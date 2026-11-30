import { createPayPalOrder, getPayPalOrder } from "@/lib/paypal";
import { prisma } from "@/lib/prisma";
import { getAppUrl } from "@/lib/utils";

import { InstallmentError, recordPaidInstallmentOrder } from "./installments";

/** Never free a reservation on a timeout or an unverified provider response. */
export async function reconcileInstallment(
  installmentId: string,
  actor: { id: string; email: string }
) {
  const installment = await prisma.installment.findUnique({
    where: { id: installmentId },
    include: { order: true, plan: true },
  });
  if (!installment?.plan.personalized || !installment.order) {
    throw new InstallmentError("No hay un intento de pago que conciliar.", 409);
  }
  const order = installment.order;
  if (installment.status === "PAID") {
    return { message: "La cuota ya está pagada." };
  }
  if (order.paymentMethod !== "PAYPAL_DIRECT") {
    throw new InstallmentError("Confirma la transferencia desde la gestión del pedido Bre-B.", 409);
  }
  const metadata = (order.metadata ?? {}) as Record<string, unknown>;
  let providerId = typeof metadata.paypalOrderId === "string" ? metadata.paypalOrderId : null;
  let recoveredUrl: string | undefined;
  if (!providerId) {
    // Orders v2 retains request keys for six hours. Leave a one-hour margin.
    if (
      Date.now() - order.createdAt.getTime() >= 5 * 3600000 ||
      order.paymentStatus !== "PENDING"
    ) {
      throw new InstallmentError(
        "El intento requiere revisión en PayPal antes de liberar la cuota.",
        409
      );
    }
    const recovered = await createPayPalOrder(
      {
        amount: Number(order.amount),
        currency: "USD",
        reference: order.orderNumber,
        description: order.itemName,
        returnUrl: `${getAppUrl()}/pago/confirmacion?ref=${order.orderNumber}`,
        cancelUrl: `${getAppUrl()}/mi-cuenta/cuotas`,
      },
      order.id
    );
    if (!recovered.orderId) {
      throw new InstallmentError("PayPal todavía no confirma el resultado del intento.", 409);
    }
    providerId = recovered.orderId;
    recoveredUrl = recovered.approvalUrl;
  }
  const provider = await getPayPalOrder(providerId);
  const unit = provider?.purchaseUnits?.[0];
  if (
    !provider ||
    provider.id !== providerId ||
    unit?.referenceId !== order.orderNumber ||
    unit.amount?.currencyCode !== order.currency ||
    !order.amount.equals(unit.amount?.value ?? "-1")
  ) {
    throw new InstallmentError("No se pudo verificar el importe y la referencia en PayPal.", 409);
  }
  const capture = unit.payments?.captures?.[0];
  const paid =
    provider.status === "COMPLETED" &&
    capture?.status === "COMPLETED" &&
    capture.amount?.currencyCode === order.currency &&
    order.amount.equals(capture.amount?.value ?? "-1");
  const voided = provider.status === "VOIDED" && !unit.payments?.captures?.length;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${installment.plan.userId + ":" + installment.plan.itemId}, 0))`;
    const current = await tx.installment.findUnique({
      where: { id: installmentId },
      include: { order: true },
    });
    if (!current || current.orderId !== order.id) {
      throw new InstallmentError("El intento ha cambiado.", 409);
    }
    if (current.status === "PAID") {
      return { message: "La cuota ya está pagada." };
    }
    const freshMetadata = (current.order?.metadata ?? {}) as Record<string, unknown>;
    const updated = await tx.order.update({
      where: { id: order.id },
      data: {
        metadata: {
          ...freshMetadata,
          paypalOrderId: providerId,
          ...(recoveredUrl ? { paypalApprovalUrl: recoveredUrl } : {}),
        },
        ...(paid ? { paymentStatus: "COMPLETED" as const } : {}),
        ...(voided ? { paymentStatus: "CANCELLED" as const } : {}),
      },
    });
    if (paid) {
      await recordPaidInstallmentOrder(updated, tx);
    }
    if (voided) {
      await tx.installment.update({ where: { id: installmentId }, data: { orderId: null } });
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        entityType: "installment_plan",
        entityId: installment.planId,
        action: "reconcile",
        metadata: { orderId: order.id, providerStatus: provider.status ?? "UNKNOWN", paid, voided },
      },
    });
    return {
      message: paid
        ? "Pago verificado y cuota actualizada."
        : voided
          ? "PayPal ha anulado el intento. La cuota admite un nuevo pago."
          : "Intento verificado. El alumno puede continuar el pago desde sus cuotas.",
    };
  });
}
