import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminSession } from "@/lib/admin-auth";
import { CampaignAlarmUnavailable } from "@/lib/campaign-alarm";
import { resolveCampaignSchedule } from "@/lib/campaign-schedule";
import { getCampaignDetail } from "@/lib/services/campaign-history";
import { CampaignScheduleConflict, changeCampaignSchedule } from "@/lib/services/campaign-schedule";

const revision = z.number().int().nonnegative();
const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), revision }),
  z.object({
    action: z.literal("reschedule"),
    revision,
    schedule: z.object({ localDateTime: z.string().max(16), timeZone: z.string().max(100) }),
  }),
]);

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await requireAdminSession())) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const { id } = await context.params;
  if (!id || id.length > 100) {
    return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 });
  }
  const detail = await getCampaignDetail(id);
  if (!detail) {
    return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 });
  }
  return NextResponse.json(detail);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await requireAdminSession())) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const parsed = commandSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "La solicitud de programación no es válida." },
      { status: 400 }
    );
  }
  const { id } = await context.params;
  const action = parsed.data;
  const status = action.action === "cancel" ? "CANCELLED" : "SCHEDULED";
  try {
    const change =
      action.action === "cancel"
        ? action
        : { action: action.action, schedule: resolveCampaignSchedule(action.schedule) };
    await changeCampaignSchedule(id, action.revision, change);
    return NextResponse.json({ ok: true, status });
  } catch (error) {
    if (error instanceof CampaignAlarmUnavailable) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo actualizar la programación." },
      { status: error instanceof CampaignScheduleConflict ? 409 : 400 }
    );
  }
}
