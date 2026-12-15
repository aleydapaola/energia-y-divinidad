import { randomUUID } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { getBrebConfiguration } from "@/lib/breb";
import { createCourseEntitlement } from "@/lib/course-access";
import { validateDiscountCode, recordDiscountUsage, type ReserveDiscount } from "@/lib/discount-codes";
import { allowOrderInBrowser } from "@/lib/order-access";
import { createPayPalOrder } from "@/lib/paypal";
import { prisma } from "@/lib/prisma";
import { getAppUrl } from "@/lib/utils";
import { client } from "@/sanity/lib/client";
import { COURSES_BY_IDS_QUERY } from "@/sanity/lib/queries";

type PaymentMethod = "other_manual" | "breb_manual" | "FREE" | "paypal_direct" | "paypal_card";

interface CartItem {
  courseId: string;
  courseName: string;
  price: number;
}

interface CheckoutBody {
  items: CartItem[];
  currency: "COP" | "USD";
  paymentMethod: PaymentMethod;
  amount?: number;
  discountCode?: string;
  installmentCount?: number;
}

interface CheckoutCourse {
  _id: string;
  title: string;
  slug: { current: string };
  price?: number | null;
  priceUSD?: number | null;
  isFree?: boolean;
  status: string;
  published: boolean;
  visibility?: "public" | "private";
}

/**
 * POST /api/checkout/cart
 * Procesa el checkout del carrito de la academia
 * Soporta múltiples cursos, descuentos, y pagos gratuitos (100% descuento)
 */
