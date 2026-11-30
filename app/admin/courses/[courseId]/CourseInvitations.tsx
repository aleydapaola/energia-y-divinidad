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
        <label className="block">
          Enlace para compartir
          <input
            readOnly
            className="w-full min-h-11 rounded-lg border p-2"
            value={link}
            onFocus={(event) => event.target.select()}
          />
        </label>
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
