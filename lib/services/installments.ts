import { randomUUID } from "node:crypto";

import { getBrebConfiguration } from "@/lib/breb";
import {
  buildInstallmentSchedule,
  computePaidThroughDate,
  addDaysUtc,
  type InstallmentMetadataPayload,
} from "@/lib/checkout/installments";
import { allowOrderInBrowser } from "@/lib/order-access";
import { createPayPalOrder, isPayPalConfigured } from "@/lib/paypal";
import { prisma } from "@/lib/prisma";
import { getAppUrl } from "@/lib/utils";

import type { Prisma } from "@prisma/client";

export class InstallmentError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "InstallmentError";
    this.status = status;
    this.code = code;
  }
}

export interface InstallmentPaymentMetadata {
  planId: string;
  installmentId: string;
  installmentNumber: number;
  totalInstallments: number;
}

export function extractInstallmentPlanMetadata(
  metadata: unknown
): InstallmentMetadataPayload | null {
  if (!metadata || typeof metadata !== "object") {
    return null;
  }
  const raw = (metadata as Record<string, unknown>).installmentPlan;
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const plan = raw as Record<string, unknown>;
  if (
    typeof plan.totalInstallments !== "number" ||
    plan.totalInstallments < 2 ||
    typeof plan.installmentAmount !== "number" ||
    typeof plan.totalAmount !== "number" ||
    typeof plan.baseAmount !== "number"
  ) {
    return null;
  }
  return {
    totalInstallments: plan.totalInstallments,
    installmentNumber: typeof plan.installmentNumber === "number" ? plan.installmentNumber : 1,
    installmentAmount: plan.installmentAmount,
    totalAmount: plan.totalAmount,
    baseAmount: plan.baseAmount,
    intervalDays: typeof plan.intervalDays === "number" ? plan.intervalDays : 30,
    graceDays: typeof plan.graceDays === "number" ? plan.graceDays : 5,
  };
}

export function extractInstallmentPaymentMetadata(
  metadata: unknown
): InstallmentPaymentMetadata | null {
  if (!metadata || typeof metadata !== "object") {
    return null;
  }
  const raw = (metadata as Record<string, unknown>).installmentPayment;
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const payment = raw as Record<string, unknown>;
  if (
    typeof payment.planId !== "string" ||
    typeof payment.installmentId !== "string" ||
    typeof payment.installmentNumber !== "number" ||
    typeof payment.totalInstallments !== "number"
  ) {
    return null;
  }
  return {
    planId: payment.planId,
    installmentId: payment.installmentId,
    installmentNumber: payment.installmentNumber,
    totalInstallments: payment.totalInstallments,
  };
}

