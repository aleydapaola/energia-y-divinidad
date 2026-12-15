/**
 * Payment Processor Service
 * Servicio centralizado para procesar pagos aprobados
 *
 * Este servicio maneja toda la lógica post-pago:
 * - Crear entitlements según tipo de producto
 * - Crear bookings para sesiones/eventos
 * - Crear suscripciones para membresías
 * - Enviar emails de confirmación
 *
 * Es llamado desde:
 * - Webhooks de PayPal
 * - Endpoints de verificación manual
 */

import { randomBytes } from "crypto";

import { PaymentMethod, Prisma } from "@prisma/client";

import { consumeCheckoutHold } from "@/lib/checkout/hold-store";
import { createCourseEntitlement } from "@/lib/course-access";
import { recordDiscountUsage } from "@/lib/discount-codes";
import { sendPaymentConfirmationEmail, sendAdminNotificationEmail } from "@/lib/email";
import { assertEventCapacity, lockEventCapacity } from "@/lib/events/capacity";
import { syncBookingToGoogleCalendar } from "@/lib/google-calendar";
import { prisma } from "@/lib/prisma";
import { getEventById } from "@/lib/sanity/queries/events";
import { getSessionMeetingLink } from "@/lib/sanity/queries/sessionConfig";
import { resolveSessionDuration } from "@/lib/session-duration";
import {
  assertSessionTimeAvailable,
  schedulingConfig,
  withSessionCalendar,
} from "@/lib/session-scheduling";

// Tipos
export interface OrderWithUser {
  id: string;
  orderNumber: string;
  userId: string | null;
  guestEmail: string | null;
  guestName: string | null;
  orderType: "PRODUCT" | "SESSION" | "EVENT" | "MEMBERSHIP" | "PREMIUM_CONTENT" | "COURSE";
  itemId: string;
  itemName: string;
  amount: any; // Decimal
  currency: string;
  paymentMethod: string | null;
  paymentStatus: string;
  metadata: any;
  discountCodeId?: string | null;
  discountCode?: string | null;
  discountAmount?: any | null;
  user?: {
    id: string;
    email: string | null;
    name: string | null;
  } | null;
}

export interface ProcessPaymentResult {
  success: boolean;
  error?: string;
  userId?: string;
  createdResources?: {
    type: string;
    id: string;
  }[];
}

/**
 * Procesa un pago aprobado
 * Esta es la función principal que debe ser llamada cuando un pago es confirmado
 */
