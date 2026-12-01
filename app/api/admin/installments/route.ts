import { NextRequest, NextResponse } from "next/server";

import { requireAdminSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { createCustomInstallmentPlan, InstallmentError } from "@/lib/services/installments";

function serializePlan(plan: {
  id: string;
  userId: string;
  orderType: string;
  itemId: string;
  itemName: string;
  currency: string;
  baseAmount: unknown;
  totalAmount: unknown;
  installmentAmount: unknown;
  totalInstallments: number;
  paidInstallments: number;
  intervalDays: number;
  graceDays: number;
  status: string;
  personalized?: boolean;
  paidThroughAt: Date | null;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  metadata: unknown;
  createdAt: Date;
  user: { id: string; name: string | null; email: string; deletedAt: Date | null };
  installments: {
    id: string;
    installmentNumber: number;
    amount: unknown;
    currency: string;
    dueDate: Date;
    status: string;
    paidAt: Date | null;
    orderId: string | null;
  }[];
}) {
  const now = new Date();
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
    personalized: Boolean(plan.personalized || meta.personalized),
    courseAgreement: Boolean(plan.personalized),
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
}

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
    plans: plans.map(serializePlan),
  });
}

export async function POST(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Cuerpo de solicitud inválido." }, { status: 400 });
  }

  const rec = body as Record<string, unknown>;

  try {
    const plan = await createCustomInstallmentPlan({
      userId: typeof rec.userId === "string" ? rec.userId : "",
      itemType: rec.itemType,
      itemKey: rec.itemKey,
      currency: rec.currency,
      agreedTotal: rec.agreedTotal,
      graceDays: rec.graceDays,
      notes: rec.notes,
      grantCourseAccess: rec.grantCourseAccess,
      installments: rec.installments,
      actorId: session.user.id,
      actorEmail: session.user.email || "admin",
    });

    return NextResponse.json({ ok: true, plan: serializePlan(plan) }, { status: 201 });
  } catch (error) {
    if (error instanceof InstallmentError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    const message = error instanceof Error ? error.message : "No se pudo crear el plan de cuotas.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