export async function createInstallmentPlanFromFirstOrder(
  params: {
    order: {
      id: string;
      orderType: "PRODUCT" | "SESSION" | "EVENT" | "MEMBERSHIP" | "PREMIUM_CONTENT" | "COURSE";
      itemId: string;
      itemName: string;
      currency: string;
      metadata: unknown;
    };
    userId: string;
    entitlementId?: string | null;
    bookingId?: string | null;
    startedAt?: Date;
  },
  transaction?: Prisma.TransactionClient
) {
  const planMeta = extractInstallmentPlanMetadata(params.order.metadata);
  if (!planMeta) {
    return null;
  }

  const db = transaction ?? prisma;
  const existingInstallment = await db.installment.findUnique({
    where: { orderId: params.order.id },
    select: { planId: true },
  });
  if (existingInstallment) {
    return db.installmentPlan.findUnique({
      where: { id: existingInstallment.planId },
      include: { installments: { orderBy: { installmentNumber: "asc" } } },
    });
  }

  const startedAt = params.startedAt ?? new Date();
  const schedule = buildInstallmentSchedule({
    count: planMeta.totalInstallments,
    installmentAmount: planMeta.installmentAmount,
    intervalDays: planMeta.intervalDays,
    startedAt,
  });

  const paidThroughAt = computePaidThroughDate({
    startedAt,
    paidCount: 1,
    totalCount: planMeta.totalInstallments,
    intervalDays: planMeta.intervalDays,
  });

  const createPlan = async (tx: Prisma.TransactionClient) => {
    const created = await tx.installmentPlan.create({
      data: {
        userId: params.userId,
        orderType: params.order.orderType,
        itemId: params.order.itemId,
        itemName: params.order.itemName,
        currency: params.order.currency,
        baseAmount: planMeta.baseAmount,
        totalAmount: planMeta.totalAmount,
        installmentAmount: planMeta.installmentAmount,
        totalInstallments: planMeta.totalInstallments,
        paidInstallments: 1,
        intervalDays: planMeta.intervalDays,
        graceDays: planMeta.graceDays,
        status: "ACTIVE",
        paidThroughAt,
        entitlementId: params.entitlementId ?? null,
        bookingId: params.bookingId ?? null,
        installments: {
          create: schedule.map((item) => ({
            installmentNumber: item.installmentNumber,
            amount: item.amount,
            currency: params.order.currency,
            dueDate: item.dueDate,
            status: item.status,
            paidAt: item.paidAt,
            orderId: item.installmentNumber === 1 ? params.order.id : null,
          })),
        },
      },
      include: {
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    });

    if (params.entitlementId && paidThroughAt) {
      await tx.entitlement.update({
        where: { id: params.entitlementId },
        data: {
          expiresAt: addDaysUtc(paidThroughAt, planMeta.graceDays),
        },
      });
    }

    return created;
  };

  return transaction ? createPlan(transaction) : prisma.$transaction(createPlan);
}

export async function recordPaidInstallmentOrder(order: { id: string; metadata: unknown }) {
  const paymentMeta = extractInstallmentPaymentMetadata(order.metadata);
  if (!paymentMeta) {
    return null;
  }

  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const installment = await tx.installment.findUnique({
      where: { id: paymentMeta.installmentId },
      include: {
        plan: {
          include: {
            installments: { orderBy: { installmentNumber: "asc" } },
          },
        },
      },
    });

    if (!installment) {
      throw new InstallmentError("Cuota no encontrada.", 404, "INSTALLMENT_NOT_FOUND");
    }

    if (installment.status === "PAID") {
      return installment.plan;
    }

    await tx.installment.update({
      where: { id: installment.id },
      data: {
        status: "PAID",
        paidAt: now,
        orderId: order.id,
      },
    });

    const plan = installment.plan;
    const paidInstallments = plan.installments.filter(
      (item) => item.status === "PAID" || item.id === installment.id
    ).length;
    const isCompleted = paidInstallments >= plan.totalInstallments;
    const startedAt = plan.createdAt;
    const paidThroughAt = computePaidThroughDate({
      startedAt,
      paidCount: paidInstallments,
      totalCount: plan.totalInstallments,
      intervalDays: plan.intervalDays,
    });

    const hasRemainingOverdue = plan.installments.some(
      (item) => item.id !== installment.id && item.status === "OVERDUE"
    );

    let nextStatus: "COMPLETED" | "CANCELLED" | "PAST_DUE" | "ACTIVE" = "ACTIVE";
    if (isCompleted) {
      nextStatus = "COMPLETED";
    } else if (plan.status === "CANCELLED") {
      nextStatus = "CANCELLED";
    } else if (hasRemainingOverdue) {
      nextStatus = "PAST_DUE";
    }

    const updatedPlan = await tx.installmentPlan.update({
      where: { id: plan.id },
      data: {
        paidInstallments,
        paidThroughAt,
        status: nextStatus,
      },
      include: {
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    });

    if (plan.entitlementId) {
      let nextExpiresAt: Date | null = null;
      if (!isCompleted && paidThroughAt) {
        nextExpiresAt =
          nextStatus === "CANCELLED" ? paidThroughAt : addDaysUtc(paidThroughAt, plan.graceDays);
      }

      await tx.entitlement.update({
        where: { id: plan.entitlementId },
        data: {
          expiresAt: nextExpiresAt,
          revoked: false,
          revokedAt: null,
          revokedReason: null,
        },
      });
    }

    return updatedPlan;
  });

  return result;
}