/** Serialize fulfillment for capture/webhook/admin races without duplicating delivery services. */
export async function processApprovedPayment(
  order: OrderWithUser,
  options?: { skipEmail?: boolean; transactionId?: string }
): Promise<ProcessPaymentResult> {
  if (
    !["PAYPAL_DIRECT", "PAYPAL_CARD", "BREB_MANUAL", "OTHER_MANUAL", "FREE"].includes(
      order.paymentMethod || ""
    )
  ) {
    return {
      success: false,
      error: "Método de pago retirado; el pedido histórico requiere revisión.",
    };
  }
  if (order.paymentStatus !== "COMPLETED") {
    return { success: false, error: "El pago no está verificado" };
  }
  try {
    let digitalConfirmation:
      | { order: OrderWithUser; userId: string; setPasswordToken?: string }
      | undefined;
    const result = await prisma.$transaction(
      async (lock) => {
        await lock.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`fulfillment:${order.id}`}))`;
        const fresh = await prisma.order.findUnique({
          where: { id: order.id },
          include: { user: true, digitalProducts: { select: { productId: true, title: true } } },
        });
        if (
          !fresh ||
          !["PAYPAL_DIRECT", "PAYPAL_CARD", "BREB_MANUAL", "OTHER_MANUAL", "FREE"].includes(
            fresh.paymentMethod
          ) ||
          !["COMPLETED", "PROCESSING"].includes(fresh.paymentStatus)
        ) {
          return { success: false, error: "El pago no está verificado" };
        }
        if (fresh.paymentMethod === "OTHER_MANUAL") {
          const proof = (fresh.metadata ?? {}) as Record<string, unknown>;
          if (
            !proof.manuallyConfirmedBy ||
            !proof.paymentMethodName ||
            !proof.transactionReference ||
            proof.amountMatches !== true ||
            proof.receivedAmount !== Number(fresh.amount)
          ) {
            return { success: false, error: "El ingreso requiere verificación manual" };
          }
        }
        if (fresh.orderType === "PRODUCT" && fresh.digitalProducts?.length) {
          if (fresh.paymentStatus !== "COMPLETED") {
            return { success: false, error: "El pago no está verificado" };
          }
          let userId = fresh.userId;
          let setPasswordToken: string | undefined;
          if (!userId && fresh.guestEmail) {
            const guestEmail = fresh.guestEmail.toLowerCase();
            await lock.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`digital-checkout:${guestEmail}`}))`;
            ({ userId, setPasswordToken } = await findOrCreateUserForGuest(
              guestEmail,
              fresh.guestName,
              lock
            ));
            await lock.order.update({ where: { id: fresh.id }, data: { userId } });
          }
          if (!userId) {
            return { success: false, error: "No se pudo determinar el usuario" };
          }
          if (fresh.discountCodeId && fresh.discountCode && fresh.discountAmount) {
            await recordDiscountUsage({
              discountCodeId: fresh.discountCodeId,
              discountCode: fresh.discountCode,
              userId,
              orderId: fresh.id,
              discountAmount: Number(fresh.discountAmount),
              currency: fresh.currency,
            }, lock);
          }
          const granted = await lock.entitlement.findMany({
            where: { orderId: fresh.id, userId, type: "PRODUCT" },
            select: { resourceId: true },
          });
          const missing = fresh.digitalProducts.filter(
            ({ productId }) => !granted.some(({ resourceId }) => resourceId === productId)
          );
          if (missing.length) {
            await lock.entitlement.createMany({
              data: missing.map(({ productId, title }) => ({
                userId,
                type: "PRODUCT",
                resourceId: productId,
                resourceName: title,
                orderId: fresh.id,
              })),
            });
            if ((fresh.metadata as { installmentPlan?: unknown } | null)?.installmentPlan) {
              // Only a single digital item can be purchased in installments.
              const { createInstallmentPlanFromFirstOrder } =
                await import("@/lib/services/installments");
              const entitlement = await lock.entitlement.findFirstOrThrow({
                where: { orderId: fresh.id, userId, type: "PRODUCT", resourceId: fresh.itemId },
                select: { id: true },
              });
              const plan = await createInstallmentPlanFromFirstOrder(
                {
                  order: fresh,
                  userId,
                  entitlementId: entitlement.id,
                },
                lock
              );
              if (!plan) {
                throw new Error("No se pudo crear el plan de cuotas del producto.");
              }
            }
            digitalConfirmation = { order: fresh, userId, setPasswordToken };
          }
          return { success: true, userId };
        }
        return processApprovedPaymentUnlocked({ ...fresh, paymentStatus: "COMPLETED" }, options);
      },
      { maxWait: 10000, timeout: 120000 }
    );
    if (digitalConfirmation) {
      const confirmed = digitalConfirmation;
      if (!options?.skipEmail) {
        await sendConfirmationEmail(
          confirmed.order,
          confirmed.userId,
          options?.transactionId,
          confirmed.setPasswordToken
        );
      }
      try {
        await sendAdminSaleNotification(confirmed.order, confirmed.userId, options?.transactionId);
      } catch {
        console.warn("La notificación de venta digital queda pendiente.");
      }
    }
    if (
      result.success &&
      order.orderType === "PRODUCT" &&
      order.metadata?.deliveryProvider === "GOOGLE_DRIVE"
    ) {
      try {
        const { deliverOrderDriveProducts } =
          await import("@/lib/digital-products/drive-auto-delivery");
        await deliverOrderDriveProducts(order.id);
      } catch {
        console.warn("Entrega Drive pendiente; el pago confirmado se conserva.");
      }
    }
    return result;
  } catch {
    return { success: false, error: "Entrega pendiente de revisión; no repitas el pago." };
  }
}

