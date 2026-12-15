import { ShoppingBag, Calendar, Receipt } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DriveBuyerDeliveryControls } from "@/components/checkout/DriveDeliveryControls";
import { auth } from "@/lib/auth";
import { driveEnvironment } from "@/lib/digital-products/drive-config";
import { prisma } from "@/lib/prisma";

export default async function MisComprasPage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/auth/signin?callbackUrl=/mi-cuenta/compras");
  }

  // Obtener todas las órdenes del usuario
  const orders = await prisma.order.findMany({
    where: { userId: session.user.id },
    include: {
      manualPayment: { select: { referenceNumber: true } },
      user: { select: { email: true, emailVerified: true } },
      driveDelivery: { select: { status: true, recipientEmail: true, pendingRecipientEmail: true, environment: true } },
      digitalProducts: { select: { id: true, title: true, productId: true, amount: true, currency: true,
        driveDelivery: { select: { status: true, recipientEmail: true, environment: true } },
      } },
      entitlements: { where: { type: "PRODUCT", revoked: false, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, select: { resourceId: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString("es-CO", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const formatCurrency = (amount: number | any, currency: string) => {
    const num = typeof amount === "number" ? amount : Number(amount);
    if (currency === "USD") {
      return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2 })} USD`;
    }
    return `$${num.toLocaleString("es-CO")} COP`;
  };

  const getStatusBadge = (status: string, method: string, reported: boolean) => {
    switch (status) {
      case "COMPLETED":
        return (
          <span className="px-3 py-1 bg-green-100 text-green-700 rounded-full text-xs font-medium">
            Completado
          </span>
        );
      case "PENDING": {
        let pendingLabel = method === "OTHER_MANUAL" ? "Pendiente de aceptación" : "Pendiente de pago";
        if (method === "BREB_MANUAL") {
          pendingLabel = reported
            ? "Ingreso pendiente de verificación"
            : "Pendiente de transferencia";
        }
        return (
          <span className="px-3 py-1 bg-yellow-100 text-yellow-700 rounded-full text-xs font-medium">
            {pendingLabel}
          </span>
        );
      }
      case "PROCESSING":
        return (
          <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">
            Procesando
          </span>
        );
      case "FAILED":
        return (
          <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-xs font-medium">
            Fallido
          </span>
        );
      case "REFUNDED":
        return (
          <span className="px-3 py-1 bg-purple-100 text-purple-700 rounded-full text-xs font-medium">
            Reembolsado
          </span>
        );
      default:
        return (
          <span className="px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium">
            {status}
          </span>
        );
    }
  };

  const getOrderTypeLabel = (type: string) => {
    switch (type) {
      case "SESSION":
        return "Sesión";
      case "MEMBERSHIP":
        return "Membresía";
      case "EVENT":
        return "Evento";
      case "COURSE":
        return "Curso";
      case "PRODUCT":
        return "Producto";
      case "PREMIUM_CONTENT":
        return "Contenido Premium";
      default:
        return type;
    }
  };

  // Calcular totales
  const completedOrders = orders.filter((o) => o.paymentStatus === "COMPLETED");
  const totalsByCurrency = completedOrders.reduce<Record<string, number>>((totals, order) => {
    totals[order.currency] = (totals[order.currency] || 0) + Number(order.amount);
    return totals;
  }, {});

  const paymentMethodLabel = (method: string) => {
    if (method === "OTHER_MANUAL") {
      return "Otro medio de pago";
    }
    if (method === "BREB_MANUAL") {
      return "Bre-B · Global66";
    }
    if (method.startsWith("PAYPAL")) {
      return "PayPal";
    }
    return method.replaceAll("_", " ");
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h1 className="font-gazeta text-3xl text-[#654177] mb-2">Mis Compras</h1>
        <p className="text-gray-600 font-dm-sans">Historial de todas tus transacciones</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-[#8A4BAF]/10 rounded-full flex items-center justify-center">
              <Receipt className="w-6 h-6 text-[#8A4BAF]" />
            </div>
            <div>
              <p className="text-2xl font-semibold text-[#654177] font-dm-sans">{orders.length}</p>
              <p className="text-sm text-gray-500 font-dm-sans">Total Órdenes</p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
              <ShoppingBag className="w-6 h-6 text-green-600" />
            </div>
            <div>
              <p className="text-2xl font-semibold text-[#654177] font-dm-sans">
                {completedOrders.length}
              </p>
              <p className="text-sm text-gray-500 font-dm-sans">Completadas</p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-[#f8f0f5] rounded-full flex items-center justify-center">
              <span className="text-[#8A4BAF] font-bold font-dm-sans">$</span>
            </div>
            <div>
              {Object.entries(totalsByCurrency).length ? (
                Object.entries(totalsByCurrency).map(([currency, amount]) => (
                  <p key={currency} className="text-lg font-semibold text-[#654177] font-dm-sans">
                    {formatCurrency(amount, currency)}
                  </p>
                ))
              ) : (
                <p className="text-lg font-semibold text-[#654177] font-dm-sans">—</p>
              )}
              <p className="text-sm text-gray-500 font-dm-sans">Total confirmado</p>
            </div>
          </div>
        </div>
      </div>

      {/* Lista de Órdenes */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="font-gazeta text-xl text-[#654177] mb-4">Historial de Órdenes</h2>

        {orders.length > 0 ? (
          <div className="space-y-4">
            {orders.map((order) => {
              const drive = order.driveDelivery;
              const canOpenDrive = !!drive && drive.environment === driveEnvironment() && drive.status === "GRANTED" &&
                !!order.user?.emailVerified && order.user.email?.trim().toLowerCase() === drive.recipientEmail &&
                order.paymentStatus === "COMPLETED" && order.entitlements.some((entitlement) => entitlement.resourceId === order.itemId);
              return (
              <div
                key={order.id}
                className="border border-gray-100 rounded-lg p-4 hover:border-[#8A4BAF]/20 transition-colors"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-[#654177] font-dm-sans">
                        {canOpenDrive ? <a className="inline-block py-3 underline" href={`/api/mi-cuenta/pedidos/${encodeURIComponent(order.id)}/drive`} target="_blank" rel="noopener noreferrer">{order.itemName}</a> : order.digitalProducts.length > 1 ? "Productos digitales" : order.itemName}
                      </h3>
                      <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs font-dm-sans">
                        {getOrderTypeLabel(order.orderType)}
                      </span>
                      {getStatusBadge(
                        order.paymentStatus,
                        order.paymentMethod,
                        !!order.manualPayment?.referenceNumber
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-sm text-gray-500 font-dm-sans">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        {formatDate(order.createdAt)}
                      </span>
                      <span className="break-all text-xs text-gray-500">#{order.orderNumber}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="font-semibold text-[#8A4BAF] font-dm-sans">
                        {formatCurrency(order.amount, order.currency)}
                      </p>
                      <p className="text-xs text-gray-400 font-dm-sans">
                        {paymentMethodLabel(order.paymentMethod)}
                      </p>
                    </div>

                    {order.paymentStatus === "PENDING" && order.paymentMethod === "OTHER_MANUAL" && (
                      <Link
                        className="inline-flex min-h-11 items-center underline"
                        href={`/pago/otro-medio?ref=${encodeURIComponent(order.orderNumber)}`}
                      >
                        Ver solicitud y contactar con Aleyda
                      </Link>
                    )}
                    {order.paymentStatus === "PENDING" && order.paymentMethod === "BREB_MANUAL" && (
                      <Link
                        className="underline"
                        href={`/pago/breb-pending?ref=${order.orderNumber}`}
                      >
                        Ver pedido / comunicar transferencia
                      </Link>
                    )}
                    {order.paymentStatus === "PENDING" &&
                      order.paymentMethod.startsWith("PAYPAL") && (
                        <Link
                          className="underline"
                          href={
                            order.orderType === "MEMBERSHIP"
                              ? "/membresia/pendiente"
                              : `/pago/confirmacion?ref=${encodeURIComponent(order.orderNumber)}`
                          }
                        >
                          {order.orderType === "MEMBERSHIP" ? "Retomar autorización" : "Ver estado"}
                        </Link>
                      )}
                    {drive && !canOpenDrive && <span className="text-sm">{drive.status === "REVOKED" || order.paymentStatus === "REFUNDED" ? "Acceso retirado" : "Acceso pendiente"}</span>}
                    {order.paymentStatus === "COMPLETED" && !drive && !order.digitalProducts.length && (
                      <Link
                        className="underline text-[#654177] py-3"
                        href={
                          order.orderType === "PRODUCT"
                            ? `/mi-cuenta/productos/${encodeURIComponent(order.itemId)}`
                            : order.orderType === "COURSE"
                              ? "/mi-cuenta/cursos"
                              : order.orderType === "SESSION"
                                ? "/mi-cuenta/sesiones"
                                : order.orderType === "EVENT"
                                  ? "/mi-cuenta/eventos"
                                  : "/mi-cuenta"
                        }
                      >
                        Acceder
                      </Link>
                    )}
                  </div>
                </div>
                {order.digitalProducts.length > 0 && <ul className="mt-3 space-y-3">
                  {order.digitalProducts.map((product) => {
                    const delivery = product.driveDelivery;
                    const paid = order.paymentStatus === "COMPLETED";
                    const owned = paid && order.entitlements.some(({ resourceId }) => resourceId === product.productId);
                    const verified = !!order.user?.emailVerified;
                    const driveUrl = delivery && owned && verified && delivery.environment === driveEnvironment() &&
                      delivery.status === "GRANTED" && order.user?.email?.trim().toLowerCase() === delivery.recipientEmail
                      ? `/api/mi-cuenta/pedidos/${encodeURIComponent(order.id)}/drive?producto=${encodeURIComponent(product.productId)}`
                      : null;
                    return <li key={product.id} className="space-y-1 border-t pt-2 break-words">
                      <div className="flex flex-wrap items-center justify-between gap-x-3">
                        <strong>{product.title}</strong>
                        <span>{formatCurrency(product.amount, product.currency)}</span>
                      </div>
                      {driveUrl && <a className="inline-flex min-h-11 items-center underline" href={driveUrl} target="_blank" rel="noopener noreferrer">Abrir en Drive</a>}
                      {owned && !delivery && <Link className="inline-flex min-h-11 items-center underline" href={`/mi-cuenta/productos/${encodeURIComponent(product.productId)}`}>Acceder a los archivos</Link>}
                      {delivery && paid && !driveUrl && <DriveBuyerDeliveryControls orderId={order.id} productId={product.productId}
                        email={order.user?.email || ""} status={delivery.status} paid={owned} verified={verified} />}
                    </li>;
                  })}
                  {order.discountCode && Number(order.discountAmount) > 0 && (
                    <li className="flex flex-wrap justify-between gap-2 border-t pt-2 text-green-800">
                      <span className="break-all">
                        Descuento
                        {(order.metadata as { installmentPlan?: unknown } | null)?.installmentPlan
                          ? " sobre el total"
                          : ""}{" "}
                        ({order.discountCode})
                      </span>
                      <span>−{formatCurrency(order.discountAmount, order.currency)}</span>
                    </li>
                  )}
                </ul>}
                {drive && <DriveBuyerDeliveryControls orderId={order.id} email={order.user?.email || ""} status={drive.status} paid={order.paymentStatus === "COMPLETED"} verified={!!order.user?.emailVerified} />}
              </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-12">
            <ShoppingBag className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500 font-dm-sans mb-2">Aún no tienes compras registradas</p>
            <p className="text-sm text-gray-400 font-dm-sans">
              Tus compras de cursos, eventos, guías digitales y sesiones aparecerán aquí
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
