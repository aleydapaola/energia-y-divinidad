import { NextRequest, NextResponse } from "next/server";

import { requireAdminSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");

  const validStatuses = ["ACTIVE", "COMPLETED", "PAST_DUE", "CANCELLED"] as const;
  const statusFilter =
    status && (validStatuses as readonly string[]).includes(status)
      ? (status as (typeof validStatuses)[number])
      : undefined;

  const plans = await prisma.installmentPlan.findMany({
    where: statusFilter ? { status: statusFilter } : undefined,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      user: { select: { id: true, name: true, email: true, deletedAt: true } },
      installments: { orderBy: { installmentNumber: "asc" } },
    },
  });

  return NextResponse.json({
    plans: plans.map((plan) => ({
      id: plan.id,
      userId: plan.userId,
      userName: plan.user.deletedAt
        ? `${plan.user.name || plan.user.email} (Eliminado)`
        : plan.user.name,
      userEmail: plan.user.email,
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
        installmentNumber: item.installmentNumber,
        amount: Number(item.amount),
        currency: item.currency,
        dueDate: item.dueDate.toISOString(),
        status: item.status === "PENDING" && item.dueDate < new Date() ? "OVERDUE" : item.status,
        paidAt: item.paidAt?.toISOString() ?? null,
        orderId: item.orderId,
      })),
    })),
  });
}