async function processApprovedPaymentUnlocked(
  order: OrderWithUser,
  options?: {
    skipEmail?: boolean;
    transactionId?: string;
  }
): Promise<ProcessPaymentResult> {
  const { skipEmail = false, transactionId } = options || {};
  const metadata = order.metadata || {};
  const createdResources: { type: string; id: string }[] = [];

  if (order.paymentStatus !== "COMPLETED") {
    return { success: false, error: "El pago no está verificado" };
  }
  try {
    // 1. Manejar guest checkout: crear/encontrar usuario si no hay userId
    let userId = order.userId;
    const isGuestCheckout = metadata?.isGuestCheckout || (!userId && order.guestEmail);
    let setPasswordToken: string | undefined;

    if (isGuestCheckout && order.guestEmail) {
      const result = await findOrCreateUserForGuest(order.guestEmail, order.guestName);
      userId = result.userId;
      setPasswordToken = result.setPasswordToken;

      // Actualizar orden con el userId y metadata
      await prisma.order.update({
        where: { id: order.id },
        data: {
          userId,
          metadata: {
            ...metadata,
            convertedFromGuest: true,
            userWasCreated: result.wasCreated,
            convertedAt: new Date().toISOString(),
          },
        },
      });

      // Actualizar order object para las funciones siguientes
      order.userId = userId;
    }

    if (!userId) {
      console.error(`[PAYMENT-PROCESSOR] No se pudo determinar usuario para orden ${order.id}`);
      return { success: false, error: "No se pudo determinar el usuario" };
    }

    // 1.5. Si esta orden corresponde al pago de una cuota 2..N de un plan existente
    if (metadata?.installmentPayment) {
      const fulfilled = await prisma.installment.findUnique({ where: { orderId: order.id } });
      if (fulfilled?.status === "PAID") {
        return {
          success: true,
          userId,
          createdResources: [{ type: "installment_plan", id: fulfilled.planId }],
        };
      }
      const { recordPaidInstallmentOrder } = await import("@/lib/services/installments");
      const plan = await recordPaidInstallmentOrder(order);
      if (plan) {
        createdResources.push({ type: "installment_plan", id: plan.id });
      }
      if (!skipEmail) {
        await sendConfirmationEmail(order, userId, transactionId, setPasswordToken);
      }
      await sendAdminSaleNotification(order, userId, transactionId);
      return { success: true, userId, createdResources };
    }

    // 2. Verificar duplicados antes de crear recursos
    const courseWithInstallments =
      order.orderType === "COURSE" && Boolean(metadata?.installmentPlan);
    const isDuplicate =
      !courseWithInstallments && (await checkForDuplicateProcessing(order, userId));
    if (isDuplicate) {
      console.log(`[PAYMENT-PROCESSOR] Orden ${order.id} ya fue procesada, saltando...`);
      return { success: true, userId, createdResources: [] };
    }

    // 3. Crear recursos según tipo de producto
    switch (order.orderType) {
      case "MEMBERSHIP": {
        throw new Error(
          "La membresía debe verificarse mediante la autorización recurrente de PayPal"
        );
      }

      case "SESSION": {
        const booking = await createSessionBookingFromOrder(order, metadata, userId);
        createdResources.push({ type: "booking", id: booking.id });
        break;
      }

      case "EVENT": {
        const booking = await createEventBookingFromOrder(order, metadata, userId);
        createdResources.push({ type: "booking", id: booking.id });
        break;
      }

      case "COURSE": {
        if (courseWithInstallments) {
          const { createInstallmentPlanFromFirstOrder } =
            await import("@/lib/services/installments");
          const buyerId = userId;
          const fulfillment = await prisma.$transaction(async (tx) => {
            const firstPayment = await tx.installment.findUnique({
              where: { orderId: order.id },
              select: { id: true },
            });
            if (firstPayment) {
              return null;
            }

            const [entitlementId] = await createCourseEntitlementsFromOrder(
              order,
              metadata,
              buyerId,
              tx
            );
            if (!entitlementId) {
              throw new Error("No se pudo asignar el acceso al curso de la orden en cuotas.");
            }
            const plan = await createInstallmentPlanFromFirstOrder(
              { order, userId: buyerId, entitlementId },
              tx
            );
            if (!plan) {
              throw new Error("No se pudo crear el plan de cuotas del curso.");
            }
            return { entitlementId, planId: plan.id };
          });
          if (!fulfillment) {
            return { success: true, userId, createdResources: [] };
          }
          createdResources.push({ type: "entitlement", id: fulfillment.entitlementId });
          createdResources.push({ type: "installment_plan", id: fulfillment.planId });
          break;
        }

        const entitlements = await createCourseEntitlementsFromOrder(order, metadata, userId);
        entitlements.forEach((id) => createdResources.push({ type: "entitlement", id }));
        break;
      }

      case "PRODUCT":
      case "PREMIUM_CONTENT": {
        const entitlement = await prisma.entitlement.create({
          data: {
            userId,
            type: order.orderType,
            resourceId: order.itemId,
            resourceName: order.itemName,
            orderId: order.id,
          },
        });
        createdResources.push({ type: "entitlement", id: entitlement.id });
        break;
      }
      default:
        console.log(`[PAYMENT-PROCESSOR] Tipo de orden no manejado: ${order.orderType}`);
    }

    // 3.5. Si esta orden corresponde a la cuota 1 de un plan en cuotas, crear el plan y cronograma
    if (metadata?.installmentPlan && !courseWithInstallments) {
      const { createInstallmentPlanFromFirstOrder } = await import("@/lib/services/installments");
      const firstEntitlement = createdResources.find((r) => r.type === "entitlement");
      const firstBooking = createdResources.find((r) => r.type === "booking");
      const plan = await createInstallmentPlanFromFirstOrder({
        order,
        userId,
        entitlementId: firstEntitlement?.id ?? null,
        bookingId: firstBooking?.id ?? null,
      });
      if (plan) {
        createdResources.push({ type: "installment_plan", id: plan.id });
      }
    }

    // 4. Registrar uso de código de descuento si existe
    if (order.discountCodeId && order.discountCode && order.discountAmount) {
      await recordDiscountUsage({
        discountCodeId: order.discountCodeId,
        discountCode: order.discountCode,
        userId,
        orderId: order.id,
        discountAmount: Number(order.discountAmount),
        currency: order.currency,
      });
      console.log(`[PAYMENT-PROCESSOR] Descuento registrado: ${order.discountCode}`);
    }

    // 5. Enviar email de confirmación al cliente
    if (!skipEmail) {
      await sendConfirmationEmail(order, userId, transactionId, setPasswordToken);
    }

    // 6. Enviar notificación al administrador
    await sendAdminSaleNotification(order, userId, transactionId);

    console.log(
      `[PAYMENT-PROCESSOR] Pago procesado exitosamente para orden ${order.id}` +
        `${isGuestCheckout ? " (guest checkout)" : ""}`
    );

    return { success: true, userId, createdResources };
  } catch (error: any) {
    console.error(`[PAYMENT-PROCESSOR] Error procesando orden ${order.id}:`, error);
    return { success: false, error: error.message };
  }
}

