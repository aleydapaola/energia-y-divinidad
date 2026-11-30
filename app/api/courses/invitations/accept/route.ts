import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { acceptCourseInvitation } from "@/lib/services/course-invitations";
import { InstallmentError } from "@/lib/services/installments";

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.token !== "string") {
    return NextResponse.json({ error: "Invitación inválida." }, { status: 400 });
  }
  try {
    return NextResponse.json(await acceptCourseInvitation(body.token, session.user.id), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof InstallmentError ? error.message : "No se pudo aceptar la invitación.",
      },
      { status: error instanceof InstallmentError ? error.status : 500 }
    );
  }
}
