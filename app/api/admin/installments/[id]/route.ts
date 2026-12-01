import { NextRequest, NextResponse } from "next/server";

import { requireAdminSession } from "@/lib/admin-auth";
import { InstallmentError, updatePlanPendingInstallments } from "@/lib/services/installments";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Cuerpo de solicitud inválido." }, { status: 400 });
  }

  const { id } = await params;
  const rec = body as Record<string, unknown>;

  try {
    const plan = await updatePlanPendingInstallments({
      planId: id,
      installments: rec.installments,
      agreedTotal: rec.agreedTotal,
      notes: rec.notes,
      actorId: session.user.id,
      actorEmail: session.user.email || "admin",
    });

    const meta =
      plan.metadata && typeof plan.metadata === "object"
        ? (plan.metadata as Record<string, unknown>)
        : {};

    return NextResponse.json({
      ok: true,
      plan: {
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
          status: item.status === "PENDING" && item.dueDate < new Date() ? "OVERDUE" : item.status,
          paidAt: item.paidAt?.toISOString() ?? null,
          orderId: item.orderId,
        })),
      },
    });
  } catch (error) {
    if (error instanceof InstallmentError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "No se pudieron actualizar las cuotas pendientes.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