/**
 * Verifica si ya se procesó esta orden (evita duplicados)
 */
async function checkForDuplicateProcessing(order: OrderWithUser, userId: string): Promise<boolean> {
  // Verificar según tipo de producto
  switch (order.orderType) {
    case "MEMBERSHIP": {
      return !!(await prisma.entitlement.findFirst({
        where: { userId, orderId: order.id, type: "MEMBERSHIP" },
      }));
    }

    case "SESSION":
    case "EVENT": {
      const duplicateConditions: Prisma.BookingWhereInput[] = [
        {
          metadata: {
            path: ["orderId"],
            equals: order.id,
          },
        },
      ];

      // A different paid order at the same time is not a duplicate delivery.
      // Only the order reference makes fulfillment idempotent.

      const existingBooking = await prisma.booking.findFirst({
        where: {
          userId,
          resourceId: order.itemId,
          paymentStatus: "COMPLETED",
          OR: duplicateConditions,
        },
      });
      return !!existingBooking;
    }

    case "COURSE": {
      const metadata = order.metadata || {};
      const courseIds = metadata.courseIds as string[] | undefined;
      if (!courseIds || courseIds.length === 0) {
        return false;
      }

      const existingEntitlements = await prisma.entitlement.findMany({
        where: {
          userId,
          type: "COURSE",
          resourceId: { in: courseIds },
          orderId: order.id,
        },
      });
      return existingEntitlements.length === courseIds.length;
    }

    case "PRODUCT":
    case "PREMIUM_CONTENT":
      return !!(await prisma.entitlement.findFirst({
        where: { userId, orderId: order.id, resourceId: order.itemId, type: order.orderType },
      }));
    default:
      return false;
  }
}

/**
 * Crear booking de sesión desde orden aprobada
 */
