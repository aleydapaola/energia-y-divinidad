import Link from "next/link";

import { checkoutHoldStatus } from "@/lib/checkout/hold-store";
import { canAccessOrder } from "@/lib/order-access";
import { isProductionEnvironment } from "@/lib/preview-safety";
import { prisma } from "@/lib/prisma";

import { PaymentRequest } from "./PaymentRequest";

export default async function OtherPaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const { ref } = await searchParams;
  const order =
    typeof ref === "string" && ref.length <= 100 && ref
      ? await prisma.order.findUnique({
          where: { orderNumber: ref },
          select: {
            orderNumber: true,
            userId: true,
            paymentMethod: true,
            paymentStatus: true,
            orderType: true,
            itemName: true,
            itemId: true,
            amount: true,
            currency: true,
            digitalProducts: { select: { productId: true } },
            checkoutHold: { select: { state: true, expiresAt: true } },
          },
        })
      : null;
  if (!order || order.paymentMethod !== "OTHER_MANUAL" || !(await canAccessOrder(order))) {
    return (
      <main className="mx-auto max-w-lg px-5 py-16 text-center space-y-4">
        <h1 className="text-2xl">Solicitud no disponible</h1>
        <p>Abre el enlace en el navegador donde hiciste el pedido o inicia sesión con tu cuenta.</p>
        <Link className="inline-block py-3 underline" href="/auth/signin">
          Iniciar sesión
        </Link>
      </main>
    );
  }
  return (
    <PaymentRequest
      key={order.orderNumber}
      reference={order.orderNumber}
      itemName={order.itemName}
      amount={Number(order.amount)}
      currency={order.currency}
      status={order.paymentStatus}
      reservation={checkoutHoldStatus(order.checkoutHold)}
      preview={!isProductionEnvironment()}
      courseIds={order.orderType === "COURSE" ? order.itemId.split(",") : []}
      productIds={order.digitalProducts.map((line) => line.productId)}
    />
  );
}
