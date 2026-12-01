import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { client } from "@/sanity/lib/client";

import { InstallmentError } from "./installment-error";

type AgreementInput = {
  userId: string;
  courseId: string;
  currency: "USD" | "COP";
  total: string;
  installments: { amount: string; dueDate: string }[];
  planId?: string;
  revision?: number;
  notes?: string;
  graceDays?: number;
  grantCourseAccess?: boolean;
  catalogPrice?: number;
  resolveCourse?: (
    courseId: string
  ) => Promise<{ title: string; priceCOP?: number; priceUSD?: number } | null>;
};

export function agreementMoney(value: string, currency: "USD" | "COP") {
  const pattern = currency === "COP" ? /^\d{1,8}$/ : /^\d{1,8}(\.\d{1,2})?$/;
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new InstallmentError("Importe inválido para la moneda seleccionada.");
  }
  const amount = new Prisma.Decimal(value);
  if (amount.lte(0) || amount.gt("99999999.99")) {
    throw new InstallmentError("El importe debe ser positivo y estar dentro del límite admitido.");
  }
  return amount;
}

export function agreementSchedule(input: AgreementInput, paid: Prisma.Decimal) {
  if (!["USD", "COP"].includes(input.currency) || !Array.isArray(input.installments)) {
    throw new InstallmentError("Moneda o calendario inválido.");
  }
  const total = agreementMoney(input.total, input.currency);
  const rows = input.installments.map((row) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.dueDate)) {
      throw new InstallmentError("Indica una fecha válida para cada cuota.");
    }
    // Business dates end in America/Bogota (UTC-5, no daylight saving).
    const dueDate = new Date(`${row.dueDate}T23:59:59.999-05:00`);
    const calendarDate = new Date(`${row.dueDate}T00:00:00Z`);
    if (
      !Number.isFinite(dueDate.getTime()) ||
      calendarDate.toISOString().slice(0, 10) !== row.dueDate
    ) {
      throw new InstallmentError("Fecha de vencimiento inválida.");
    }
    return { amount: agreementMoney(row.amount, input.currency), dueDate };
  });
  const sum = rows.reduce((amount, row) => amount.plus(row.amount), paid);
  if (!sum.equals(total)) {
    throw new InstallmentError(
      "Las cuotas pendientes más lo abonado deben coincidir con el total acordado."
    );
  }
  return { total, rows };
}

