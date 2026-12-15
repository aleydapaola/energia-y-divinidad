import { prisma } from "@/lib/prisma";

import type { ReserveDiscount } from "@/lib/discount-codes";
import type { Prisma, PrismaClient } from "@prisma/client";

/** Catalog checkout and agreement creation share the same per-student/course lock. */
export async function createCourseCatalogOrder(
  data: Prisma.OrderUncheckedCreateInput,
  db: PrismaClient = prisma,
  reserveDiscount?: ReserveDiscount
) {
  return db.$transaction(async (tx) => {
    const userId =
      data.userId ||
      (data.guestEmail
        ? (
            await tx.user.findUnique({
              where: { email: data.guestEmail.toLowerCase() },
              select: { id: true },
            })
          )?.id
        : null);
    if (userId) {
      const courseIds = [...new Set(data.itemId.split(","))].sort();
      for (const id of courseIds) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId + ":" + id}, 0))`;
      }
      const agreement = await tx.installmentPlan.findFirst({
        where: {
          userId,
          orderType: "COURSE",
          itemId: { in: courseIds },
          personalized: true,
          status: { not: "CANCELLED" },
        },
        select: { id: true },
      });
      if (agreement) {
        throw new Error(
          "Tienes un acuerdo personalizado para esta formación. Paga desde Mi cuenta → Cuotas."
        );
      }
      // Reopening the same signed-in request must not produce another pending sale.
      if (data.userId && data.paymentMethod === "OTHER_MANUAL" && data.metadata) {
        const previous = await tx.order.findFirst({
          where: {
            userId: data.userId,
            orderType: "COURSE",
            itemId: data.itemId,
            paymentMethod: "OTHER_MANUAL",
            paymentStatus: "PENDING",
            amount: data.amount,
            currency: data.currency,
            discountCodeId: data.discountCodeId ?? null,
            metadata: { equals: data.metadata },
          },
          include: { user: true },
        });
        if (previous) {
          return previous;
        }
      }
    }
    await reserveDiscount?.(tx);
    return tx.order.create({ data, include: { user: true } });
  });
}
