import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminSession } from "@/lib/admin-auth";
import { InstallmentError, markInstallmentPaidManually } from "@/lib/services/installments";

const bodySchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  const reason = parsed.success ? parsed.data.reason : undefined;

  try {
    const { id } = await params;
    const plan = await markInstallmentPaidManually({
      installmentId: id,
      actorId: session.user.id,
      actorEmail: session.user.email,
      reason,
    });

    return NextResponse.json({
      ok: true,
      message: "Cuota marcada como pagada correctamente.",
      planId: plan?.id ?? null,
      status: plan?.status ?? null,
      paidInstallments: plan?.paidInstallments ?? null,
    });
  } catch (error) {
    if (error instanceof InstallmentError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error marking installment paid:", error);
    return NextResponse.json({ error: "No se pudo confirmar la cuota." }, { status: 500 });
  }
}
