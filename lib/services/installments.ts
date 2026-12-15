import { randomUUID } from "node:crypto";

import { getBrebConfiguration } from "@/lib/breb";
import {
  buildInstallmentSchedule,
  computePaidThroughDate,
  addDaysUtc,
  INSTALLMENT_ITEM_TYPES,
  MAX_INSTALLMENTS,
  normalizeGraceDays,
  roundInstallmentMoney,
  sumInstallmentAmounts,
  type InstallmentItemType,
  type InstallmentMetadataPayload,
} from "@/lib/checkout/installments";
import { allowOrderInBrowser } from "@/lib/order-access";
import { createPayPalOrder, isPayPalConfigured } from "@/lib/paypal";
import { prisma } from "@/lib/prisma";
import { getAppUrl } from "@/lib/utils";

import { InstallmentError } from "./installment-error";
import {
  checkoutMethods,
  manualCheckoutResult,
  type CheckoutMethod,
} from "../checkout/payment-methods";

import type { Prisma } from "@prisma/client";

export { InstallmentError } from "./installment-error";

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
  const rawAmounts = Array.isArray(plan.installmentAmounts)
    ? plan.installmentAmounts.filter(
        (value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0
      )
    : undefined;
  const installmentAmounts =
    rawAmounts && rawAmounts.length === plan.totalInstallments ? rawAmounts : undefined;

  return {
    totalInstallments: plan.totalInstallments,
    installmentNumber: typeof plan.installmentNumber === "number" ? plan.installmentNumber : 1,
    installmentAmount: plan.installmentAmount,
    ...(installmentAmounts ? { installmentAmounts } : {}),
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
    installmentAmounts: planMeta.installmentAmounts,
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

export function recordPaidInstallmentOrder(
  order: { id: string; metadata: unknown },
  transaction?: Prisma.TransactionClient
) {
  const paymentMeta = extractInstallmentPaymentMetadata(order.metadata);
  if (!paymentMeta) {
    return Promise.resolve(null);
  }

  const now = new Date();

  const record = async (tx: Prisma.TransactionClient) => {
    const owner = await tx.installmentPlan.findUnique({ where: { id: paymentMeta.planId } });
    if (owner?.personalized) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${owner.userId + ":" + owner.itemId}, 0))`;
    }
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

    if (owner?.personalized) {
      const verified = await tx.order.findUnique({ where: { id: order.id } });
      const confirmation = (verified?.metadata ?? {}) as Record<string, unknown>;
      const confirmedTransfer =
        (verified?.paymentMethod === "BREB_MANUAL" || verified?.paymentMethod === "OTHER_MANUAL") &&
        verified.paymentStatus === "PROCESSING" &&
        typeof confirmation.manuallyConfirmedBy === "string" &&
        typeof confirmation.transactionReference === "string" &&
        confirmation.amountMatches === true &&
        typeof confirmation.receivedAmount === "number" &&
        verified.amount.equals(confirmation.receivedAmount);
      if (
        !verified ||
        (verified.paymentStatus !== "COMPLETED" && !confirmedTransfer) ||
        verified.userId !== owner.userId ||
        verified.currency !== installment.currency ||
        !verified.amount.equals(installment.amount) ||
        installment.planId !== owner.id ||
        installment.orderId !== order.id ||
        installment.status === "CANCELLED"
      ) {
        throw new InstallmentError("El pago requiere conciliación.", 409, "PAYMENT_MISMATCH");
      }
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
    const isPersonalized = Boolean(
      plan.personalized ||
      (plan.metadata &&
        typeof plan.metadata === "object" &&
        (plan.metadata as Record<string, unknown>).personalized)
    );
    const remainingUnpaid = plan.installments
      .filter(
        (item) =>
          item.id !== installment.id && (item.status === "PENDING" || item.status === "OVERDUE")
      )
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

    let paidThroughAt: Date | null = null;
    if (!isCompleted) {
      if (isPersonalized && remainingUnpaid.length > 0) {
        paidThroughAt = remainingUnpaid[0].dueDate;
      } else {
        paidThroughAt = computePaidThroughDate({
          startedAt,
          paidCount: paidInstallments,
          totalCount: plan.totalInstallments,
          intervalDays: plan.intervalDays,
        });
      }
    }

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

    let entitlementId = plan.entitlementId;
    if (!entitlementId && plan.orderType === "COURSE" && !plan.personalized) {
      const existingEntitlement = await tx.entitlement.findFirst({
        where: {
          userId: plan.userId,
          type: "COURSE",
          resourceId: plan.itemId,
          revoked: false,
        },
        select: { id: true },
      });
      if (existingEntitlement) {
        entitlementId = existingEntitlement.id;
      } else {
        const createdEntitlement = await tx.entitlement.create({
          data: {
            userId: plan.userId,
            type: "COURSE",
            resourceId: plan.itemId,
            resourceName: plan.itemName,
            orderId: order.id,
            expiresAt:
              !isCompleted && paidThroughAt ? addDaysUtc(paidThroughAt, plan.graceDays) : null,
          },
          select: { id: true },
        });
        entitlementId = createdEntitlement.id;
      }
    }

    const updatedPlan = await tx.installmentPlan.update({
      where: { id: plan.id },
      data: {
        paidInstallments,
        paidThroughAt,
        status: nextStatus,
        ...(entitlementId && entitlementId !== plan.entitlementId ? { entitlementId } : {}),
      },
      include: {
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    });

    if (plan.personalized) {
      await tx.courseEnrollment.upsert({
        where: { userId_courseId: { userId: plan.userId, courseId: plan.itemId } },
        create: { userId: plan.userId, courseId: plan.itemId },
        update: {},
      });
      const existing = await tx.entitlement.findFirst({
        where: { userId: plan.userId, type: "COURSE", resourceId: plan.itemId },
      });
      if (!existing) {
        await tx.entitlement.create({
          data: {
            userId: plan.userId,
            type: "COURSE",
            resourceId: plan.itemId,
            resourceName: plan.itemName,
            orderId: order.id,
            expiresAt: null,
          },
        });
      } else if (existing.revoked || existing.expiresAt !== null) {
        await tx.entitlement.update({
          where: { id: existing.id },
          data: {
            revoked: false,
            revokedAt: null,
            revokedReason: null,
            expiresAt: null,
          },
        });
      }
      await tx.courseProgress.upsert({
        where: { userId_courseId: { userId: plan.userId, courseId: plan.itemId } },
        create: { userId: plan.userId, courseId: plan.itemId },
        update: {},
      });
    }

    if (entitlementId && !plan.personalized) {
      let nextExpiresAt: Date | null = null;
      if (!isCompleted && paidThroughAt) {
        nextExpiresAt =
          nextStatus === "CANCELLED" ? paidThroughAt : addDaysUtc(paidThroughAt, plan.graceDays);
      }

      await tx.entitlement.update({
        where: { id: entitlementId },
        data: {
          expiresAt: nextExpiresAt,
          revoked: false,
          revokedAt: null,
          revokedReason: null,
        },
      });
    }

    return updatedPlan;
  };

  return transaction ? record(transaction) : prisma.$transaction(record);
}

export async function initiateInstallmentCheckout(params: {
  installmentId: string;
  userId: string;
  method: CheckoutMethod;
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

  const expectedCurrency = checkoutMethods[method].currency;
  if (expectedCurrency && installment.currency !== expectedCurrency) {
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

  const { paymentMethod, prefix } = checkoutMethods[method];
  const amount = Number(installment.amount);
  const quotaLabel = installment.plan.personalized
    ? `Cuota ${installment.installmentNumber}`
    : `Cuota ${installment.installmentNumber}/${installment.plan.totalInstallments}`;
  const label = `${installment.plan.itemName} (${quotaLabel})`;

  // Reutilizar orden pendiente del mismo método si existe
  if (
    installment.order &&
    installment.order.paymentStatus === "PENDING" &&
    installment.order.paymentMethod === paymentMethod
  ) {
    await allowOrderInBrowser(installment.order.orderNumber);
    if (method !== "paypal") {
      return manualCheckoutResult(method, installment.order.orderNumber);
    }
    const existingMeta = (installment.order.metadata ?? {}) as { paypalApprovalUrl?: string };
    if (existingMeta.paypalApprovalUrl) {
      return {
        reference: installment.order.orderNumber,
        approvalUrl: existingMeta.paypalApprovalUrl,
      };
    }
  }

  if (
    installment.order &&
    (installment.plan.personalized ||
      ["PENDING", "PROCESSING", "COMPLETED"].includes(installment.order.paymentStatus))
  ) {
    throw new InstallmentError(
      "Esta cuota tiene un pago en curso. Espera su confirmación antes de volver a intentarlo.",
      409,
      "PAYMENT_IN_PROGRESS"
    );
  }

  const reference = `${prefix}-C${installment.installmentNumber}-${randomUUID().slice(0, 8).toUpperCase()}`;
  await allowOrderInBrowser(reference);

  const order = await prisma.$transaction(async (tx) => {
    if (installment.plan.personalized) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId + ":" + installment.plan.itemId}, 0))`;
    }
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

    // Reserve against the snapshot read above. A competing checkout or payment
    // changes the pointer/status and rolls back this entire order transaction.
    const reserved = await tx.installment.updateMany({
      where: {
        id: installment.id,
        orderId: installment.orderId,
        status: { in: ["PENDING", "OVERDUE"] },
        amount: installment.amount,
        currency: installment.currency,
        dueDate: installment.dueDate,
        plan: { status: { in: ["ACTIVE", "PAST_DUE"] } },
      },
      data: { orderId: createdOrder.id },
    });
    if (reserved.count !== 1) {
      throw new InstallmentError(
        "La cuota ha cambiado o ya tiene un pago en curso. Actualiza la página.",
        409,
        "INSTALLMENT_CONFLICT"
      );
    }

    return createdOrder;
  });

  if (method !== "paypal") {
    return manualCheckoutResult(method, reference);
  }

  const result = await createPayPalOrder(
    {
      amount,
      currency: installment.currency as "USD" | "COP",
      reference,
      description: label,
      customerEmail: installment.plan.user.email,
      returnUrl: `${getAppUrl()}/pago/confirmacion?ref=${reference}`,
      cancelUrl: `${getAppUrl()}/mi-cuenta/cuotas`,
    },
    order.id
  );

  if (!result.success || !result.orderId || !result.approvalUrl) {
    if (installment.plan.personalized) {
      throw new InstallmentError(
        "El resultado de PayPal está pendiente de conciliación. Contacta con administración antes de reintentar.",
        409,
        "PAYMENT_RECONCILIATION_REQUIRED"
      );
    }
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

  if (plan.personalized) {
    throw new InstallmentError(
      "Contacta con administración para renegociar tu acuerdo.",
      409,
      "AGREEMENT_REQUIRES_RENEGOTIATION"
    );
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
    plan.paidInstallments === 0
      ? null
      : (plan.paidThroughAt ??
        computePaidThroughDate({
          startedAt: plan.createdAt,
          paidCount: plan.paidInstallments,
          totalCount: plan.totalInstallments,
          intervalDays: plan.intervalDays,
        }));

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

  if (installment.plan.personalized) {
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${installment.plan.userId + ":" + installment.plan.itemId}, 0))`;
      const current = await tx.installment.findUnique({
        where: { id: installmentId },
        include: { order: true },
      });
      if (!current || current.status === "CANCELLED") {
        throw new InstallmentError("La cuota ha cambiado.", 409);
      }
      if (current.status === "PAID") {
        return tx.installmentPlan.findUnique({ where: { id: current.planId } });
      }
      if (current.orderId) {
        throw new InstallmentError(
          "Confirma o concilia la orden existente antes de registrar otro pago.",
          409
        );
      }
      const order = await tx.order.create({
        data: {
          userId: installment.plan.userId,
          orderNumber: `MAN-${randomUUID()}`,
          orderType: "COURSE",
          itemId: installment.plan.itemId,
          itemName: installment.plan.itemName,
          amount: current.amount,
          currency: current.currency,
          paymentMethod: "BREB_MANUAL",
          paymentStatus: "COMPLETED",
          metadata: {
            manualAdminConfirmation: true,
            reason,
            installmentPayment: {
              planId: current.planId,
              installmentId,
              installmentNumber: current.installmentNumber,
              totalInstallments: installment.plan.totalInstallments,
            },
          },
        },
      });
      await tx.installment.update({ where: { id: installmentId }, data: { orderId: order.id } });
      const result = await recordPaidInstallmentOrder(order, tx);
      await tx.auditLog.create({
        data: {
          actorId,
          actorEmail,
          entityType: "installment_plan",
          entityId: current.planId,
          action: "installment_paid_manual",
          reason,
          metadata: { orderId: order.id, installmentId },
        },
      });
      return result;
    });
  }

  const reference = `MAN-C${installment.installmentNumber}-${randomUUID().slice(0, 8).toUpperCase()}`;
  return prisma.$transaction(async (tx) => {
    const current = await tx.installment.findUnique({
      where: { id: installmentId },
    });
    if (!current || current.status === "CANCELLED") {
      throw new InstallmentError("La cuota ha cambiado.", 409, "INSTALLMENT_CHANGED");
    }
    if (current.status === "PAID") {
      return tx.installmentPlan.findUnique({ where: { id: current.planId } });
    }
    if (current.orderId) {
      throw new InstallmentError(
        "Confirma o concilia la orden existente antes de registrar otro pago.",
        409,
        "PAYMENT_IN_FLIGHT"
      );
    }

    const order = await tx.order.create({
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

    const updatedPlan = await recordPaidInstallmentOrder(order, tx);

    await tx.auditLog.create({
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
  });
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
    const marked = await prisma.$transaction(async (tx) => {
      if (plan.personalized) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${plan.userId + ":" + plan.itemId}, 0))`;
      }
      // A payment or renegotiation may have finished since the candidate scan.
      const current = await tx.installmentPlan.findUnique({
        where: { id: plan.id },
        include: {
          installments: {
            where: { status: "OVERDUE" },
            orderBy: { dueDate: "asc" },
            take: 1,
          },
        },
      });
      const oldest = current?.installments[0];
      if (
        !current ||
        current.status !== "ACTIVE" ||
        !oldest ||
        now < addDaysUtc(oldest.dueDate, current.graceDays)
      ) {
        return false;
      }
      const updated = await tx.installmentPlan.updateMany({
        where: { id: current.id, status: "ACTIVE", installments: { some: { status: "OVERDUE" } } },
        data: { status: "PAST_DUE" },
      });
      if (!updated.count) {
        return false;
      }
      if (current.entitlementId && current.paidThroughAt && !current.personalized) {
        await tx.entitlement.update({
          where: { id: current.entitlementId },
          data: { expiresAt: current.paidThroughAt },
        });
      }
      return true;
    });
    if (marked) {
      markedPastDue++;
    }
  }

  return {
    overdueInstallments: overdueResult.count,
    markedPastDue,
  };
}

