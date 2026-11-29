import { prisma } from "@/lib/prisma";

import { AdminInstallmentsClient } from "./AdminInstallmentsClient";

export default async function AdminInstallmentsPage() {
  const plans = await prisma.installmentPlan.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      user: { select: { id: true, name: true, email: true, deletedAt: true } },
      installments: { orderBy: { installmentNumber: "asc" } },
    },
  });

  const serialized = plans.map((plan) => ({
    id: plan.id,
    userId: plan.userId,
    userName: plan.user.deletedAt
      ? `${plan.user.name || plan.user.email} (Eliminado)`
      : plan.user.name,
    userEmail: plan.user.email,
    itemName: plan.itemName,
    orderType: plan.orderType,
    currency: plan.currency,
    baseAmount: Number(plan.baseAmount),
    totalAmount: Number(plan.totalAmount),
    installmentAmount: Number(plan.installmentAmount),
    totalInstallments: plan.totalInstallments,
    paidInstallments: plan.paidInstallments,
    status: plan.status,
    paidThroughAt: plan.paidThroughAt?.toISOString() ?? null,
    cancelledAt: plan.cancelledAt?.toISOString() ?? null,
    cancellationReason: plan.cancellationReason,
    createdAt: plan.createdAt.toISOString(),
    installments: plan.installments.map((item) => ({
      id: item.id,
      installmentNumber: item.installmentNumber,
      amount: Number(item.amount),
      currency: item.currency,
      dueDate: item.dueDate.toISOString(),
      status: item.status,
      paidAt: item.paidAt?.toISOString() ?? null,
      orderId: item.orderId,
    })),
  }));

  const stats = {
    active: serialized.filter((p) => p.status === "ACTIVE").length,
    pastDue: serialized.filter((p) => p.status === "PAST_DUE").length,
    completed: serialized.filter((p) => p.status === "COMPLETED").length,
    cancelled: serialized.filter((p) => p.status === "CANCELLED").length,
  };

  return (
    <div className="space-y-6 min-w-0">
      <div>
        <h1 className="font-gazeta text-2xl sm:text-3xl text-[#654177]">Gestión de Cuotas</h1>
        <p className="text-sm sm:text-base text-gray-600 font-dm-sans mt-1">
          Seguimiento de planes de pago en cuotas, confirmaciones manuales y bajas respetando el
          período ya pagado
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Activos</p>
          <p className="text-2xl font-semibold text-blue-600">{stats.active}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Con Mora</p>
          <p className="text-2xl font-semibold text-amber-600">{stats.pastDue}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Completados</p>
          <p className="text-2xl font-semibold text-green-600">{stats.completed}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <p className="text-xs sm:text-sm text-gray-500 font-dm-sans">Dados de Baja</p>
          <p className="text-2xl font-semibold text-gray-600">{stats.cancelled}</p>
        </div>
      </div>

      <AdminInstallmentsClient initialPlans={serialized} />
    </div>
  );
}
