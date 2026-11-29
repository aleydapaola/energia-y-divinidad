import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteUserSafely, UserDeletionError } from "@/lib/services/user-deletion";
import { isValidUserName, normalizeUserName, USER_NAME_ERROR } from "@/lib/user-names";

const updateUserNameSchema = z.object({
  name: z.string(),
  reason: z.string().trim().max(300).optional(),
});

const deleteUserSchema = z.object({
  confirmEmail: z.string().trim().min(1),
  reason: z.string().trim().min(3).max(500),
  confirmRevokePaidAccess: z.boolean().optional(),
});

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    // Verificar rol de admin activo
    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, deletedAt: true },
    });

    if (currentUser?.role !== "ADMIN" || currentUser.deletedAt) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        role: true,
        emailVerified: true,
        deletedAt: true,
        deletionReason: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            orders: true,
            bookings: true,
            subscriptions: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }

    // Get recent orders
    const recentOrders = await prisma.order.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        orderNumber: true,
        orderType: true,
        amount: true,
        currency: true,
        paymentStatus: true,
        createdAt: true,
      },
    });

    // Get recent bookings
    const recentBookings = await prisma.booking.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        resourceName: true,
        bookingType: true,
        status: true,
        scheduledAt: true,
        createdAt: true,
      },
    });

    // Get active subscription
    const activeSubscription = await prisma.subscription.findFirst({
      where: {
        userId: id,
        status: "ACTIVE",
      },
      select: {
        id: true,
        membershipTierName: true,
        status: true,
        billingInterval: true,
        amount: true,
        currency: true,
        currentPeriodStart: true,
        currentPeriodEnd: true,
        createdAt: true,
      },
    });

    // Get audit logs related to this user
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        entityType: "user",
        entityId: id,
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    const serialized = {
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      emailVerified: user.emailVerified?.toISOString() || null,
      deletedAt: user.deletedAt?.toISOString() || null,
      deletionReason: user.deletionReason || null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      stats: {
        ordersCount: user._count.orders,
        bookingsCount: user._count.bookings,
        subscriptionsCount: user._count.subscriptions,
      },
      activeSubscription: activeSubscription
        ? {
            id: activeSubscription.id,
            membershipTierName: activeSubscription.membershipTierName,
            status: activeSubscription.status,
            billingInterval: activeSubscription.billingInterval,
            amount: Number(activeSubscription.amount),
            currency: activeSubscription.currency,
            currentPeriodStart: activeSubscription.currentPeriodStart.toISOString(),
            currentPeriodEnd: activeSubscription.currentPeriodEnd.toISOString(),
            createdAt: activeSubscription.createdAt.toISOString(),
          }
        : null,
      recentOrders: recentOrders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        orderType: o.orderType,
        amount: Number(o.amount),
        currency: o.currency,
        paymentStatus: o.paymentStatus,
        createdAt: o.createdAt.toISOString(),
      })),
      recentBookings: recentBookings.map((b) => ({
        id: b.id,
        resourceName: b.resourceName,
        bookingType: b.bookingType,
        status: b.status,
        scheduledAt: b.scheduledAt?.toISOString() || null,
        createdAt: b.createdAt.toISOString(),
      })),
      auditLogs: auditLogs.map((log) => ({
        id: log.id,
        action: log.action,
        actorEmail: log.actorEmail,
        reason: log.reason,
        createdAt: log.createdAt.toISOString(),
      })),
    };

    return NextResponse.json(serialized);
  } catch (error) {
    console.error("Error fetching user:", error);
    return NextResponse.json({ error: "Error al obtener usuario" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, email: true, deletedAt: true },
    });

    if (currentUser?.role !== "ADMIN" || currentUser.deletedAt) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const parsed = updateUserNameSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success || !isValidUserName(parsed.data.name)) {
      return NextResponse.json({ error: USER_NAME_ERROR }, { status: 400 });
    }

    const normalizedName = normalizeUserName(parsed.data.name);
    const reason = parsed.data.reason || undefined;

    const targetUser = await prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, role: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }

    const previousName = targetUser.name ? normalizeUserName(targetUser.name) : null;
    if (previousName === normalizedName) {
      return NextResponse.json({
        message: "El nombre ya estaba actualizado",
        unchanged: true,
        user: {
          id: targetUser.id,
          name: targetUser.name,
          email: targetUser.email,
          role: targetUser.role,
        },
      });
    }

    const [updatedUser] = await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: { name: normalizedName },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          updatedAt: true,
        },
      }),
      prisma.auditLog.create({
        data: {
          entityType: "user",
          entityId: id,
          action: "profile_update",
          actorId: session.user.id,
          actorEmail: currentUser.email || session.user.email || "unknown",
          before: { name: targetUser.name },
          after: { name: normalizedName },
          reason:
            reason ||
            (previousName
              ? `Nombre actualizado de "${previousName}" a "${normalizedName}"`
              : `Nombre completado: "${normalizedName}"`),
          metadata: {
            previousName: targetUser.name,
            newName: normalizedName,
            targetEmail: targetUser.email,
          },
        },
      }),
    ]);

    return NextResponse.json({
      message: "Nombre actualizado correctamente",
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        updatedAt: updatedUser.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error updating user name:", error);
    return NextResponse.json(
      { error: "Error al actualizar el nombre del usuario" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    const { id } = await params;

    if (!session?.user?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true, email: true, deletedAt: true },
    });

    if (currentUser?.role !== "ADMIN" || currentUser.deletedAt) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const parsed = deleteUserSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Debes confirmar el correo del usuario y escribir un motivo (mín. 3 caracteres).",
        },
        { status: 400 }
      );
    }

    const result = await deleteUserSafely({
      userId: id,
      actorId: session.user.id,
      actorEmail: currentUser.email || session.user.email || "unknown",
      confirmEmail: parsed.data.confirmEmail,
      reason: parsed.data.reason,
      confirmRevokePaidAccess: parsed.data.confirmRevokePaidAccess,
    });

    return NextResponse.json({
      ok: true,
      message: "Usuario eliminado. Se conservaron sus pedidos, reservas y membresías.",
      ...result,
    });
  } catch (error) {
    if (error instanceof UserDeletionError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error deleting user:", error);
    return NextResponse.json({ error: "Error al eliminar el usuario" }, { status: 500 });
  }
}
