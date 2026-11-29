import { prisma } from "@/lib/prisma";

export class UserDeletionError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "UserDeletionError";
    this.status = status;
    this.code = code;
  }
}

export interface DeleteUserSafelyInput {
  userId: string;
  actorId: string;
  actorEmail: string;
  confirmEmail: string;
  reason: string;
  confirmRevokePaidAccess?: boolean;
}

export interface DeleteUserSafelyResult {
  userId: string;
  email: string;
  deletedAt: string;
  preserved: {
    orders: number;
    bookings: number;
    subscriptions: number;
  };
  revokedEntitlements: number;
  cancelledPendingBookings: number;
}

export async function deleteUserSafely(
  input: DeleteUserSafelyInput
): Promise<DeleteUserSafelyResult> {
  const { userId, actorId, actorEmail, confirmRevokePaidAccess = false } = input;
  const reason = input.reason.trim();
  const confirmEmail = input.confirmEmail.trim().toLowerCase();

  if (userId === actorId) {
    throw new UserDeletionError("No puedes eliminar tu propia cuenta.", 400, "SELF_DELETE");
  }

  if (reason.length < 3 || reason.length > 500) {
    throw new UserDeletionError(
      "Indica un motivo para eliminar al usuario (entre 3 y 500 caracteres).",
      400,
      "INVALID_REASON"
    );
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      deletedAt: true,
      _count: {
        select: {
          orders: true,
          bookings: true,
          subscriptions: true,
        },
      },
    },
  });

  if (!targetUser) {
    throw new UserDeletionError("Usuario no encontrado.", 404, "NOT_FOUND");
  }

  if (targetUser.deletedAt) {
    throw new UserDeletionError("Este usuario ya fue eliminado.", 400, "ALREADY_DELETED");
  }

  if (confirmEmail !== targetUser.email.toLowerCase()) {
    throw new UserDeletionError(
      "El correo de confirmación no coincide con el usuario seleccionado.",
      400,
      "CONFIRM_EMAIL_MISMATCH"
    );
  }

  if (targetUser.role === "ADMIN") {
    const otherActiveAdmins = await prisma.user.count({
      where: {
        role: "ADMIN",
        deletedAt: null,
        id: { not: userId },
      },
    });
    if (otherActiveAdmins === 0) {
      throw new UserDeletionError(
        "No se puede eliminar al último administrador activo.",
        400,
        "LAST_ADMIN"
      );
    }
  }

  const now = new Date();

  const [activeOrPaidSubscription, upcomingPaidBookings, activePaidEntitlements] =
    await Promise.all([
      prisma.subscription.findFirst({
        where: {
          userId,
          OR: [
            { status: "ACTIVE" },
            { status: { in: ["TRIAL", "CANCELLED"] }, currentPeriodEnd: { gt: now } },
          ],
        },
        select: {
          id: true,
          status: true,
          currentPeriodEnd: true,
        },
      }),
      prisma.booking.count({
        where: {
          userId,
          status: "CONFIRMED",
          paymentStatus: "COMPLETED",
          scheduledAt: { gt: now },
        },
      }),
      prisma.entitlement.count({
        where: {
          userId,
          revoked: false,
          orderId: { not: null },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
    ]);

  if (activeOrPaidSubscription) {
    const until = activeOrPaidSubscription.currentPeriodEnd.toLocaleDateString("es-CO", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    const message =
      activeOrPaidSubscription.status === "ACTIVE"
        ? `Este usuario tiene una membresía activa vigente hasta ${until}. Cancela su renovación y permite que continúe hasta el fin del período pagado antes de eliminar la cuenta.`
        : `Este usuario tiene un período de membresía ya pagado vigente hasta ${until}. Debe poder continuar en el servicio hasta esa fecha antes de eliminar la cuenta.`;
    throw new UserDeletionError(message, 409, "ACTIVE_SUBSCRIPTION");
  }

  if (upcomingPaidBookings > 0) {
    throw new UserDeletionError(
      `Este usuario tiene ${upcomingPaidBookings} sesión(es) o evento(s) ya pagados y confirmados pendientes. Debe poder continuar hasta completarlos antes de eliminar la cuenta.`,
      409,
      "UPCOMING_PAID_BOOKINGS"
    );
  }

  if (activePaidEntitlements > 0 && !confirmRevokePaidAccess) {
    throw new UserDeletionError(
      `Este usuario tiene ${activePaidEntitlements} formación(es) o producto(s) ya pagados vigentes. Debe poder continuar en lo que pagó salvo confirmación explícita de cierre.`,
      409,
      "ACTIVE_PAID_ENTITLEMENTS"
    );
  }

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        deletedAt: now,
        deletedBy: actorId,
        deletionReason: reason,
        password: null,
        role: "USER",
      },
    });

    await tx.session.deleteMany({
      where: { userId },
    });

    await tx.verificationToken.deleteMany({
      where: { identifier: targetUser.email },
    });

    const revoked = await tx.entitlement.updateMany({
      where: { userId, revoked: false },
      data: {
        revoked: true,
        revokedAt: now,
        revokedReason: "user_deleted",
      },
    });

    const cancelledBookings = await tx.booking.updateMany({
      where: {
        userId,
        status: { in: ["PENDING", "PENDING_PAYMENT"] },
        OR: [{ scheduledAt: null }, { scheduledAt: { gte: now } }],
      },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        cancellationReason: "Usuario eliminado por administración",
      },
    });

    await tx.auditLog.create({
      data: {
        entityType: "user",
        entityId: userId,
        action: "user_delete",
        actorId,
        actorEmail,
        reason,
        before: {
          name: targetUser.name,
          email: targetUser.email,
          role: targetUser.role,
          deletedAt: null,
        },
        after: {
          deletedAt: now.toISOString(),
          role: "USER",
        },
        metadata: {
          targetEmail: targetUser.email,
          preservedOrders: targetUser._count.orders,
          preservedBookings: targetUser._count.bookings,
          preservedSubscriptions: targetUser._count.subscriptions,
          revokedEntitlements: revoked.count,
          cancelledPendingBookings: cancelledBookings.count,
          confirmRevokePaidAccess,
        },
      },
    });

    return {
      revokedEntitlements: revoked.count,
      cancelledPendingBookings: cancelledBookings.count,
    };
  });

  return {
    userId: targetUser.id,
    email: targetUser.email,
    deletedAt: now.toISOString(),
    preserved: {
      orders: targetUser._count.orders,
      bookings: targetUser._count.bookings,
      subscriptions: targetUser._count.subscriptions,
    },
    revokedEntitlements: txResult.revokedEntitlements,
    cancelledPendingBookings: txResult.cancelledPendingBookings,
  };
}
