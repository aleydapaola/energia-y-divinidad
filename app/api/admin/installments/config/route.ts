import { NextRequest, NextResponse } from "next/server";

import { requireAdminSession } from "@/lib/admin-auth";
import {
  listConfigurableCatalogItems,
  saveInstallmentOfferConfig,
} from "@/lib/services/installment-config";

export async function GET() {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const items = await listConfigurableCatalogItems();
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[admin/installments/config] Error listando catálogo:", error);
    return NextResponse.json(
      { error: "No se pudo cargar el catálogo de productos y servicios" },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const saved = await saveInstallmentOfferConfig({
      itemType: body?.itemType,
      itemKey: body?.itemKey,
      enabled: body?.enabled,
      intervalDays: body?.intervalDays,
      graceDays: body?.graceDays,
      options: body?.options,
      actorId: session.user.id,
      actorEmail: session.user.email || "admin",
      itemTitle: typeof body?.itemTitle === "string" ? body.itemTitle.slice(0, 140) : undefined,
    });

    return NextResponse.json({ success: true, ...saved });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "No se pudo guardar la configuración de cuotas";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
