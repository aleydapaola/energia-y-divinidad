import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminSession } from "@/lib/admin-auth";
import { saveCourseAgreement } from "@/lib/services/course-agreements";
import { InstallmentError } from "@/lib/services/installments";

const inputSchema = z.object({
  userId: z.string().min(1),
  courseId: z.string().min(1),
  currency: z.enum(["USD", "COP"]),
  total: z.string(),
  installments: z.array(z.object({ amount: z.string(), dueDate: z.string() })),
  planId: z.string().optional(),
  revision: z.number().int().nonnegative().optional(),
});

export async function POST(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Revisa los datos del acuerdo." }, { status: 400 });
  }
  try {
    const plan = await saveCourseAgreement(parsed.data, session.user);
    return NextResponse.json({ id: plan.id, revision: plan.revision });
  } catch (error) {
    if (error instanceof InstallmentError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
      return NextResponse.json(
        { error: "Este alumno ya tiene un acuerdo para esta formación." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "No se pudo guardar el acuerdo." }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const courseId = request.nextUrl.searchParams.get("courseId");
  if (!courseId) {
    return NextResponse.json({ error: "Selecciona una formación." }, { status: 400 });
  }
  const { prisma } = await import("@/lib/prisma");
  const [students, plans, enrollments] = await Promise.all([
    prisma.user.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
    prisma.installmentPlan.findMany({
      where: { personalized: true, itemId: courseId, orderType: "COURSE" },
      include: { installments: { orderBy: { installmentNumber: "asc" } } },
    }),
    prisma.courseEnrollment.findMany({ where: { courseId } }),
  ]);
  const history = await prisma.auditLog.findMany({
    where: { entityType: "installment_plan", entityId: { in: plans.map((plan) => plan.id) } },
    select: { id: true, entityId: true, action: true, createdAt: true, reason: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return NextResponse.json(
    { students, plans, enrollments, history },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const session = await requireAdminSession();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const parsed = z
    .object({ userId: z.string().min(1), courseId: z.string().min(1), suspended: z.boolean() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }
  const { prisma } = await import("@/lib/prisma");
  const { userId, courseId, suspended } = parsed.data;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId + ":" + courseId}, 0))`;
    const before = await tx.courseEnrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    const after = await tx.courseEnrollment.upsert({
      where: { userId_courseId: { userId, courseId } },
      create: { userId, courseId, suspendedAt: suspended ? new Date() : null },
      update: { suspendedAt: suspended ? new Date() : null },
    });
    await tx.auditLog.create({
      data: {
        actorId: session.user.id,
        actorEmail: session.user.email,
        entityType: "course_enrollment",
        entityId: after.id,
        action: suspended ? "suspend" : "restore",
        before: { suspended: Boolean(before?.suspendedAt) },
        after: { suspended },
      },
    });
  });
  return NextResponse.json({ success: true });
}
