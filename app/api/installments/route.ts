import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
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

  return NextResponse.json(
    {
      plans: plans.map((plan) => ({
        id: plan.id,
        personalized: plan.personalized,
        orderType: plan.orderType,
        itemId: plan.itemId,
        itemName: plan.itemName,
        currency: plan.currency,
        baseAmount: Number(plan.baseAmount),
        totalAmount: Number(plan.totalAmount),
        installmentAmount: Number(plan.installmentAmount),
        totalInstallments: plan.totalInstallments,
        paidInstallments: plan.paidInstallments,
        intervalDays: plan.intervalDays,
        graceDays: plan.graceDays,
        status: plan.status,
        paidThroughAt: plan.paidThroughAt?.toISOString() ?? null,
        cancelledAt: plan.cancelledAt?.toISOString() ?? null,
        cancellationReason: plan.cancellationReason,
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
          orderId: item.orderId,
        })),
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
