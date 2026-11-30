import { prisma } from "@/lib/prisma";
import { listConfigurableCatalogItems } from "@/lib/services/installment-config";

import { AdminInstallmentsTabs } from "./AdminInstallmentsTabs";

export default async function AdminInstallmentsPage() {
  const [plans, catalogItems] = await Promise.all([
    prisma.installmentPlan.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        user: { select: { id: true, name: true, email: true, deletedAt: true } },
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    }),
    listConfigurableCatalogItems(),
  ]);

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
      status: item.status === "PENDING" && item.dueDate < new Date() ? "OVERDUE" : item.status,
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
          Configura cuotas por producto o formación y gestiona planes activos, confirmaciones y
          bajas respetando el período pagado
        </p>
      </div>

      <AdminInstallmentsTabs
        initialPlans={serialized}
        initialCatalogItems={catalogItems}
        stats={stats}
      />
    </div>
  );
}