export interface CustomInstallmentRowInput {
  amount: number | string;
  dueDate: string;
}

export interface ValidatedCustomInstallmentRow {
  amount: number;
  dueDate: Date;
  dueDateKey: string;
}

function formatMoneyError(amount: number, currency: "COP" | "USD"): string {
  if (currency === "COP") {
    return `$${Math.round(amount).toLocaleString("es-CO")} COP`;
  }
  return `$${amount.toFixed(2)} USD`;
}

export function validateCustomInstallmentItems(
  rawInstallments: unknown,
  currency: "COP" | "USD",
  options: { minCount?: number; maxCount?: number } = {}
): { items: ValidatedCustomInstallmentRow[]; totalAmount: number } {
  const minCount = options.minCount ?? 1;
  const maxCount = options.maxCount ?? MAX_INSTALLMENTS;

  if (!Array.isArray(rawInstallments)) {
    throw new InstallmentError("Debes definir la lista de cuotas.", 400, "INVALID_INSTALLMENTS");
  }
  if (rawInstallments.length < minCount || rawInstallments.length > maxCount) {
    throw new InstallmentError(
      `El número de cuotas debe estar entre ${minCount} y ${maxCount}.`,
      400,
      "INVALID_INSTALLMENT_COUNT"
    );
  }

  const items: ValidatedCustomInstallmentRow[] = rawInstallments.map((entry, idx) => {
    if (!entry || typeof entry !== "object") {
      throw new InstallmentError(`Formato inválido en la cuota ${idx + 1}.`, 400, "INVALID_ROW");
    }
    const rec = entry as Record<string, unknown>;
    const rawAmount = typeof rec.amount === "number" ? rec.amount : Number(rec.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 99999999.99) {
      throw new InstallmentError(
        `El importe de la cuota ${idx + 1} debe ser mayor a 0.`,
        400,
        "INVALID_AMOUNT"
      );
    }
    const amount = roundInstallmentMoney(rawAmount, currency);
    if (amount <= 0) {
      throw new InstallmentError(
        `El importe de la cuota ${idx + 1} debe ser mayor a 0.`,
        400,
        "INVALID_AMOUNT"
      );
    }

    const dueDateKey = typeof rec.dueDate === "string" ? rec.dueDate.trim() : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDateKey)) {
      throw new InstallmentError(
        `Indica una fecha válida (AAAA-MM-DD) en la cuota ${idx + 1}.`,
        400,
        "INVALID_DUE_DATE"
      );
    }
    const calendarCheck = new Date(`${dueDateKey}T12:00:00Z`);
    if (
      !Number.isFinite(calendarCheck.getTime()) ||
      calendarCheck.toISOString().slice(0, 10) !== dueDateKey
    ) {
      throw new InstallmentError(
        `La fecha de la cuota ${idx + 1} no es válida.`,
        400,
        "INVALID_DUE_DATE"
      );
    }
    const dueDate = new Date(`${dueDateKey}T23:59:59.999-05:00`);
    return { amount, dueDate, dueDateKey };
  });

  const totalAmount = sumInstallmentAmounts(
    items.map((item) => item.amount),
    currency
  );

  return { items, totalAmount };
}

