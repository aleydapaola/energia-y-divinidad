"use client";
import { useCallback, useEffect, useState } from "react";

type Invitation = {
  id: string;
  email: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
};
function invitationStatus(item: Invitation) {
  if (item.acceptedAt) {
    return "Aceptada";
  }
  if (item.revokedAt) {
    return "Revocada";
  }
  if (new Date(item.expiresAt) <= new Date()) {
    return "Caducada";
  }
  return "Pendiente";
}

export function CourseInvitations({ courseId }: { courseId: string }) {
  const [email, setEmail] = useState("");
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = useCallback(async () => {
    const response = await fetch(
      `/api/admin/courses/invitations?courseId=${encodeURIComponent(courseId)}`
    );
    if (!response.ok) {
      throw new Error("No se pudieron cargar las invitaciones.");
    }
    setInvitations((await response.json()).invitations);
  }, [courseId]);
  useEffect(() => {
    void reload().catch((error: Error) => setMessage(error.message));
  }, [reload]);
  async function change(id?: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/courses/invitations${id ? `?id=${encodeURIComponent(id)}` : ""}`,
        {
          method: id ? "DELETE" : "POST",
          headers: { "Content-Type": "application/json" },
          body: id ? undefined : JSON.stringify({ courseId, email }),
        }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "La invitación ya ha cambiado.");
      }
      if (data.path) {
        setLink(new URL(data.path, window.location.origin).href);
        setCopied(false);
      }
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4 rounded-xl border bg-white p-4 sm:p-6">
      <h2 className="text-xl font-semibold">Invitaciones individuales</h2>
      <p className="text-sm">
        La persona deberá iniciar sesión y verificar este correo. El enlace caduca en siete días.
      </p>
      <label className="block">
        Correo del alumno
        <input
          type="email"
          className="w-full min-h-11 rounded-lg border p-2"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <button
        className="min-h-11 rounded-lg border px-4"
        disabled={busy}
        onClick={() => void change()}
      >
        Generar invitación
      </button>
      {link && (
        <div className="space-y-2">
          <label className="block text-sm font-medium text-gray-700 font-dm-sans">
            Enlace para compartir
            <input
              readOnly
              className="mt-1 w-full min-h-11 rounded-lg border border-gray-300 bg-gray-50 p-2 text-sm font-dm-sans"
              value={link}
              onFocus={(event) => event.target.select()}
            />
          </label>
          <button
            type="button"
            className="min-h-11 inline-flex items-center justify-center rounded-lg bg-[#8A4BAF] hover:bg-[#654177] px-4 text-sm font-medium text-white font-dm-sans transition-colors"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(link)
                .then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2500);
                })
                .catch(() => {
                  setMessage("Selecciona y copia el enlace manualmente.");
                });
            }}
          >
            {copied ? "Enlace copiado" : "Copiar enlace"}
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      <ul className="space-y-3">
        {invitations.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
          >
            <span className="break-all">
              {item.email} · {invitationStatus(item)}
            </span>
            {!item.acceptedAt && !item.revokedAt && (
              <button
                className="min-h-11 rounded-lg border px-3"
                disabled={busy}
                onClick={() => void change(item.id)}
              >
                Revocar
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