async function createSessionBookingFromOrder(
  order: OrderWithUser,
  metadata: any,
  userId: string
): Promise<{ id: string }> {
  const isPack = metadata.productType === "pack";
  const sessionsTotal = isPack ? 8 : 1;

  // Obtener la fecha programada desde metadata
  const scheduledAt = !isPack && metadata.scheduledAt ? new Date(metadata.scheduledAt) : null;

  // VALIDACIÓN: Las sesiones individuales DEBEN tener fecha programada
  if (!isPack && !scheduledAt && !metadata.scheduleAfterPayment) {
    console.error("[PAYMENT-PROCESSOR] ERROR: Sesión individual sin scheduledAt!");
    console.error("[PAYMENT-PROCESSOR] Order ID:", order.id);
    throw new Error("Las sesiones individuales requieren fecha programada (scheduledAt)");
  }

  const held = await prisma.checkoutHold.findUnique({ where: { orderId: order.id } });
  const protectedHold = held && ["CAPTURING", "REPORTED"].includes(held.state);
  const duration = held?.duration ?? (await resolveSessionDuration());
  const data: Prisma.BookingUncheckedCreateInput = {
    userId,
    bookingType: "SESSION_1_ON_1",
    resourceId: order.itemId,
    resourceName: order.itemName,
    status: "CONFIRMED",
    paymentStatus: "COMPLETED",
    paymentMethod: (order.paymentMethod as PaymentMethod) || undefined,
    amount: order.amount,
    currency: order.currency,
    duration,
    sessionsTotal,
    sessionsRemaining: sessionsTotal,
    scheduledAt,
    metadata: { orderId: order.id, orderNumber: order.orderNumber },
  };
  const config = scheduledAt ? await schedulingConfig() : null;
  const booking =
    scheduledAt && config
      ? await withSessionCalendar(async (tx) => {
          await assertSessionTimeAvailable(tx, config, scheduledAt, {
            duration,
            excludeHoldOrderId: order.id,
            enforceSchedule: !protectedHold,
          });
          const created = await tx.booking.create({ data });
          await consumeCheckoutHold(tx, order.id);
          return created;
        })
      : await prisma.booking.create({
          data,
        });

  await syncBookingToGoogleCalendar(booking.id);

  // Si es pack, generar código
  if (isPack) {
    const packCode = `PACK-${generatePackCode()}`;

    await prisma.booking.update({
      where: { id: booking.id },
      data: {
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          packCode,
          generatedAt: new Date().toISOString(),
        },
      },
    });

    console.log(`[PAYMENT-PROCESSOR] Pack de sesiones creado: ${booking.id} - Código: ${packCode}`);
  } else {
    console.log(
      `[PAYMENT-PROCESSOR] Sesión individual confirmada: ${booking.id} - Fecha: ${scheduledAt}`
    );
  }

  return booking;
}

/**
 * Crear booking de evento desde orden aprobada
 */
async function createEventBookingFromOrder(
  order: OrderWithUser,
  metadata: any,
  userId: string
): Promise<{ id: string }> {
  // Obtener la fecha del evento desde metadata
  const scheduledAt = metadata.scheduledAt ? new Date(metadata.scheduledAt) : null;
  const seats = metadata.seats || 1;

  const event = await getEventById(order.itemId);
  if (!event || event.status === "cancelled") {
    throw new Error(
      "El evento no está disponible. Entrega pendiente de revisión; no repitas el pago."
    );
  }
  const booking = await prisma.$transaction(
    async (tx) => {
      await lockEventCapacity(tx, order.itemId);
      await assertEventCapacity(tx, event, seats, undefined, order.id);
      const created = await tx.booking.create({
        data: {
          userId,
          bookingType: "EVENT",
          resourceId: order.itemId,
          resourceName: order.itemName,
          status: "CONFIRMED",
          paymentStatus: "COMPLETED",
          paymentMethod: (order.paymentMethod as PaymentMethod) || undefined,
          amount: order.amount,
          currency: order.currency,
          scheduledAt,
          metadata: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            seats,
          },
        },
      });

      await tx.seatAllocation.create({
        data: { eventId: order.itemId, bookingId: created.id, userId, seats, status: "ACTIVE" },
      });
      // Crear Entitlement para acceso al evento
      await tx.entitlement.create({
        data: {
          userId,
          type: "EVENT",
          resourceId: order.itemId,
          resourceName: order.itemName,
          orderId: order.id,
        },
      });
      await consumeCheckoutHold(tx, order.id);
      return created;
    },
    { maxWait: 10000, timeout: 15000 }
  );

  // Allocate perks for the confirmed event booking
  try {
    const { allocatePerks } = await import("@/lib/events/perks");
    await allocatePerks(booking.id);
    console.log(`[PAYMENT-PROCESSOR] Perks allocated for event booking: ${booking.id}`);
  } catch (perkError) {
    // Don't fail booking if perk allocation fails
    console.error("[PAYMENT-PROCESSOR] Error allocating perks:", perkError);
  }

  console.log(`[PAYMENT-PROCESSOR] Entrada a evento confirmada: ${booking.id}`);

  return booking;
}

