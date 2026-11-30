import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminSession } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { createCourseInvitation } from "@/lib/services/course-invitations";
import { InstallmentError } from "@/lib/services/installments";

export async function GET(request: NextRequest) {
  if (!(await requireAdminSession())) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const invitations = await prisma.courseInvitation.findMany({
    where: { courseId: request.nextUrl.searchParams.get("courseId") ?? "" },
    select: { id: true, email: true, expiresAt: true, revokedAt: true, acceptedAt: true },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ invitations }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function POST(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const parsed = z
    .object({ courseId: z.string().min(1), email: z.string().email().max(254) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Revisa el correo y la formación." }, { status: 400 });
  }
  try {
    const invitation = await createCourseInvitation(
      parsed.data.courseId,
      parsed.data.email,
      session.user
    );
    return NextResponse.json(
      {
        id: invitation.id,
        path: `/academia/invitacion/${invitation.token}`,
        expiresAt: invitation.expiresAt,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof InstallmentError ? error.message : "No se pudo crear la invitación.",
      },
      { status: error instanceof InstallmentError ? error.status : 500 }
    );
  }
}
export async function DELETE(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const result = await prisma.$transaction(async (tx) => {
    const changed = await tx.courseInvitation.updateMany({
      where: { id, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (changed.count) {
      await tx.auditLog.create({
        data: {
          actorId: session.user.id,
          actorEmail: session.user.email,
          entityType: "course_invitation",
          entityId: id,
          action: "revoke",
        },
      });
    }
    return changed;
  });
  return NextResponse.json({ revoked: result.count === 1 }, { status: result.count ? 200 : 409 });
}
