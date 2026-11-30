import { prisma } from "@/lib/prisma";

import type { Prisma, PrismaClient } from "@prisma/client";

/** Catalog checkout and agreement creation share the same per-student/course lock. */
export async function createCourseCatalogOrder(
  data: Prisma.OrderUncheckedCreateInput,
  db: PrismaClient = prisma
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
    }
    return tx.order.create({ data, include: { user: true } });
  });
}