export async function initiateInstallmentCheckout(params: {
  installmentId: string;
  userId: string;
  method: "breb" | "paypal";
}) {
  const { installmentId, userId, method } = params;

  const installment = await prisma.installment.findUnique({
    where: { id: installmentId },
    include: {
      plan: {
        include: {
          user: { select: { id: true, email: true, name: true, deletedAt: true } },
        },
      },
      order: true,
    },
  });

  if (!installment || installment.plan.userId !== userId) {
    throw new InstallmentError("Cuota no encontrada.", 404, "INSTALLMENT_NOT_FOUND");
  }

  if (installment.plan.user.deletedAt) {
    throw new InstallmentError("Esta cuenta no está activa.", 403, "ACCOUNT_INACTIVE");
  }

  if (installment.status === "PAID") {
    throw new InstallmentError("Esta cuota ya fue pagada.", 409, "ALREADY_PAID");
  }

  if (installment.status === "CANCELLED" || installment.plan.status === "CANCELLED") {
    throw new InstallmentError(
      "Este plan de cuotas fue dado de baja y no admite nuevos cobros.",
      409,
      "PLAN_CANCELLED"
    );
  }

  const expectedCurrency = method === "breb" ? "COP" : "USD";
  if (installment.currency !== expectedCurrency) {
    throw new InstallmentError(
      `Esta cuota está configurada en ${installment.currency}. Usa ${
        installment.currency === "COP" ? "Bre-B" : "PayPal"
      } para pagarla.`,
      400,
      "CURRENCY_MISMATCH"
    );
  }

  const breb = method === "breb" ? getBrebConfiguration() : null;
  if (breb && !breb.enabled) {
    throw new InstallmentError(
      "Bre-B aún no está disponible. Contacta a soporte para pagar esta cuota.",
      503,
      "BREB_UNAVAILABLE"
    );
  }

  if (method === "paypal" && !isPayPalConfigured()) {
    throw new InstallmentError("PayPal no está disponible.", 503, "PAYPAL_UNAVAILABLE");
  }

  const paymentMethod = method === "breb" ? "BREB_MANUAL" : "PAYPAL_DIRECT";
  const amount = Number(installment.amount);
  const label = `${installment.plan.itemName} (Cuota ${installment.installmentNumber}/${installment.plan.totalInstallments})`;

  // Reutilizar orden pendiente del mismo método si existe
  if (
    installment.order &&
    installment.order.paymentStatus === "PENDING" &&
    installment.order.paymentMethod === paymentMethod
  ) {
    await allowOrderInBrowser(installment.order.orderNumber);
    if (method === "breb") {
      return {
        reference: installment.order.orderNumber,
        redirectUrl: `/pago/breb-pending?ref=${installment.order.orderNumber}`,
      };
    }
    const existingMeta = (installment.order.metadata ?? {}) as { paypalApprovalUrl?: string };
    if (existingMeta.paypalApprovalUrl) {
      return {
        reference: installment.order.orderNumber,
        approvalUrl: existingMeta.paypalApprovalUrl,
      };
    }
  }

  const reference = `${method === "breb" ? "BREB" : "PP"}-C${installment.installmentNumber}-${randomUUID().slice(0, 8).toUpperCase()}`;
  await allowOrderInBrowser(reference);

  const order = await prisma.$transaction(async (tx) => {
    const createdOrder = await tx.order.create({
      data: {
        userId,
        orderNumber: reference,
        orderType: installment.plan.orderType,
        itemId: installment.plan.itemId,
        itemName: label,
        amount,
        currency: installment.currency,
        paymentMethod,
        paymentStatus: "PENDING",
        metadata: {
          customerEmail: installment.plan.user.email,
          customerName: installment.plan.user.name,
          brebSimulation: breb?.simulation ?? false,
          installmentPayment: {
            planId: installment.planId,
            installmentId: installment.id,
            installmentNumber: installment.installmentNumber,
            totalInstallments: installment.plan.totalInstallments,
          },
        },
      },
    });

    await tx.installment.update({
      where: { id: installment.id },
      data: { orderId: createdOrder.id },
    });

    return createdOrder;
  });

  if (method === "breb") {
    return {
      reference,
      redirectUrl: `/pago/breb-pending?ref=${reference}`,
    };
  }

  const result = await createPayPalOrder({
    amount,
    currency: installment.currency as "USD" | "COP",
    reference,
    description: label,
    customerEmail: installment.plan.user.email,
    returnUrl: `${getAppUrl()}/pago/confirmacion?ref=${reference}`,
    cancelUrl: `${getAppUrl()}/mi-cuenta/cuotas`,
  });

  if (!result.success || !result.orderId || !result.approvalUrl) {
    await prisma.$transaction([
      prisma.order.update({ where: { id: order.id }, data: { paymentStatus: "FAILED" } }),
      prisma.installment.update({ where: { id: installment.id }, data: { orderId: null } }),
    ]);
    throw new InstallmentError(
      "No se pudo iniciar PayPal. Inténtalo de nuevo.",
      502,
      "PAYPAL_ERROR"
    );
  }

  await prisma.order.update({
    where: { id: order.id },
    data: {
      metadata: {
        ...(order.metadata as Record<string, unknown>),
        paypalOrderId: result.orderId,
        paypalApprovalUrl: result.approvalUrl,
      },
    },
  });

  return {
    reference,
    approvalUrl: result.approvalUrl,
  };
}

