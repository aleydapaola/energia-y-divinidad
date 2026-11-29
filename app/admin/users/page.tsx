import { prisma } from "@/lib/prisma";

import { AdminUsersList } from "./AdminUsersList";

export default async function AdminUsersPage() {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const [
    users,
    totalUsers,
    adminsCount,
    missingNameCount,
    deletedCount,
    recentSignups,
    activeMembersCount,
  ] = await Promise.all([
    prisma.user.findMany({
      where: { deletedAt: null },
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
      take: 100,
    }),
    prisma.user.count({ where: { deletedAt: null } }),
    prisma.user.count({ where: { role: "ADMIN", deletedAt: null } }),
    prisma.user.count({
      where: {
        deletedAt: null,
        OR: [{ name: null }, { name: "" }],
      },
    }),
    prisma.user.count({ where: { deletedAt: { not: null } } }),
    prisma.user.count({ where: { deletedAt: null, createdAt: { gte: sevenDaysAgo } } }),
    prisma.subscription.count({ where: { status: "ACTIVE" } }),
  ]);

  const userIds = users.map((u) => u.id);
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

  const subscriptionMap = new Map(activeSubscriptions.map((s) => [s.userId, s.membershipTierName]));

  const serializedUsers = users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    image: u.image,
    role: u.role,
    deletedAt: u.deletedAt?.toISOString() || null,
    createdAt: u.createdAt.toISOString(),
    ordersCount: u._count.orders,
    bookingsCount: u._count.bookings,
    subscriptionsCount: u._count.subscriptions,
    activeMembership: subscriptionMap.get(u.id) || null,
  }));

  return (
    <div className="space-y-6 min-w-0">
      <div>
        <h1 className="font-gazeta text-2xl sm:text-3xl text-[#654177]">Gestión de Usuarios</h1>
        <p className="text-sm sm:text-base text-gray-600 font-dm-sans mt-1">
          Administra los usuarios registrados, sus nombres, roles y bajas seguras
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Usuarios Activos</p>
          <p className="text-2xl font-semibold text-[#654177]">{totalUsers}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Sin Nombre</p>
          <p className="text-2xl font-semibold text-amber-600">{missingNameCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Administradores</p>
          <p className="text-2xl font-semibold text-blue-600">{adminsCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Con Membresía</p>
          <p className="text-2xl font-semibold text-green-600">{activeMembersCount}</p>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Nuevos (7 días)</p>
          <p className="text-2xl font-semibold text-[#8A4BAF]">{recentSignups}</p>
        </div>
      </div>

      <AdminUsersList
        initialUsers={serializedUsers}
        initialTotal={totalUsers}
        initialMissingNameCount={missingNameCount}
        initialDeletedCount={deletedCount}
      />
    </div>
  );
}
