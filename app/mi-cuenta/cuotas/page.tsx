import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

import { UserInstallmentsClient } from "./UserInstallmentsClient";

export default async function UserInstallmentsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/auth/signin?callbackUrl=/mi-cuenta/cuotas");
  }

  const plans = await prisma.installmentPlan.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: {
      installments: {
        include: { order: { select: { paymentStatus: true, paymentMethod: true } } },
        orderBy: { installmentNumber: "asc" },
      },
    },
  });

  const serialized = plans.map((plan) => ({
    id: plan.id,
    personalized: plan.personalized,
    itemName: plan.itemName,
    currency: plan.currency,
    totalAmount: Number(plan.totalAmount),
    installmentAmount: Number(plan.installmentAmount),
    totalInstallments: plan.totalInstallments,
    paidInstallments: plan.paidInstallments,
    intervalDays: plan.intervalDays,
    status: plan.status,
    paidThroughAt: plan.paidThroughAt?.toISOString() ?? null,
    cancelledAt: plan.cancelledAt?.toISOString() ?? null,
    createdAt: plan.createdAt.toISOString(),
    installments: plan.installments.map((item) => ({
      id: item.id,
      paymentStatus: item.order?.paymentStatus ?? null,
      paymentMethod: item.order?.paymentMethod ?? null,
      installmentNumber: item.installmentNumber,
      amount: Number(item.amount),
      currency: item.currency,
      dueDate: item.dueDate.toISOString(),
      status: item.status === "PENDING" && item.dueDate < new Date() ? "OVERDUE" : item.status,
      paidAt: item.paidAt?.toISOString() ?? null,
    })),
  }));

  return (
    <div className="space-y-6 min-w-0">
      <div>
        <h1 className="font-gazeta text-2xl sm:text-3xl text-[#654177]">Mis Cuotas</h1>
        <p className="text-sm sm:text-base text-gray-600 font-dm-sans mt-1">
          Consulta y paga tus cuotas pendientes. Si decides darte de baja de un plan, conservarás el
          acceso hasta el final del período que ya hayas pagado.
        </p>
      </div>

      <UserInstallmentsClient initialPlans={serialized} />
    </div>
  );
}
