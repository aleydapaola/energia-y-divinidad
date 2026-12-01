import { createHash, randomBytes } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { client } from "@/sanity/lib/client";

import { InstallmentError } from "./installment-error";

export const invitationHash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createCourseInvitation(
  courseId: string,
  email: string,
  actor: { id: string; email: string }
) {
  const course = await client.fetch<{ _id: string } | null>(
    '*[_type == "course" && _id == $id][0]{_id}',
    { id: courseId }
  );
  if (!course) {
    throw new InstallmentError("Formación no encontrada.", 404);
  }
  const token = randomBytes(32).toString("base64url");
  const invitation = await prisma.$transaction(async (tx) => {
    const result = await tx.courseInvitation.create({
      data: {
        courseId,
        email: email.trim().toLowerCase(),
        tokenHash: invitationHash(token),
        expiresAt: new Date(Date.now() + 7 * 86400000),
        createdBy: actor.id,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        entityType: "course_invitation",
        entityId: result.id,
        action: "create",
        after: { courseId, email: result.email, expiresAt: result.expiresAt.toISOString() },
      },
    });
    return result;
  });
  return { id: invitation.id, token, expiresAt: invitation.expiresAt };
}

export async function inspectCourseInvitation(token: string, userId: string) {
  if (!/^[\w-]{43}$/.test(token)) {
    throw new InstallmentError("Invitación no disponible.", 404);
  }
  const [invitation, user] = await Promise.all([
    prisma.courseInvitation.findUnique({ where: { tokenHash: invitationHash(token) } }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerified: true, deletedAt: true },
    }),
  ]);
  if (
    !user?.emailVerified ||
    user.deletedAt ||
    !invitation ||
    invitation.email !== user.email.trim().toLowerCase() ||
    invitation.revokedAt ||
    (!invitation.acceptedAt && invitation.expiresAt <= new Date()) ||
    (invitation.acceptedBy && invitation.acceptedBy !== userId)
  ) {
    throw new InstallmentError(
      "Verifica tu correo y utiliza una invitación vigente dirigida a tu cuenta.",
      403
    );
  }
  return invitation;
}

export async function acceptCourseInvitation(token: string, userId: string) {
  const invitation = await inspectCourseInvitation(token, userId);
  const course = await client.withConfig({ useCdn: false }).fetch<{
    title: string;
    isFree: boolean;
    price?: number;
  } | null>('*[_type == "course" && _id == $id && published == true][0]{title,"isFree":coalesce(pricing.isFree,false),"price":coalesce(pricing.price,price)}', { id: invitation.courseId });
  if (!course) {
    throw new InstallmentError("Formación no disponible.", 404);
  }
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId + ":" + invitation.courseId}, 0))`;
    if (!invitation.acceptedAt) {
      const claimed = await tx.courseInvitation.updateMany({
        where: {
          id: invitation.id,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { acceptedAt: new Date(), acceptedBy: userId },
      });
      if (claimed.count !== 1) {
        const current = await tx.courseInvitation.findUnique({ where: { id: invitation.id } });
        if (current?.acceptedBy !== userId || current.revokedAt) {
          throw new InstallmentError("La invitación ya no está disponible.", 409);
        }
      }
    }
    if (course.isFree || course.price === 0) {
      await tx.courseEnrollment.upsert({
        where: { userId_courseId: { userId, courseId: invitation.courseId } },
        create: { userId, courseId: invitation.courseId },
        update: {},
      });
      const existing = await tx.entitlement.findFirst({
        where: { userId, type: "COURSE", resourceId: invitation.courseId },
      });
      if (!existing) {
        await tx.entitlement.create({
          data: {
            userId,
            type: "COURSE",
            resourceId: invitation.courseId,
            resourceName: course.title,
          },
        });
      }
      await tx.courseProgress.upsert({
        where: { userId_courseId: { userId, courseId: invitation.courseId } },
        create: { userId, courseId: invitation.courseId },
        update: {},
      });
    }
    if (tx.auditLog?.create) {
      await tx.auditLog.create({
        data: {
          actorId: userId,
          actorEmail: invitation.email,
          entityType: "course_invitation",
          entityId: invitation.id,
          action: "accept",
          after: {
            courseId: invitation.courseId,
            freeEnrollment: Boolean(course.isFree || course.price === 0),
          },
        },
      });
    }
    return { courseId: invitation.courseId };
  });
}

export async function canViewPrivateCourse(userId: string, courseId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { deletedAt: true, emailVerified: true, role: true },
  });
  if (!user || user.deletedAt) {
    return false;
  }
  if (user.role === "ADMIN") {
    return true;
  }
  const now = new Date();
  const [enrollment, entitlement, invitation] = await Promise.all([
    prisma.courseEnrollment.findUnique({ where: { userId_courseId: { userId, courseId } } }),
    prisma.entitlement.findFirst({
      where: {
        userId,
        resourceId: courseId,
        type: "COURSE",
        revoked: false,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
    prisma.courseInvitation.findFirst({
      where: { courseId, acceptedBy: userId, revokedAt: null, acceptedAt: { not: null } },
    }),
  ]);
  if (enrollment?.suspendedAt) {
    return false;
  }
  return Boolean(enrollment || entitlement || (user.emailVerified && invitation));
}
