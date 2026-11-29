import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cancelInstallmentPlan, InstallmentError } from "@/lib/services/installments";

const cancelSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const currentUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, email: true, deletedAt: true },
  });

  if (!currentUser || currentUser.deletedAt) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const parsed = cancelSchema.safeParse(await request.json().catch(() => ({})));
  const reason = parsed.success ? parsed.data.reason : undefined;

  try {
    const { id } = await params;
    const plan = await cancelInstallmentPlan({
      planId: id,
      actorUserId: session.user.id,
      actorEmail: currentUser.email,
      isAdmin: currentUser.role === "ADMIN",
      reason,
    });

    return NextResponse.json({
      ok: true,
      message: plan.paidThroughAt
        ? `Plan dado de baja. Conservarás el acceso hasta el ${plan.paidThroughAt.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" })}.`
        : "Plan dado de baja.",
      planId: plan.id,
      status: plan.status,
      paidThroughAt: plan.paidThroughAt?.toISOString() ?? null,
    });
  } catch (error) {
    if (error instanceof InstallmentError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error cancelling installment plan:", error);
    return NextResponse.json(
      { error: "No se pudo dar de baja el plan de cuotas." },
      { status: 500 }
    );
  }
}