function mapItemTypeToOrderType(
  itemType: InstallmentItemType
): "COURSE" | "SESSION" | "EVENT" | "PRODUCT" {
  switch (itemType) {
    case "course":
      return "COURSE";
    case "session":
    case "pack":
      return "SESSION";
    case "event":
      return "EVENT";
    case "product":
      return "PRODUCT";
  }
}

function formatDecimalAmountString(amount: number, currency: "COP" | "USD"): string {
  return currency === "COP" ? String(Math.round(amount)) : amount.toFixed(2);
}

function parseOptionalAgreedTotal(raw: unknown, currency: "COP" | "USD"): number | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > 99999999.99) {
    throw new InstallmentError("El total acordado debe ser mayor a 0.", 400, "INVALID_TOTAL");
  }
  return roundInstallmentMoney(num, currency);
}

export async function createCustomInstallmentPlan(params: {
  userId: string;
  itemType: unknown;
  itemKey: unknown;
  currency: unknown;
  agreedTotal?: unknown;
  graceDays?: unknown;
  notes?: unknown;
  grantCourseAccess?: unknown;
  installments: unknown;
  actorId: string;
  actorEmail: string;
  resolveCatalogItem?: (
    itemType: InstallmentItemType,
    itemKey: string
  ) => Promise<{
    title: string;
    priceCOP: number;
    priceUSD: number;
    visibility?: "public" | "private";
  } | null>;
}) {
  const userId = typeof params.userId === "string" ? params.userId.trim() : "";
  if (!userId) {
    throw new InstallmentError("Selecciona un usuario.", 400, "USER_REQUIRED");
  }

  const itemType = typeof params.itemType === "string" ? params.itemType.trim() : "";
  if (!INSTALLMENT_ITEM_TYPES.includes(itemType as InstallmentItemType)) {
    throw new InstallmentError("Tipo de producto/servicio inválido.", 400, "INVALID_ITEM_TYPE");
  }
  const typedItemType = itemType as InstallmentItemType;

  const itemKey = typeof params.itemKey === "string" ? params.itemKey.trim() : "";
  if (!itemKey || itemKey.length > 160) {
    throw new InstallmentError(
      "Selecciona un curso, servicio, evento o producto.",
      400,
      "INVALID_ITEM"
    );
  }

  const currency = params.currency === "COP" || params.currency === "USD" ? params.currency : null;
  if (!currency) {
    throw new InstallmentError(
      "Selecciona una moneda válida (COP o USD).",
      400,
      "INVALID_CURRENCY"
    );
  }

  const rawGrace =
    typeof params.graceDays === "number" ? params.graceDays : Number(params.graceDays ?? 5);
  const graceDays = normalizeGraceDays(Number.isFinite(rawGrace) ? rawGrace : 5);
  const notes = typeof params.notes === "string" ? params.notes.trim().slice(0, 300) : "";
  const grantCourseAccess = Boolean(params.grantCourseAccess) && typedItemType === "course";
  const explicitAgreedTotal = parseOptionalAgreedTotal(params.agreedTotal, currency);

  const { items, totalAmount } = validateCustomInstallmentItems(params.installments, currency, {
    minCount: 1,
    maxCount: MAX_INSTALLMENTS,
  });

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, deletedAt: true },
  });
  if (!user || user.deletedAt) {
    throw new InstallmentError("Usuario no encontrado o dado de baja.", 404, "USER_NOT_FOUND");
  }

  const resolver =
    params.resolveCatalogItem ??
    (await import("@/lib/services/installment-config")).resolveAuthoritativeCatalogItem;
  const catalogItem = await resolver(typedItemType, itemKey);
  if (!catalogItem) {
    throw new InstallmentError(
      "No se encontró el curso, servicio o producto en el catálogo.",
      404,
      "ITEM_NOT_FOUND"
    );
  }

  const catalogPrice = roundInstallmentMoney(
    currency === "COP" ? catalogItem.priceCOP : catalogItem.priceUSD,
    currency
  );

  // Courses (public and private) always route through the unified transactional course-agreement
  // engine (Decimal, advisory lock, revision, uniqueness per user/course, manual access policy).
  if (typedItemType === "course") {
    const targetTotal = explicitAgreedTotal ?? (catalogPrice > 0 ? catalogPrice : totalAmount);
    if (totalAmount !== targetTotal) {
      throw new InstallmentError(
        `La suma de las cuotas (${formatMoneyError(totalAmount, currency)}) debe coincidir con el precio establecido (${formatMoneyError(targetTotal, currency)}).`,
        400,
        "TOTAL_MISMATCH"
      );
    }
    const { saveCourseAgreement } = await import("./course-agreements");
    return saveCourseAgreement(
      {
        userId: user.id,
        courseId: itemKey,
        currency,
        total: formatDecimalAmountString(targetTotal, currency),
        installments: items.map((item) => ({
          amount: formatDecimalAmountString(item.amount, currency),
          dueDate: item.dueDateKey,
        })),
        notes,
        graceDays,
        grantCourseAccess,
        catalogPrice,
        resolveCourse: () => Promise.resolve(catalogItem),
      },
      { id: params.actorId, email: params.actorEmail }
    );
  }

  if (catalogPrice <= 0) {
    throw new InstallmentError(
      `El producto o servicio no tiene un precio establecido en ${currency}.`,
      400,
      "CATALOG_PRICE_REQUIRED"
    );
  }
  if (totalAmount !== catalogPrice) {
    throw new InstallmentError(
      `La suma de las cuotas (${formatMoneyError(totalAmount, currency)}) debe coincidir con el precio establecido (${formatMoneyError(catalogPrice, currency)}).`,
      400,
      "TOTAL_MISMATCH"
    );
  }

  const orderType = mapItemTypeToOrderType(typedItemType);

  const created = await prisma.$transaction(async (tx) => {
    const plan = await tx.installmentPlan.create({
      data: {
        userId: user.id,
        orderType,
        itemId: itemKey,
        itemName: catalogItem.title,
        currency,
        baseAmount: catalogPrice,
        totalAmount,
        installmentAmount: items[0].amount,
        totalInstallments: items.length,
        paidInstallments: 0,
        intervalDays: 30,
        graceDays,
        status: "ACTIVE",
        paidThroughAt: null,
        entitlementId: null,
        metadata: {
          personalized: true,
          itemType: typedItemType,
          ...(notes ? { notes } : {}),
          createdBy: params.actorEmail,
        } as Prisma.InputJsonValue,
        installments: {
          create: items.map((item, idx) => ({
            installmentNumber: idx + 1,
            amount: item.amount,
            currency,
            dueDate: item.dueDate,
            status: "PENDING",
          })),
        },
      },
      include: {
        user: { select: { id: true, name: true, email: true, deletedAt: true } },
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    });

    await tx.auditLog.create({
      data: {
        entityType: "installment_plan",
        entityId: plan.id,
        action: "create_custom_plan",
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        reason: notes || "Plan personalizado de cuotas creado por administración",
        after: {
          userId: user.id,
          itemType: typedItemType,
          itemKey,
          itemName: catalogItem.title,
          currency,
          baseAmount: catalogPrice,
          totalAmount,
          totalInstallments: items.length,
          grantCourseAccess,
          installments: items.map((item, idx) => ({
            installmentNumber: idx + 1,
            amount: item.amount,
            dueDate: item.dueDateKey,
          })),
        } as Prisma.InputJsonValue,
      },
    });

    return plan;
  });

  return created;
}

