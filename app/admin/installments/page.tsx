import { prisma } from "@/lib/prisma";
import {
  listConfigurableCatalogItems,
  listCustomPlanCatalogItems,
} from "@/lib/services/installment-config";

import { AdminInstallmentsTabs } from "./AdminInstallmentsTabs";

export default async function AdminInstallmentsPage({
  searchParams,
}: {
  searchParams?: Promise<{
    tab?: string;
    item?: string;
    courseId?: string;
    userId?: string;
  }>;
}) {
  const resolvedParams = searchParams ? await searchParams : {};
  const [plans, catalogItems, customPlanCatalogItems, users] = await Promise.all([
    prisma.installmentPlan.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        user: { select: { id: true, name: true, email: true, deletedAt: true } },
        installments: { orderBy: { installmentNumber: "asc" } },
      },
    }),
    listConfigurableCatalogItems(),
    listCustomPlanCatalogItems(),
    prisma.user.findMany({
      where: { deletedAt: null },
      orderBy: [{ name: "asc" }, { email: "asc" }],
      take: 500,
      select: { id: true, name: true, email: true },
    }),
  ]);

  const now = new Date();
  const serialized = plans.map((plan) => {
    const meta =
      plan.metadata && typeof plan.metadata === "object"
        ? (plan.metadata as Record<string, unknown>)
        : {};
    return {
      id: plan.id,
      userId: plan.userId,
      userName: plan.user.deletedAt
        ? `${plan.user.name || plan.user.email} (Eliminado)`
        : plan.user.name,
      userEmail: plan.user.email,
      itemId: plan.itemId,
      itemName: plan.itemName,
      orderType: plan.orderType,
      currency: plan.currency,
      baseAmount: Number(plan.baseAmount),
      totalAmount: Number(plan.totalAmount),
      installmentAmount: Number(plan.installmentAmount),
      totalInstallments: plan.totalInstallments,
      paidInstallments: plan.paidInstallments,
      status: plan.status,
      personalized: Boolean(plan.personalized || meta.personalized),
      courseAgreement: plan.personalized,
      notes: typeof meta.notes === "string" ? meta.notes : null,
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
        status: item.status === "PENDING" && item.dueDate < now ? "OVERDUE" : item.status,
        paidAt: item.paidAt?.toISOString() ?? null,
        orderId: item.orderId,
      })),
    };
  });

  return (
    <div className="space-y-6 min-w-0">
      <div>
        <h1 className="font-gazeta text-2xl sm:text-3xl text-[#654177]">Gestión de Cuotas</h1>
        <p className="text-sm sm:text-base text-gray-600 font-dm-sans mt-1">
          Configura cuotas flexibles por producto o formación y crea planes personalizados por
          usuario respetando el período pagado
        </p>
      </div>

      <AdminInstallmentsTabs
        initialPlans={serialized}
        initialCatalogItems={catalogItems}
        customPlanCatalogItems={customPlanCatalogItems}
        users={users}
        initialTab={resolvedParams.tab === "config" ? "config" : "plans"}
        initialConfigItemKey={resolvedParams.item}
        initialCourseId={resolvedParams.courseId}
        initialUserId={resolvedParams.userId}
      />
    </div>
  );
}
