import { NextRequest, NextResponse } from "next/server";

import { requireAdminSession } from "@/lib/admin-auth";
import { reconcileInstallment } from "@/lib/services/installment-reconciliation";
import { InstallmentError } from "@/lib/services/installments";

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  try {
    return NextResponse.json(await reconcileInstallment((await params).id, session.user));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof InstallmentError ? error.message : "No se pudo conciliar el intento.",
      },
      { status: error instanceof InstallmentError ? error.status : 500 }
    );
  }
}