export async function updatePlanPendingInstallments(params: {
  planId: string;
  installments: unknown;
  agreedTotal?: unknown;
  notes?: unknown;
  actorId: string;
  actorEmail: string;
}) {
  const plan = await prisma.installmentPlan.findUnique({
    where: { id: params.planId },
    include: {
      user: { select: { id: true, name: true, email: true, deletedAt: true } },
      installments: { orderBy: { installmentNumber: "asc" } },
    },
  });

  if (!plan) {
    throw new InstallmentError("Plan de cuotas no encontrado.", 404, "PLAN_NOT_FOUND");
  }
  if (plan.status === "CANCELLED" || plan.status === "COMPLETED") {
    throw new InstallmentError(
      "Solo se pueden editar cuotas pendientes de planes activos o en mora.",
      400,
      "PLAN_NOT_EDITABLE"
    );
  }

  const paidRows = plan.installments.filter((row) => row.status === "PAID");
  const unpaidRows = plan.installments.filter(
    (row) => row.status === "PENDING" || row.status === "OVERDUE"
  );

  if (unpaidRows.some((row) => row.orderId !== null)) {
    throw new InstallmentError(
      "Hay una cuota pendiente con un pago en trámite. Confírmalo o espera a que termine antes de editar las cuotas.",
      409,
      "PAYMENT_IN_FLIGHT"
    );
  }

  const currency = plan.currency === "USD" ? "USD" : "COP";
  const maxPending = Math.max(1, MAX_INSTALLMENTS - paidRows.length);
  const { items: nextPendingItems, totalAmount: pendingTotal } = validateCustomInstallmentItems(
    params.installments,
    currency,
    { minCount: 1, maxCount: maxPending }
  );

  const paidTotal = sumInstallmentAmounts(
    paidRows.map((row) => Number(row.amount)),
    currency
  );
  const nextTotalAmount = roundInstallmentMoney(paidTotal + pendingTotal, currency);
  const agreedTotal = roundInstallmentMoney(Number(plan.totalAmount), currency);

  // Course agreements (personalized === true) delegate directly to saveCourseAgreement
  // so revision, advisory lock, logical cancellation (no DELETE), and optional total renegotiation
  // share a single transactional engine.
  if (plan.personalized && plan.orderType === "COURSE") {
    const explicitTargetTotal = parseOptionalAgreedTotal(params.agreedTotal, currency);
    const targetTotal = explicitTargetTotal ?? agreedTotal;
    if (nextTotalAmount !== targetTotal) {
      throw new InstallmentError(
        `Lo pagado más las cuotas pendientes (${formatMoneyError(nextTotalAmount, currency)}) debe coincidir con el total acordado (${formatMoneyError(targetTotal, currency)}).`,
        400,
        "TOTAL_MISMATCH"
      );
    }
    const { saveCourseAgreement } = await import("./course-agreements");
    return saveCourseAgreement(
      {
        userId: plan.userId,
        courseId: plan.itemId,
        currency,
        total: formatDecimalAmountString(targetTotal, currency),
        installments: nextPendingItems.map((item) => ({
          amount: formatDecimalAmountString(item.amount, currency),
          dueDate: item.dueDateKey,
        })),
        planId: plan.id,
        revision: plan.revision,
        notes: typeof params.notes === "string" ? params.notes : undefined,
        catalogPrice: Number(plan.baseAmount),
        resolveCourse: () => Promise.resolve({ title: plan.itemName }),
      },
      { id: params.actorId, email: params.actorEmail }
    );
  }

  if (nextTotalAmount !== agreedTotal) {
    throw new InstallmentError(
      `Lo pagado más las cuotas pendientes (${formatMoneyError(nextTotalAmount, currency)}) debe coincidir con el total acordado (${formatMoneyError(agreedTotal, currency)}).`,
      400,
      "TOTAL_MISMATCH"
    );
  }

  const existingMeta =
    plan.metadata && typeof plan.metadata === "object"
      ? (plan.metadata as Record<string, unknown>)
      : {};
  let nextNotes = typeof existingMeta.notes === "string" ? existingMeta.notes : "";
  if (typeof params.notes === "string") {
    nextNotes = params.notes.trim().slice(0, 300);
  }

  const nonUnpaidMaxNumber = plan.installments
    .filter((row) => row.status !== "PENDING" && row.status !== "OVERDUE")
    .reduce((max, row) => Math.max(max, row.installmentNumber), 0);

  const earliestNextDueDate = [...nextPendingItems].sort(
    (a, b) => a.dueDate.getTime() - b.dueDate.getTime()
  )[0].dueDate;
  const nextPaidThroughAt = paidRows.length > 0 ? earliestNextDueDate : plan.paidThroughAt;
  const firstInstallmentAmount =
    paidRows.length > 0 ? Number(paidRows[0].amount) : nextPendingItems[0].amount;
  const nextTotalInstallments = paidRows.length + nextPendingItems.length;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.installment.deleteMany({
      where: {
        planId: plan.id,
        status: { in: ["PENDING", "OVERDUE"] },
        orderId: null,
      },
    });

    await tx.installment.createMany({
      data: nextPendingItems.map((item, idx) => ({
        planId: plan.id,
        installmentNumber: nonUnpaidMaxNumber + idx + 1,
        amount: item.amount,
        currency: plan.currency,
        dueDate: item.dueDate,
        status: "PENDING",
      })),
    });

    const refreshed = await tx.installmentPlan.update({
      where: { id: plan.id },
      data: {
        totalInstallments: nextTotalInstallments,
        installmentAmount: firstInstallmentAmount,
        paidThroughAt: nextPaidThroughAt,
        status: "ACTIVE",
        metadata: {
          ...existingMeta,
          personalized: true,
          ...(nextNotes ? { notes: nextNotes } : {}),
          updatedBy: params.actorEmail,
        } as Prisma.InputJsonValue,
      },
      include: {
        user: { select: { id: true, name: true, email: true, deletedAt: true } },
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    });

    if (plan.entitlementId && nextPaidThroughAt) {
      await tx.entitlement.update({
        where: { id: plan.entitlementId },
        data: {
          expiresAt: addDaysUtc(nextPaidThroughAt, plan.graceDays),
        },
      });
    }

    await tx.auditLog.create({
      data: {
        entityType: "installment_plan",
        entityId: plan.id,
        action: "update_custom_plan",
        actorId: params.actorId,
        actorEmail: params.actorEmail,
        reason: nextNotes || "Cuotas pendientes ajustadas por administración",
        before: {
          totalAmount: Number(plan.totalAmount),
          totalInstallments: plan.totalInstallments,
          unpaidCount: unpaidRows.length,
        } as Prisma.InputJsonValue,
        after: {
          totalAmount: nextTotalAmount,
          totalInstallments: nextTotalInstallments,
          pendingInstallments: nextPendingItems.map((item, idx) => ({
            installmentNumber: nonUnpaidMaxNumber + idx + 1,
            amount: item.amount,
            dueDate: item.dueDateKey,
          })),
        } as Prisma.InputJsonValue,
      },
    });

    return refreshed;
  });

  return updated;
}