export async function saveCourseAgreement(
  input: AgreementInput,
  actor: { id: string; email: string }
) {
  const course = input.resolveCourse
    ? await input.resolveCourse(input.courseId)
    : await client.withConfig({ useCdn: false }).fetch<{
        title: string;
        priceCOP?: number;
        priceUSD?: number;
      } | null>(
        `*[_type == "course" && _id == $id][0]{
          title,
          "priceCOP": coalesce(pricing.price, price, 0),
          "priceUSD": coalesce(pricing.priceUSD, priceUSD, 0)
        }`,
        { id: input.courseId }
      );
  if (!course) {
    throw new InstallmentError("Formación no encontrada.", 404);
  }
  const resolvedCatalogPrice =
    typeof input.catalogPrice === "number" &&
    Number.isFinite(input.catalogPrice) &&
    input.catalogPrice >= 0
      ? input.catalogPrice
      : Number(input.currency === "COP" ? (course.priceCOP ?? 0) : (course.priceUSD ?? 0));
  const safeCatalogPrice =
    Number.isFinite(resolvedCatalogPrice) && resolvedCatalogPrice >= 0 ? resolvedCatalogPrice : 0;
  const trimmedNotes =
    typeof input.notes === "string" ? input.notes.trim().slice(0, 300) : undefined;
  return prisma.$transaction(async (tx) => {
    // Serialize agreement creation, editing and payment reservation for this pair.
    if (tx.$executeRaw) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.userId + ":" + input.courseId}, 0))`;
    }
    const user = await tx.user.findUnique({ where: { id: input.userId } });
    if (!user || user.deletedAt) {
      throw new InstallmentError("Alumno no disponible.", 404);
    }
    const before = input.planId
      ? await tx.installmentPlan.findUnique({
          where: { id: input.planId },
          include: { installments: { include: { order: true } } },
        })
      : null;
    if (
      input.planId &&
      (!before ||
        !before.personalized ||
        before.userId !== input.userId ||
        before.itemId !== input.courseId ||
        before.revision !== input.revision ||
        before.currency !== input.currency ||
        before.status === "CANCELLED")
    ) {
      throw new InstallmentError("El acuerdo ha cambiado. Actualiza la página.", 409);
    }
    if (before?.installments.some((row) => row.status !== "PAID" && row.orderId)) {
      throw new InstallmentError(
        "Hay operaciones de pago que deben conciliarse antes de modificar el acuerdo.",
        409
      );
    }
    if (!before) {
      const [existingPlan, existingOrder] = await Promise.all([
        tx.installmentPlan.findFirst({
          where: {
            userId: input.userId,
            itemId: input.courseId,
            orderType: "COURSE",
            status: { not: "CANCELLED" },
          },
          select: { id: true },
        }),
        tx.order.findFirst({
          where: {
            orderType: "COURSE",
            AND: [{ OR: [{ userId: input.userId }, { guestEmail: user.email }] }],
            paymentStatus: { in: ["PENDING", "PROCESSING", "COMPLETED"] },
            OR: [
              { itemId: input.courseId },
              { metadata: { path: ["courseIds"], array_contains: [input.courseId] } },
            ],
          },
          select: { id: true },
        }),
      ]);
      if (existingPlan || existingOrder) {
        throw new InstallmentError(
          "Existe una compra o plan anterior. Concílialo antes de crear otro acuerdo para esta formación.",
          409
        );
      }
    }
    const paidRows = before?.installments.filter((row) => row.status === "PAID") ?? [];
    const paid = paidRows.reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
    const { total, rows } = agreementSchedule(input, paid);
    const nextNumber = Math.max(
      0,
      ...(before?.installments.map((row) => row.installmentNumber) ?? [])
    );
    if (before) {
      await tx.installment.updateMany({
        where: { planId: before.id, status: { in: ["PENDING", "OVERDUE"] } },
        data: { status: "CANCELLED" },
      });
    }
    const existingMeta =
      before?.metadata && typeof before.metadata === "object"
        ? (before.metadata as Record<string, unknown>)
        : {};
    let nextNotes = "";
    if (trimmedNotes !== undefined) {
      nextNotes = trimmedNotes;
    } else if (typeof existingMeta.notes === "string") {
      nextNotes = existingMeta.notes;
    }

    let firstAmount = new Prisma.Decimal(0);
    if (paidRows.length > 0) {
      firstAmount = new Prisma.Decimal(paidRows[0].amount);
    } else if (rows.length > 0) {
      firstAmount = rows[0].amount;
    }
    const earliestPendingDueDate = rows.length
      ? [...rows].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0].dueDate
      : null;

    let entitlementId: string | null = before?.entitlementId ?? null;
    if (!before && input.grantCourseAccess) {
      if (tx.courseEnrollment?.upsert) {
        await tx.courseEnrollment.upsert({
          where: { userId_courseId: { userId: input.userId, courseId: input.courseId } },
          create: { userId: input.userId, courseId: input.courseId },
          update: { suspendedAt: null },
        });
      }
      const existingEntitlement = await tx.entitlement.findFirst({
        where: { userId: input.userId, type: "COURSE", resourceId: input.courseId },
      });
      if (existingEntitlement) {
        entitlementId = existingEntitlement.id;
        if (existingEntitlement.revoked || existingEntitlement.expiresAt !== null) {
          await tx.entitlement.update({
            where: { id: existingEntitlement.id },
            data: {
              revoked: false,
              revokedAt: null,
              revokedReason: null,
              expiresAt: null,
            },
          });
        }
      } else {
        const createdEntitlement = await tx.entitlement.create({
          data: {
            userId: input.userId,
            type: "COURSE",
            resourceId: input.courseId,
            resourceName: course.title,
            expiresAt: null,
          },
          select: { id: true },
        });
        entitlementId = createdEntitlement.id;
      }
      if (tx.courseProgress?.upsert) {
        await tx.courseProgress.upsert({
          where: { userId_courseId: { userId: input.userId, courseId: input.courseId } },
          create: { userId: input.userId, courseId: input.courseId },
          update: {},
        });
      }
    }

    const nextMetadata = {
      ...existingMeta,
      personalized: true,
      itemType: "course",
      ...(nextNotes ? { notes: nextNotes } : {}),
      ...(before ? { updatedBy: actor.email } : { createdBy: actor.email }),
    } as Prisma.InputJsonValue;

    const data = {
      totalAmount: total,
      installmentAmount: firstAmount,
      totalInstallments: paidRows.length + rows.length,
      paidInstallments: paidRows.length,
      paidThroughAt:
        rows.length > 0 && paidRows.length > 0
          ? earliestPendingDueDate
          : (before?.paidThroughAt ?? null),
      revision: (before?.revision ?? -1) + 1,
      status: rows.length ? ("ACTIVE" as const) : ("COMPLETED" as const),
      metadata: nextMetadata,
      installments: {
        create: rows.map((row, index) => ({
          ...row,
          installmentNumber: nextNumber + index + 1,
          currency: input.currency,
        })),
      },
    };
    const planInclude = {
      user: { select: { id: true, name: true, email: true, deletedAt: true } },
      installments: { orderBy: { installmentNumber: "asc" as const } },
    };
    const plan = before
      ? await tx.installmentPlan.update({
          where: { id: before.id },
          data,
          include: planInclude,
        })
      : await tx.installmentPlan.create({
          data: {
            ...data,
            userId: input.userId,
            orderType: "COURSE",
            itemId: input.courseId,
            itemName: course.title,
            currency: input.currency,
            personalized: true,
            baseAmount: new Prisma.Decimal(safeCatalogPrice),
            graceDays: input.graceDays ?? 5,
            entitlementId,
          },
          include: planInclude,
        });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        entityType: "installment_plan",
        entityId: plan.id,
        action: before ? "renegotiate" : "create",
        reason: nextNotes || undefined,
        before: before
          ? JSON.parse(
              JSON.stringify({
                revision: before.revision,
                totalAmount: before.totalAmount,
                installments: before.installments.map(
                  ({ id, amount, currency, dueDate, status, paidAt, orderId }) => ({
                    id,
                    amount,
                    currency,
                    dueDate,
                    status,
                    paidAt,
                    orderId,
                  })
                ),
              })
            )
          : Prisma.JsonNull,
        after: JSON.parse(JSON.stringify({ plan, installments: rows })),
      },
    });
    return plan;
  });
}
