import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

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

    const { searchParams } = new URL(request.url);
    const role = searchParams.get("role");
    const status = searchParams.get("status") || "ACTIVE";
    const q = searchParams.get("q")?.trim() || "";
    const missingName = searchParams.get("missingName") === "true";
    const rawLimit = Number.parseInt(searchParams.get("limit") || "100", 10);
    const rawOffset = Number.parseInt(searchParams.get("offset") || "0", 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 100;
    const offset = Number.isFinite(rawOffset) ? Math.max(rawOffset, 0) : 0;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const andFilters: any[] = [];

    if (status === "DELETED") {
      andFilters.push({ deletedAt: { not: null } });
    } else if (status !== "ALL") {
      andFilters.push({ deletedAt: null });
    }

    if (role && role !== "ALL") {
      andFilters.push({ role });
    }

    if (missingName) {
      andFilters.push({
        OR: [{ name: null }, { name: "" }],
      });
    }

    if (q) {
      andFilters.push({
        OR: [
          { email: { contains: q, mode: "insensitive" } },
          { name: { contains: q, mode: "insensitive" } },
        ],
      });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const where: any = andFilters.length > 0 ? { AND: andFilters } : {};

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          image: true,
          role: true,
          deletedAt: true,
          createdAt: true,
          _count: {
            select: {
              orders: true,
              bookings: true,
              subscriptions: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
      prisma.user.count({ where }),
    ]);

    const userIds = users.map((user) => user.id);
    const activeSubscriptions =
      userIds.length > 0
        ? await prisma.subscription.findMany({
            where: {
              userId: { in: userIds },
              status: "ACTIVE",
            },
            select: {
              userId: true,
              membershipTierName: true,
            },
          })
        : [];

    const subscriptionMap = new Map(
      activeSubscriptions.map((subscription) => [
        subscription.userId,
        subscription.membershipTierName,
      ])
    );

    const usersWithMembership = users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      deletedAt: user.deletedAt?.toISOString() || null,
      createdAt: user.createdAt.toISOString(),
      ordersCount: user._count.orders,
      bookingsCount: user._count.bookings,
      subscriptionsCount: user._count.subscriptions,
      activeMembership: subscriptionMap.get(user.id) || null,
    }));

    return NextResponse.json({
      users: usersWithMembership,
      total,
      limit,
      offset,
    });
  } catch (error) {
    console.error("Error fetching users:", error);
    return NextResponse.json({ error: "Error al obtener usuarios" }, { status: 500 });
  }
}