/**
 * Da de baja un plan de cuotas conservando el acceso exactamente hasta el período ya pagado.
 * Cancela únicamente cuotas futuras pendientes/vencidas sin cortar lo ya pagado.
 */
export async function cancelInstallmentPlan(params: {
  planId: string;
  actorUserId: string;
  actorEmail: string;
  isAdmin: boolean;
  reason?: string;
}) {
  const { planId, actorUserId, actorEmail, isAdmin } = params;
  const reason =
    params.reason?.trim() ||
    (isAdmin ? "Baja gestionada por administración" : "Baja solicitada por el usuario");

  const plan = await prisma.installmentPlan.findUnique({
    where: { id: planId },
    include: {
      installments: { orderBy: { installmentNumber: "asc" } },
    },
  });

  if (!plan) {
    throw new InstallmentError("Plan de cuotas no encontrado.", 404, "PLAN_NOT_FOUND");
  }

  if (!isAdmin && plan.userId !== actorUserId) {
    throw new InstallmentError("No autorizado.", 403, "FORBIDDEN");
  }

  if (plan.status === "COMPLETED") {
    throw new InstallmentError(
      "Este plan ya tiene todas las cuotas pagadas.",
      400,
      "ALREADY_COMPLETED"
    );
  }

  if (plan.status === "CANCELLED") {
    throw new InstallmentError(
      "Este plan de cuotas ya fue dado de baja.",
      400,
      "ALREADY_CANCELLED"
    );
  }

  const now = new Date();
  const paidThroughAt =
    plan.paidThroughAt ??
    computePaidThroughDate({
      startedAt: plan.createdAt,
      paidCount: plan.paidInstallments,
      totalCount: plan.totalInstallments,
      intervalDays: plan.intervalDays,
    });

  const updated = await prisma.$transaction(async (tx) => {
    const cancelledFuture = await tx.installment.updateMany({
      where: {
        planId: plan.id,
        status: { in: ["PENDING", "OVERDUE"] },
      },
      data: {
        status: "CANCELLED",
      },
    });

    const updatedPlan = await tx.installmentPlan.update({
      where: { id: plan.id },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        cancellationReason: reason,
        paidThroughAt,
      },
      include: {
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    });

    // Regla comercial: conservar acceso hasta donde el usuario ya haya pagado (nunca revocar de golpe).
    if (plan.entitlementId && paidThroughAt) {
      await tx.entitlement.update({
        where: { id: plan.entitlementId },
        data: {
          expiresAt: paidThroughAt,
          revoked: false,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        entityType: "installment_plan",
        entityId: plan.id,
        action: "cancel",
        actorId: actorUserId,
        actorEmail,
        reason,
        before: { status: plan.status, paidInstallments: plan.paidInstallments },
        after: {
          status: "CANCELLED",
          paidThroughAt: paidThroughAt?.toISOString() ?? null,
          cancelledInstallments: cancelledFuture.count,
        },
      },
    });

    return updatedPlan;
  });

  return updated;
}

export async function markInstallmentPaidManually(params: {
  installmentId: string;
  actorId: string;
  actorEmail: string;
  reason?: string;
}) {
  const { installmentId, actorId, actorEmail } = params;
  const reason = params.reason?.trim() || "Pago de cuota confirmado manualmente por administración";

  const installment = await prisma.installment.findUnique({
    where: { id: installmentId },
    include: {
      plan: {
        include: {
          user: { select: { email: true, name: true } },
        },
      },
    },
  });

  if (!installment) {
    throw new InstallmentError("Cuota no encontrada.", 404, "INSTALLMENT_NOT_FOUND");
  }

  if (installment.status === "PAID") {
    throw new InstallmentError("Esta cuota ya figura como pagada.", 400, "ALREADY_PAID");
  }

  const reference = `MAN-C${installment.installmentNumber}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const order = await prisma.order.create({
    data: {
      userId: installment.plan.userId,
      orderNumber: reference,
      orderType: installment.plan.orderType,
      itemId: installment.plan.itemId,
      itemName: `${installment.plan.itemName} (Cuota ${installment.installmentNumber}/${installment.plan.totalInstallments})`,
      amount: installment.amount,
      currency: installment.currency,
      paymentMethod: "BREB_MANUAL",
      paymentStatus: "COMPLETED",
      metadata: {
        customerEmail: installment.plan.user.email,
        customerName: installment.plan.user.name,
        manualAdminConfirmation: true,
        confirmedBy: actorEmail,
        reason,
        installmentPayment: {
          planId: installment.planId,
          installmentId: installment.id,
          installmentNumber: installment.installmentNumber,
          totalInstallments: installment.plan.totalInstallments,
        },
      },
    },
  });

  const updatedPlan = await recordPaidInstallmentOrder(order);

  await prisma.auditLog.create({
    data: {
      entityType: "installment_plan",
      entityId: installment.planId,
      action: "installment_paid_manual",
      actorId,
      actorEmail,
      reason,
      metadata: {
        installmentId: installment.id,
        installmentNumber: installment.installmentNumber,
        orderId: order.id,
        amount: Number(installment.amount),
        currency: installment.currency,
      },
    },
  });

  return updatedPlan;
}

export async function syncOverdueInstallments(now = new Date()) {
  const overdueResult = await prisma.installment.updateMany({
    where: {
      status: "PENDING",
      dueDate: { lt: now },
      plan: { status: { in: ["ACTIVE", "PAST_DUE"] } },
    },
    data: { status: "OVERDUE" },
  });

  const plans = await prisma.installmentPlan.findMany({
    where: {
      status: "ACTIVE",
      installments: { some: { status: "OVERDUE" } },
    },
    include: {
      installments: {
        where: { status: "OVERDUE" },
        orderBy: { dueDate: "asc" },
      },
    },
  });

  let markedPastDue = 0;
  for (const plan of plans) {
    const oldest = plan.installments[0];
    if (!oldest) {
      continue;
    }
    const graceCutoff = addDaysUtc(oldest.dueDate, plan.graceDays);
    if (now >= graceCutoff) {
      await prisma.$transaction(async (tx) => {
        await tx.installmentPlan.update({
          where: { id: plan.id },
          data: { status: "PAST_DUE" },
        });
        if (plan.entitlementId && plan.paidThroughAt) {
          await tx.entitlement.update({
            where: { id: plan.entitlementId },
            data: { expiresAt: plan.paidThroughAt },
          });
        }
      });
      markedPastDue++;
    }
  }

  return {
    overdueInstallments: overdueResult.count,
    markedPastDue,
  };
}
