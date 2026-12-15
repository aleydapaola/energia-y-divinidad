"use client";

import { CheckCircle, Clock, Mail, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { CancelUnpaidReservation } from "@/components/pago/CancelUnpaidReservation";
import { useCartStore } from "@/lib/stores/cart-store";
import { useDigitalCartStore } from "@/lib/stores/digital-cart-store";

interface Props {
  reference: string;
  itemName: string;
  amount: number;
  currency: string;
  status: string;
  reservation: { state: string; expiresAt: string; canPay: boolean } | null;
  preview: boolean;
  courseIds: string[];
  productIds: string[];
}

export function PaymentRequest({
  reference,
  itemName,
  amount,
  currency,
  status,
  reservation,
  preview,
  courseIds,
  productIds,
}: Props) {
  const router = useRouter();
  const [expired, setExpired] = useState(false);
  const [showExample, setShowExample] = useState(false);
  const pending = status === "PENDING";
  const paid = status === "COMPLETED";
  const reviewing = status === "PROCESSING" || reservation?.state === "REPORTED";
  const unavailable = reservation && (!reservation.canPay || expired);
  const statuses: Record<string, string> = {
    COMPLETED: "Pago confirmado",
    PROCESSING: "Pago en revisión",
    PENDING: "Solicitud pendiente de aceptación",
  };
  const total = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    minimumFractionDigits: currency === "COP" ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
  const message = `Hola, Aleyda. Te escribo por mi pedido ${reference} de ${total}. `;
  const button =
    "flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#4944a4] px-4 py-3 font-medium";
  useEffect(() => {
    if (paid) {
      courseIds.forEach((id) => useCartStore.getState().removeItem(id));
      productIds.forEach((id) => useDigitalCartStore.getState().removeItem(id));
    }
  }, [paid, courseIds, productIds]);
  useEffect(() => {
    if (!reservation?.canPay) {
      return;
    }
    const timer = setTimeout(
      () => setExpired(true),
      Math.max(0, Date.parse(reservation.expiresAt) - Date.now())
    );
    return () => clearTimeout(timer);
  }, [reservation?.canPay, reservation?.expiresAt]);

  return (
    <main className="min-h-screen bg-[#f8f0f5] px-4 py-8 font-dm-sans text-gray-800">
      <section className="mx-auto max-w-lg space-y-5 rounded-2xl bg-white p-5 shadow-sm sm:p-8 [overflow-wrap:anywhere]">
        <div className="flex items-center gap-3 text-[#654177]">
          {paid ? (
            <CheckCircle className="shrink-0 text-green-700" />
          ) : (
            <Clock className="shrink-0" />
          )}
          <h1 className="font-gazeta text-2xl">{statuses[status] ?? "Solicitud cerrada"}</h1>
        </div>
        <div className="rounded-xl bg-[#f8f0f5] p-4 space-y-1">
          <p>{itemName}</p>
          <p className="text-xl font-semibold text-[#654177]">{total}</p>
          <p className="text-sm">
            Pedido <span className="select-all font-mono">{reference}</span>
          </p>
        </div>
        {paid && (
          <Link
            className={button}
            href={courseIds.length ? "/mi-cuenta/cursos" : "/mi-cuenta/compras"}
          >
            {courseIds.length ? "Ir a mis cursos" : "Ver mis compras"}
          </Link>
        )}
        {!paid && (!pending || reviewing) && (
          <p>
            {reviewing
              ? "Estamos comprobando tu pago. No vuelvas a pagar."
              : "Este pedido ya no admite pagos. Si ya pagaste, contacta con Aleyda."}
          </p>
        )}
        {pending && !reviewing && (
          <>
            {preview && (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                Prueba de Preview. No envíes dinero. Los botones solo muestran el mensaje de
                ejemplo.
              </p>
            )}
            {reservation && (
              <p role="status" className="font-medium text-amber-900">
                {unavailable
                  ? "El plazo de reserva terminó. No pagues. Consulta con Aleyda si queda disponibilidad."
                  : `Guardamos tu hora o plaza hasta las ${new Date(reservation.expiresAt).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit" })} (Colombia). Confirma la disponibilidad con Aleyda antes de pagar.`}
              </p>
            )}
            <p>
              La solicitud no genera ningún cobro.{" "}
              {unavailable ? "" : "Escribe a Aleyda para acordar cómo pagar."}
            </p>
            <p>
              Si ya pagaste, comunícaselo por WhatsApp o correo con el número de pedido y la
              referencia del ingreso. No vuelvas a pagar.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                {
                  name: "WhatsApp",
                  icon: MessageCircle,
                  href: `https://wa.me/573151165921?text=${encodeURIComponent(message)}`,
                },
                {
                  name: "Correo",
                  icon: Mail,
                  href: `mailto:contacto@energiaydivinidad.com?subject=${encodeURIComponent("Pedido " + reference)}&body=${encodeURIComponent(message)}`,
                },
              ].map(({ name, icon: Icon, href }, index) => {
                const style =
                  button + (index === 0 ? " bg-[#4944a4] text-white" : " text-[#4944a4]");
                return preview ? (
                  <button
                    type="button"
                    className={style}
                    key={name}
                    onClick={() => setShowExample(true)}
                  >
                    <Icon size={20} />
                    {name}
                  </button>
                ) : (
                  <a
                    key={name}
                    className={style}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon size={20} />
                    {name}
                  </a>
                );
              })}
            </div>
            {showExample && (
              <p role="status" className="text-sm">
                {message}
              </p>
            )}
            <p>
              Tu compra se activará cuando Aleyda compruebe el ingreso y acepte el pedido. Guarda
              este enlace para consultar el estado.
            </p>
            {reservation?.state === "HELD" && (
              <CancelUnpaidReservation reference={reference} onCancelled={() => router.refresh()} />
            )}
          </>
        )}
        {(pending || reviewing) && (
          <button
            className="w-full min-h-11 underline text-[#4944a4]"
            onClick={() => router.refresh()}
          >
            Actualizar estado
          </button>
        )}
      </section>
    </main>
  );
}
