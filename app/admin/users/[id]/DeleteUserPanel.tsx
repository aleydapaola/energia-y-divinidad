"use client";

import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface DeleteUserPanelProps {
  userId: string;
  userEmail: string;
  userName: string | null;
  deletedAt: string | null;
  deletionReason: string | null;
  isCurrentAdmin: boolean;
  ordersCount: number;
  bookingsCount: number;
  subscriptionsCount: number;
  paidSubscriptionBlocking: {
    id: string;
    status: string;
    currentPeriodEnd: string;
  } | null;
  upcomingPaidBookingsCount: number;
  activePaidEntitlementsCount: number;
}

export function DeleteUserPanel({
  userId,
  userEmail,
  userName,
  deletedAt,
  deletionReason,
  isCurrentAdmin,
  ordersCount,
  bookingsCount,
  subscriptionsCount,
  paidSubscriptionBlocking,
  upcomingPaidBookingsCount,
  activePaidEntitlementsCount,
}: DeleteUserPanelProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [reason, setReason] = useState("");
  const [confirmRevokePaidAccess, setConfirmRevokePaidAccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (deletedAt) {
    return (
      <div className="bg-red-50 rounded-xl border border-red-200 p-4 sm:p-6 space-y-2">
        <div className="flex items-center gap-2 text-red-800">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <h2 className="font-gazeta text-lg">Usuario eliminado</h2>
        </div>
        <p className="text-sm text-red-700 font-dm-sans">
          Esta cuenta fue desactivada el{" "}
          {new Date(deletedAt).toLocaleDateString("es-CO", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
          . No puede iniciar sesión ni recibir campañas, pero su historial de pedidos, reservas y
          membresías se conserva intacto.
        </p>
        {deletionReason && (
          <p className="text-xs text-red-700 font-dm-sans bg-white/70 rounded-lg px-3 py-2 border border-red-200 break-words">
            <span className="font-semibold">Motivo:</span> {deletionReason}
          </p>
        )}
      </div>
    );
  }

  async function handleDelete(event: React.FormEvent) {
    event.preventDefault();
    if (confirmEmail.trim().toLowerCase() !== userEmail.toLowerCase()) {
      setError("Escribe el correo exacto del usuario para confirmar.");
      return;
    }
    if (reason.trim().length < 3) {
      setError("Indica un motivo (mínimo 3 caracteres).");
      return;
    }
    if (activePaidEntitlementsCount > 0 && !confirmRevokePaidAccess) {
      setError(
        "Debes confirmar expresamente el cierre de los accesos pagados vigentes antes de eliminar."
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmEmail: confirmEmail.trim(),
          reason: reason.trim(),
          confirmRevokePaidAccess,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || "No se pudo eliminar el usuario.");
        return;
      }

      setOpen(false);
      router.refresh();
    } catch {
      setError("No se pudo eliminar el usuario.");
    } finally {
      setSubmitting(false);
    }
  }

  const canDelete = !isCurrentAdmin && !paidSubscriptionBlocking && upcomingPaidBookingsCount === 0;

  return (
    <>
      <div className="bg-white rounded-xl border border-red-200 p-4 sm:p-6 space-y-3">
        <h2 className="font-gazeta text-lg text-red-700 flex items-center gap-2">
          <Trash2 className="w-5 h-5" />
          Eliminar usuario
        </h2>
        <p className="text-xs sm:text-sm text-gray-600 font-dm-sans">
          Desactiva el acceso de esta cuenta <strong>conservando intactos</strong> sus pedidos (
          {ordersCount}), reservas ({bookingsCount}) y membresías ({subscriptionsCount}). Si el
          usuario tiene servicios o membresías pagadas vigentes, debe poder continuar hasta donde
          haya pagado.
        </p>

        {isCurrentAdmin && (
          <p className="text-xs text-gray-500 font-dm-sans">
            No puedes eliminar tu propia cuenta de administración.
          </p>
        )}

        {paidSubscriptionBlocking && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 font-dm-sans space-y-1.5">
            <p>
              Tiene una membresía pagada vigente hasta el{" "}
              <strong>
                {new Date(paidSubscriptionBlocking.currentPeriodEnd).toLocaleDateString("es-CO", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </strong>
              . Debe poder continuar hasta el fin de lo pagado antes de eliminar la cuenta.
            </p>
            <Link
              href={`/admin/subscriptions/${paidSubscriptionBlocking.id}`}
              className="inline-block font-semibold text-[#654177] underline"
            >
              Ver membresía
            </Link>
          </div>
        )}

        {upcomingPaidBookingsCount > 0 && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 font-dm-sans">
            Tiene <strong>{upcomingPaidBookingsCount}</strong> sesión(es) o evento(s) ya pagados y
            confirmados pendientes. Debe poder completarlos antes de eliminar la cuenta.
          </div>
        )}

        <button
          type="button"
          disabled={!canDelete}
          onClick={() => {
            setConfirmEmail("");
            setReason("");
            setConfirmRevokePaidAccess(false);
            setError(null);
            setOpen(true);
          }}
          className="w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-dm-sans"
        >
          <Trash2 className="w-4 h-4" />
          Eliminar usuario
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <form
            onSubmit={handleDelete}
            className="bg-white rounded-xl p-5 sm:p-6 max-w-md w-full space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-gazeta text-xl text-red-700">Confirmar eliminación</h3>
                <p className="text-xs text-gray-500 font-dm-sans mt-0.5 break-all">
                  {userName ? `${userName} (${userEmail})` : userEmail}
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-gray-50 border border-gray-200 p-3 space-y-2 text-xs font-dm-sans text-gray-700">
              <p className="font-semibold text-gray-900">Qué ocurrirá:</p>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  <strong>Se conservarán intactos:</strong> {ordersCount} pedido(s), {bookingsCount}{" "}
                  reserva(s) y {subscriptionsCount} membresía(s) para historial y contabilidad.
                </li>
                <li>
                  <strong>Se desactivarán:</strong> el inicio de sesión, sesiones abiertas y envío
                  de futuras campañas.
                </li>
                <li>
                  <strong>Reservas pendientes no confirmadas:</strong> si tiene reservas futuras sin
                  confirmar, pasarán a canceladas.
                </li>
              </ul>
            </div>

            {activePaidEntitlementsCount > 0 && (
              <label className="flex items-start gap-2.5 rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 font-dm-sans cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmRevokePaidAccess}
                  onChange={(e) => {
                    setConfirmRevokePaidAccess(e.target.checked);
                    setError(null);
                  }}
                  className="mt-0.5 shrink-0"
                />
                <span>
                  Este usuario tiene <strong>{activePaidEntitlementsCount}</strong> formación(es) o
                  producto(s) pagados vigentes. Confirmo que el usuario solicitó cerrar su cuenta y
                  entiende que perderá el acceso a la plataforma.
                </span>
              </label>
            )}

            <div>
              <label
                htmlFor="delete-user-reason"
                className="block text-sm font-medium text-gray-700 font-dm-sans mb-1"
              >
                Motivo de la eliminación
              </label>
              <textarea
                id="delete-user-reason"
                required
                minLength={3}
                maxLength={500}
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError(null);
                }}
                placeholder="Ej. Solicitud del usuario / cuenta duplicada..."
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400 font-dm-sans text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="delete-user-confirm-email"
                className="block text-sm font-medium text-gray-700 font-dm-sans mb-1"
              >
                Escribe <span className="font-mono text-xs break-all">{userEmail}</span> para
                confirmar
              </label>
              <input
                id="delete-user-confirm-email"
                type="email"
                required
                value={confirmEmail}
                onChange={(e) => {
                  setConfirmEmail(e.target.value);
                  setError(null);
                }}
                placeholder={userEmail}
                className="w-full min-h-11 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400 font-dm-sans text-sm"
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-dm-sans">
                {error}
              </p>
            )}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setOpen(false)}
                className="flex-1 min-h-11 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-dm-sans text-sm transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 min-h-11 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-dm-sans text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Eliminando...
                  </>
                ) : (
                  "Eliminar definitivamente"
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
