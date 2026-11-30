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
  const course = await client.fetch<{ title: string } | null>(
    '*[_type == "course" && _id == $id][0]{title}',
    { id: input.courseId }
  );
  if (!course) {
    throw new InstallmentError("Formación no encontrada.", 404);
  }
  return prisma.$transaction(async (tx) => {
    // Serialize agreement creation, editing and payment reservation for this pair.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.userId + ":" + input.courseId}, 0))`;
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
      const [legacyPlan, existingOrder] = await Promise.all([
        tx.installmentPlan.findFirst({ where: { userId: input.userId, itemId: input.courseId,
          orderType: "COURSE", personalized: false, status: { not: "CANCELLED" } }, select: { id: true } }),
        tx.order.findFirst({ where: { orderType: "COURSE",
          AND: [{ OR: [{ userId: input.userId }, { guestEmail: user.email }] }],
          paymentStatus: { in: ["PENDING", "PROCESSING", "COMPLETED"] },
          OR: [{ itemId: input.courseId }, { metadata: { path: ["courseIds"], array_contains: [input.courseId] } }],
        }, select: { id: true } }),
      ]);
      if (legacyPlan || existingOrder) {
        throw new InstallmentError("Existe una compra o plan anterior. Concílialo antes de crear otro acuerdo para esta formación.", 409);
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
    const data = {
      totalAmount: total,
      totalInstallments: paidRows.length + rows.length,
      paidInstallments: paidRows.length,
      revision: (before?.revision ?? -1) + 1,
      status: rows.length ? ("ACTIVE" as const) : ("COMPLETED" as const),
      installments: {
        create: rows.map((row, index) => ({
          ...row,
          installmentNumber: nextNumber + index + 1,
          currency: input.currency,
        })),
      },
    };
    const plan = before
      ? await tx.installmentPlan.update({ where: { id: before.id }, data })
      : await tx.installmentPlan.create({
          data: {
            ...data,
            userId: input.userId,
            orderType: "COURSE",
            itemId: input.courseId,
            itemName: course.title,
            currency: input.currency,
            personalized: true,
            baseAmount: total,
            installmentAmount: 0,
          },
        });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        entityType: "installment_plan",
        entityId: plan.id,
        action: before ? "renegotiate" : "create",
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
