import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { applyRateLimit } from "@/lib/rate-limit";
import { initiateInstallmentCheckout, InstallmentError } from "@/lib/services/installments";

const bodySchema = z.object({
  method: z.enum(["breb", "paypal", "other"]),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const limited = applyRateLimit(request, { maxRequests: 10, windowMs: 60000 });
  if (limited) {
    return limited;
  }

  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Selecciona PayPal o Bre-B, o solicita otro medio." },
      { status: 400 }
    );
  }

  try {
    const { id } = await params;
    const result = await initiateInstallmentCheckout({
      installmentId: id,
      userId: session.user.id,
      method: parsed.data.method,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof InstallmentError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("Error initiating installment checkout:", error);
    return NextResponse.json({ error: "No se pudo iniciar el pago de la cuota." }, { status: 500 });
  }
}