/**
 * Crear entitlements de cursos desde orden aprobada
 */
async function createCourseEntitlementsFromOrder(
  order: OrderWithUser,
  metadata: any,
  userId: string,
  db?: Prisma.TransactionClient
): Promise<string[]> {
  const courseIds = metadata.courseIds as string[];
  const items = metadata.items as { id: string; name: string; price: number }[];

  if (!courseIds || courseIds.length === 0) {
    console.error(
      `[PAYMENT-PROCESSOR] No se encontraron courseIds en metadata para orden ${order.id}`
    );
    return [];
  }

  const createdIds: string[] = [];

  // Crear entitlement para cada curso
  for (const item of items) {
    const entitlementId = await createCourseEntitlement(
      {
        userId,
        courseId: item.id,
        courseName: item.name,
        orderId: order.id,
      },
      db
    );
    createdIds.push(entitlementId);
  }

  console.log(`[PAYMENT-PROCESSOR] Cursos asignados: ${items.map((i) => i.name).join(", ")}`);

  return createdIds;
}

/**
 * Enviar email de confirmación de pago
 */
async function sendConfirmationEmail(
  order: OrderWithUser,
  userId: string,
  transactionId?: string,
  setPasswordToken?: string
): Promise<void> {
  // Obtener email del usuario
  let customerEmail: string | null = null;
  let customerName: string | null = null;

  if (order.user?.email) {
    customerEmail = order.user.email;
    customerName = order.user.name;
  } else if (order.guestEmail) {
    customerEmail = order.guestEmail;
    customerName = order.guestName;
  } else {
    // Buscar usuario en BD
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true },
    });
    customerEmail = user?.email || null;
    customerName = user?.name || null;
  }

  // También verificar metadata
  const metadata = order.metadata || {};
  customerEmail = customerEmail || metadata.customerEmail;
  customerName = customerName || metadata.customerName;

  if (!customerEmail) {
    console.warn(
      `[PAYMENT-PROCESSOR] No se encontró email para orden ${order.id}, no se envía confirmación`
    );
    return;
  }

  try {
    const isSession = order.orderType === "SESSION";
    const sessionDate =
      isSession && metadata.scheduledAt ? new Date(metadata.scheduledAt as string) : undefined;
    const meetingLink = isSession ? await getSessionMeetingLink() : undefined;

    await sendPaymentConfirmationEmail({
      email: customerEmail,
      name: customerName || "Cliente",
      orderNumber: order.orderNumber,
      orderType: order.orderType as any,
      itemName: order.itemName,
      amount: Number(order.amount),
      currency: order.currency as "COP" | "USD" | "EUR",
      paymentMethod:
        order.paymentMethod === "OTHER_MANUAL"
          ? "Otro medio de pago"
          : order.paymentMethod || "Tarjeta",
      transactionId,
      setPasswordToken,
      sessionDate,
      eventDate:
        order.orderType === "EVENT" && metadata.scheduledAt
          ? new Date(metadata.scheduledAt as string)
          : undefined,
      meetingLink,
      driveDelivery: order.orderType === "PRODUCT" && metadata.deliveryProvider === "GOOGLE_DRIVE",
    });
    console.log(`[PAYMENT-PROCESSOR] Email de confirmación enviado a ${customerEmail}`);
  } catch (error) {
    // No fallar el proceso si el email no se envía
    console.error(`[PAYMENT-PROCESSOR] Error enviando email de confirmación:`, error);
  }
}

/**
 * Resultado de buscar o crear usuario para guest checkout
 */
interface FindOrCreateUserResult {
  userId: string;
  wasCreated: boolean;
  setPasswordToken?: string;
}

/**
 * Encontrar o crear usuario para guest checkout
 */