export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id || !session?.user?.email) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const body: CheckoutBody = await request.json();
    const { items, currency, paymentMethod, discountCode, installmentCount } = body;
    const hasInstallments = Boolean(installmentCount && installmentCount > 1);
    const breb = paymentMethod === "breb_manual" ? getBrebConfiguration() : null;

    if (
      !["other_manual", "breb_manual", "paypal_direct", "paypal_card", "FREE"].includes(
        paymentMethod
      )
    ) {
      return NextResponse.json(
        { error: "Selecciona PayPal o Bre-B, o solicita otro medio." },
        { status: 400 }
      );
    }
    if (breb && (!breb.enabled || currency !== "COP")) {
      return NextResponse.json(
        { error: "Bre-B requiere COP y una cuenta receptora verificada." },
        { status: 400 }
      );
    }
    if (paymentMethod.startsWith("paypal") && currency !== "USD") {
      return NextResponse.json(
        { error: "Selecciona el precio en USD para PayPal." },
        { status: 400 }
      );
    }
    // Validaciones básicas
    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "El carrito está vacío" }, { status: 400 });
    }

    if (!currency || !["COP", "USD"].includes(currency)) {
      return NextResponse.json({ error: "Moneda no válida" }, { status: 400 });
    }

    // Verificar que todos los cursos existen y están activos
    const courseIds = items.map((item) => item.courseId);
    const courses = await client
      .withConfig({ useCdn: false })
      .fetch<CheckoutCourse[]>(COURSES_BY_IDS_QUERY, { ids: courseIds });

    if (courses.length !== items.length) {
      return NextResponse.json({ error: "Algunos cursos no están disponibles" }, { status: 400 });
    }

    // Verificar que los cursos están publicados y activos
    for (const course of courses) {
      if (course.visibility === "private") {
        const { canViewPrivateCourse } = await import("@/lib/services/course-invitations");
        if (!(await canViewPrivateCourse(session.user.id, course._id))) {
          return NextResponse.json({ error: "Formación no disponible." }, { status: 404 });
        }
      }
      if (!course.published || course.status !== "active") {
        return NextResponse.json(
          { error: `El curso "${course.title}" no está disponible` },
          { status: 400 }
        );
      }
    }

    const serverItems = [];
    for (const course of courses) {
      const price = currency === "COP" ? course.price : course.priceUSD;

      if (!course.isFree && (!price || price <= 0)) {
        return NextResponse.json(
          { error: `El curso "${course.title}" no tiene precio configurado` },
          { status: 400 }
        );
      }

      serverItems.push({
        courseId: course._id,
        courseName: course.title,
        price: course.isFree ? 0 : (price ?? 0),
      });
    }

    // Verificar que el usuario no tiene ya acceso a alguno de los cursos
    const existingEntitlements = await prisma.entitlement.findMany({
      where: {
        userId: session.user.id,
        type: "COURSE",
        resourceId: { in: courseIds },
        revoked: false,
      },
    });

    if (existingEntitlements.length > 0) {
      const ownedCourseIds = existingEntitlements.map((e) => e.resourceId);
      const ownedCourse = courses.find((c) => ownedCourseIds.includes(c._id));
      return NextResponse.json(
        { error: `Ya tienes acceso al curso "${ownedCourse?.title}"` },
        { status: 400 }
      );
    }

    // Calcular subtotal
    const subtotal = serverItems.reduce((sum, item) => sum + Math.round(item.price * 100), 0) / 100;

    // Validar y aplicar código de descuento sobre el total antes de adaptar cuotas
    let discountAmount = 0;
    let discountCodeId: string | undefined;
    let discountCodeValue: string | undefined;
    let reserveDiscount: ReserveDiscount | undefined;

    if (discountCode) {
      const discountResult = await validateDiscountCode({
        code: discountCode,
        userId: session.user.id,
        productType: "course",
        courseIds,
        coursePrices: serverItems.map((item) => ({ id: item.courseId, price: item.price })),
        amount: subtotal,
        currency,
      });

      if (!discountResult.valid) {
        return NextResponse.json({ error: discountResult.error }, { status: 400 });
      }

      reserveDiscount = discountResult.reserveUse;
      discountAmount = discountResult.discountAmount || 0;
      discountCodeId = discountResult.discountCode?._id;
      discountCodeValue = discountResult.discountCode?.code;
    }

    const discountedSubtotal =
      Math.max(0, Math.round(subtotal * 100) - Math.round(discountAmount * 100)) / 100;

    let installmentPlanMeta:
      | {
          totalInstallments: number;
          installmentNumber: number;
          installmentAmount: number;
          installmentAmounts: number[];
          totalAmount: number;
          baseAmount: number;
          intervalDays: number;
          graceDays: number;
        }
      | undefined;

    if (hasInstallments && discountedSubtotal > 0) {
      if (courses.length !== 1) {
        return NextResponse.json(
          { error: "El pago en cuotas está disponible comprando un curso a la vez." },
          { status: 400 }
        );
      }
      if (courses[0].visibility === "private") {
        return NextResponse.json(
          { error: "Las formaciones privadas utilizan acuerdos personalizados de cuotas." },
          { status: 400 }
        );
      }
      const [{ resolveSelectedInstallmentOption }, { getInstallmentOfferConfig }] =
        await Promise.all([
          import("@/lib/checkout/installments"),
          import("@/lib/services/installment-config"),
        ]);
      const courseInstallmentConfig = await getInstallmentOfferConfig("course", courses[0]._id);
      try {
        const selected = resolveSelectedInstallmentOption(
          courseInstallmentConfig,
          currency,
          subtotal,
          installmentCount,
          1,
          discountAmount > 0 ? discountedSubtotal : undefined
        );
        if (selected) {
          installmentPlanMeta = {
            totalInstallments: selected.count,
            installmentNumber: 1,
            installmentAmount: selected.installmentAmount,
            installmentAmounts: selected.installmentAmounts,
            totalAmount: selected.totalAmount,
            baseAmount: selected.baseAmount,
            intervalDays: selected.intervalDays,
            graceDays: selected.graceDays,
          };
        }
      } catch (installmentErr) {
        return NextResponse.json(
          {
            error:
              installmentErr instanceof Error
                ? installmentErr.message
                : "Opción de cuotas no disponible.",
          },
          { status: 400 }
        );
      }
    }

    const finalAmount = installmentPlanMeta
      ? installmentPlanMeta.installmentAmount
      : discountedSubtotal;

    if (
      (paymentMethod === "other_manual" || (discountCode && paymentMethod !== "FREE")) &&
      (typeof body.amount !== "number" ||
        Math.round(body.amount * 100) !== Math.round(finalAmount * 100))
    ) {
      return NextResponse.json(
        { error: "El importe ha cambiado. Revisa el carrito antes de solicitar el pago." },
        { status: 409 }
      );
    }
    // Generar referencia
    const prefixes = {
      other_manual: "OTRO",
      breb_manual: "BREB",
      paypal_direct: "PP",
      paypal_card: "PP",
      FREE: "FREE",
    };
    const reference = `${prefixes[paymentMethod]}-${randomUUID()}`;

    // Crear nombre del pedido
    const orderName =
      serverItems.length === 1
        ? serverItems[0].courseName
        : `${serverItems.length} cursos de la Academia`;

    // ============================================
    // CASO ESPECIAL: Descuento 100% (gratis)
    // ============================================
    if (finalAmount === 0) {
      // Crear orden completada sin pasar por pasarela
      const order = await (
        await import("@/lib/checkout/course-orders")
      ).createCourseCatalogOrder({
        userId: session.user.id,
        orderNumber: reference,
        orderType: "COURSE",
        itemId: courseIds.join(","), // Múltiples IDs separados por coma
        itemName: orderName,
        amount: 0,
        originalAmount: subtotal,
        discountAmount: discountAmount,
        discountCodeId: discountCodeId,
        discountCode: discountCodeValue?.toUpperCase(),
        currency,
        paymentMethod: "FREE",
        paymentStatus: "COMPLETED",
        metadata: {
          courseIds,
          items: serverItems.map((i) => ({ id: i.courseId, name: i.courseName, price: i.price })),
          freeOrder: true,
        },
      }, prisma, reserveDiscount);

      // Crear entitlements para cada curso
      for (const item of serverItems) {
        await createCourseEntitlement({
          userId: session.user.id,
          courseId: item.courseId,
          courseName: item.courseName,
          orderId: order.id,
        });
      }

      // Registrar uso del código de descuento
      if (discountCodeId && discountCodeValue) {
        await recordDiscountUsage({
          discountCodeId,
          discountCode: discountCodeValue,
          userId: session.user.id,
          orderId: order.id,
          discountAmount,
          currency,
        });
      }

      console.log(`Free order completed: ${reference} for user ${session.user.id}`);

      return NextResponse.json({
        success: true,
        freeOrder: true,
        reference,
        redirectUrl: "/mi-cuenta/cursos",
      });
    }

    // ============================================
    // CASO NORMAL: Pago requerido
    // ============================================

    if (paymentMethod === "FREE") {
      return NextResponse.json({ error: "El pedido requiere un pago." }, { status: 400 });
    }
    // Crear orden pendiente
    const order = await (
      await import("@/lib/checkout/course-orders")
    ).createCourseCatalogOrder({
      userId: session.user.id,
      orderNumber: reference,
      orderType: "COURSE",
      itemId: courseIds.join(","),
      itemName: orderName,
      amount: finalAmount,
      originalAmount: subtotal,
      discountAmount: discountAmount > 0 ? discountAmount : null,
      discountCodeId: discountCodeId || null,
      discountCode: discountCodeValue?.toUpperCase() || null,
      currency,
      paymentMethod: getPaymentMethodEnum(paymentMethod),
      paymentStatus: "PENDING",
      metadata: {
        courseIds,
        items: serverItems.map((i) => ({ id: i.courseId, name: i.courseName, price: i.price })),
        ...(breb ? { brebSimulation: breb.simulation } : {}),
        ...(installmentPlanMeta ? { installmentPlan: installmentPlanMeta } : {}),
      },
    }, prisma, reserveDiscount);

    if (paymentMethod === "breb_manual" || paymentMethod === "other_manual") {
      await allowOrderInBrowser(order.orderNumber);
      const page = paymentMethod === "other_manual" ? "otro-medio" : "breb-pending";
      return NextResponse.json({
        success: true,
        reference: order.orderNumber,
        redirectUrl: `/pago/${page}?ref=${encodeURIComponent(order.orderNumber)}`,
      });
    }
    {
      const appUrl = getAppUrl();
      // PayPal (Internacional - COP/USD)
      const paypalResult = await createPayPalOrder({
        amount: finalAmount,
        currency: currency as "USD" | "COP",
        description: `${orderName} - Academia Energía y Divinidad`,
        reference,
        returnUrl: `${appUrl}/pago/confirmacion?ref=${reference}`,
        cancelUrl: `${appUrl}/pago/cancelado?ref=${reference}`,
        customerEmail: session.user.email,
      });

      if (!paypalResult.success || !paypalResult.approvalUrl) {
        await prisma.order.update({
          where: { id: order.id },
          data: { paymentStatus: "FAILED" },
        });

        return NextResponse.json(
          { error: paypalResult.error || "Error al procesar pago" },
          { status: 400 }
        );
      }

      // Actualizar orden con ID de PayPal
      await prisma.order.update({
        where: { id: order.id },
        data: {
          metadata: {
            ...(order.metadata as object),
            paypalOrderId: paypalResult.orderId,
          },
        },
      });

      return NextResponse.json({
        success: true,
        reference,
        approvalUrl: paypalResult.approvalUrl,
      });
    }
  } catch (error) {
    if (error instanceof Error && error.name === "DiscountLimitError") {
      return NextResponse.json({error: error.message}, {status: 409});
    }
    console.error("Error in cart checkout:", error);
    return NextResponse.json({ error: "Error al procesar el pedido" }, { status: 500 });
  }
}

function getPaymentMethodEnum(method: PaymentMethod) {
  switch (method) {
    case "other_manual":
      return "OTHER_MANUAL";
    case "breb_manual":
      return "BREB_MANUAL";
    case "FREE":
      return "FREE";
    case "paypal_direct":
      return "PAYPAL_DIRECT";
    case "paypal_card":
      return "PAYPAL_CARD";
    default:
      return "PAYPAL_DIRECT";
  }
}