async function findOrCreateUserForGuest(
  email: string,
  name?: string | null,
  db: Prisma.TransactionClient = prisma
): Promise<FindOrCreateUserResult> {
  // Buscar usuario existente por email
  const existingUser = await db.user.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (existingUser) {
    console.log(
      `[PAYMENT-PROCESSOR] Usuario existente encontrado para guest checkout: ${existingUser.id} (${email})`
    );
    return { userId: existingUser.id, wasCreated: false };
  }

  // Crear usuario nuevo sin contraseña
  const setPasswordToken = randomBytes(32).toString("hex");
  const setPasswordExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 días

  const newUser = await db.user.create({
    data: {
      email: email.toLowerCase(),
      name: name || null,
      password: null,
      emailVerified: null,
    },
  });

  // Guardar token para establecer contraseña
  await db.verificationToken.create({
    data: {
      identifier: email.toLowerCase(),
      token: setPasswordToken,
      expires: setPasswordExpires,
    },
  });

  console.log(`[PAYMENT-PROCESSOR] Usuario creado para guest checkout: ${newUser.id} (${email})`);

  return { userId: newUser.id, wasCreated: true, setPasswordToken };
}

/**
 * Generar código de pack aleatorio
 */
function generatePackCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Enviar notificación de venta al administrador
 */
async function sendAdminSaleNotification(
  order: OrderWithUser,
  userId: string,
  transactionId?: string
): Promise<void> {
  // Obtener datos del cliente
  let customerEmail: string | null = null;
  let customerName: string | null = null;
  let customerPhone: string | undefined = undefined;

  if (order.user?.email) {
    customerEmail = order.user.email;
    customerName = order.user.name;
  } else if (order.guestEmail) {
    customerEmail = order.guestEmail;
    customerName = order.guestName;
  } else {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true },
    });
    customerEmail = user?.email || null;
    customerName = user?.name || null;
  }

  // Verificar metadata para datos adicionales
  const metadata = order.metadata || {};
  customerEmail = customerEmail || metadata.customerEmail;
  customerName = customerName || metadata.customerName;
  customerPhone = customerPhone || metadata.customerPhone;

  if (!customerEmail) {
    console.warn(
      `[PAYMENT-PROCESSOR] No se encontró email para notificación admin de orden ${order.id}`
    );
    return;
  }

  // Mapear orderType a saleType
  const saleTypeMap: Record<
    string,
    "SESSION" | "SESSION_PACK" | "MEMBERSHIP" | "EVENT" | "COURSE" | "PREMIUM_CONTENT" | "PRODUCT"
  > = {
    SESSION: metadata.productType === "pack" ? "SESSION_PACK" : "SESSION",
    MEMBERSHIP: "MEMBERSHIP",
    EVENT: "EVENT",
    COURSE: "COURSE",
    PREMIUM_CONTENT: "PREMIUM_CONTENT",
    PRODUCT: "PRODUCT",
  };

  const saleType = saleTypeMap[order.orderType] || "PRODUCT";

  try {
    await sendAdminNotificationEmail({
      saleType,
      customerName: customerName || "Cliente",
      customerEmail,
      customerPhone,
      itemName: order.itemName,
      amount: Number(order.amount),
      currency: order.currency as "COP" | "USD" | "EUR",
      paymentMethod:
        order.paymentMethod === "OTHER_MANUAL"
          ? "Otro medio de pago"
          : order.paymentMethod || "Tarjeta",
      orderNumber: order.orderNumber,
      transactionId,
      // Datos específicos según tipo
      sessionDate: metadata.scheduledAt ? new Date(metadata.scheduledAt) : undefined,
      sessionCount: saleType === "SESSION_PACK" ? 8 : undefined,
      membershipPlan: saleType === "MEMBERSHIP" ? order.itemName : undefined,
      membershipInterval:
        saleType === "MEMBERSHIP" ? metadata.billingInterval || "monthly" : undefined,
      eventDate:
        saleType === "EVENT" && metadata.scheduledAt ? new Date(metadata.scheduledAt) : undefined,
      eventSeats: saleType === "EVENT" ? metadata.seats : undefined,
      eventType: saleType === "EVENT" ? metadata.eventType : undefined,
    });
    console.log(`[PAYMENT-PROCESSOR] Notificación admin enviada para orden ${order.orderNumber}`);
  } catch (error) {
    // No fallar el proceso si la notificación no se envía
    console.error(`[PAYMENT-PROCESSOR] Error enviando notificación admin:`, error);
  }
}
