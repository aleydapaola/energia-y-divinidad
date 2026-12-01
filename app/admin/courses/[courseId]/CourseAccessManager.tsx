"use client";

import { UserPlus, UserMinus, Users, Mail, Calendar, Pencil, Check, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";

interface AccessEntry {
  userId: string;
  userName: string | null;
  userEmail: string | null;
  userImage: string | null;
  grantedAt: Date;
  grantType: string;
  suspendedAt?: Date | string | null;
}

interface CourseAccessManagerProps {
  courseId: string;
  courseTitle: string;
  initialAccessList: AccessEntry[];
}

function parseEmailList(value: string) {
  return value
    .split(/[\s,;]+/)
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

function getDuplicateEmails(value: string) {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const email of parseEmailList(value)) {
    if (seen.has(email)) {
      duplicates.add(email);
    }
    seen.add(email);
  }

  return Array.from(duplicates);
}

export function CourseAccessManager({
  courseId,
  courseTitle,
  initialAccessList,
}: CourseAccessManagerProps) {
  const [accessList, setAccessList] = useState<AccessEntry[]>(initialAccessList);
  const [emails, setEmails] = useState(
    initialAccessList
      .map((entry) => entry.userEmail)
      .filter(Boolean)
      .join("\n")
  );
  const [loading, setLoading] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const duplicateEmails = useMemo(() => getDuplicateEmails(emails), [emails]);

  async function handleSaveStudentName(userId: string) {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setError("Escribe el nombre y apellidos del estudiante.");
      return;
    }

    setSavingName(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "No se pudo actualizar el nombre");
        return;
      }

      const updatedName: string = data.user?.name ?? trimmed;
      setAccessList((prev) =>
        prev.map((entry) => (entry.userId === userId ? { ...entry, userName: updatedName } : entry))
      );
      setEditingUserId(null);
      setEditingName("");
      setSuccess("Nombre del estudiante actualizado correctamente");
    } finally {
      setSavingName(false);
    }
  }

  async function handleGrant(e: React.FormEvent) {
    e.preventDefault();

    if (duplicateEmails.length > 0) {
      setError(`Elimina emails duplicados: ${duplicateEmails.join(", ")}`);
      return;
    }

    if (
      !emails.trim() &&
      !confirm("La lista está vacía. ¿Quieres revocar el acceso a todos los usuarios?")
    ) {
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/admin/courses/${courseId}/access`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emails }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? "Error al otorgar acceso");
        return;
      }

      let successMessage = `Lista guardada: ${data.successCount ?? 0} usuario con acceso`;
      if ((data.successCount ?? 0) !== 1) {
        successMessage = `Lista guardada: ${data.successCount ?? 0} usuarios con acceso`;
      }
      if (data.revokedCount > 0) {
        successMessage += `. ${data.revokedCount} acceso revocado.`;
      }
      if (data.failedCount > 0) {
        successMessage += `. ${data.failedCount} email no se pudo procesar.`;
      }

      setSuccess(successMessage);

      const refreshed = await fetch(`/api/admin/courses/${courseId}/access`);
      if (refreshed.ok) {
        const refreshedList = await refreshed.json();
        setAccessList(refreshedList);
        setEmails(
          refreshedList
            .map((entry: AccessEntry) => entry.userEmail)
            .filter(Boolean)
            .join("\n")
        );
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRevoke(userId: string, userName: string | null) {
    if (!confirm(`¿Revocar acceso de ${userName ?? userId}?`)) {
      return;
    }

    setRevoking(userId);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/admin/courses/${courseId}/access`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "Error al revocar acceso");
        return;
      }

      setAccessList((prev) => {
        const next = prev.filter((u) => u.userId !== userId);
        setEmails(
          next
            .map((entry) => entry.userEmail)
            .filter(Boolean)
            .join("\n")
        );
        return next;
      });
      setSuccess("Acceso revocado correctamente");
    } finally {
      setRevoking(null);
    }
  }

  const formatDate = (date: Date) =>
    new Date(date).toLocaleDateString("es-CO", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Panel izquierdo: añadir acceso */}
      <div className="lg:col-span-1 space-y-4">
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="font-gazeta text-xl text-[#654177] flex items-center gap-2 mb-4">
            <UserPlus className="w-5 h-5" />
            Editar accesos
          </h2>
          <form onSubmit={handleGrant} className="space-y-3">
            <div>
              <label className="block text-sm text-gray-600 font-dm-sans mb-1">
                Lista de emails con acceso
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                <textarea
                  value={emails}
                  onChange={(e) => {
                    setEmails(e.target.value);
                    setError(null);
                    setSuccess(null);
                  }}
                  placeholder={`usuario@email.com
otra.persona@email.com
tercera@email.com`}
                  rows={5}
                  className={`w-full pl-9 pr-3 py-2 border rounded-lg font-dm-sans text-sm focus:outline-none focus:ring-2 focus:border-transparent resize-y ${
                    duplicateEmails.length > 0
                      ? "border-red-300 focus:ring-red-100"
                      : "border-gray-300 focus:ring-[#8A4BAF]"
                  }`}
                />
              </div>
              <p className="text-xs text-gray-400 font-dm-sans mt-1">
                Al guardar, solo los emails que queden en esta lista tendrán acceso al curso.
              </p>
              {duplicateEmails.length > 0 && (
                <p className="text-xs text-red-600 font-dm-sans mt-1">
                  Email duplicado: {duplicateEmails.join(", ")}
                </p>
              )}
            </div>

            {error && (
              <p className="text-sm text-red-600 font-dm-sans bg-red-50 px-3 py-2 rounded-lg">
                {error}
              </p>
            )}
            {success && (
              <p className="text-sm text-green-700 font-dm-sans bg-green-50 px-3 py-2 rounded-lg">
                {success}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || duplicateEmails.length > 0}
              className="w-full bg-[#4944a4] hover:bg-[#3d3a8a] disabled:opacity-50 disabled:cursor-not-allowed text-white font-dm-sans font-semibold py-2 px-4 rounded-lg transition-colors text-sm"
            >
              {loading ? "Guardando lista..." : "Guardar lista de accesos"}
            </button>
          </form>

          <p className="text-xs text-gray-400 font-dm-sans mt-3">
            Si un usuario no existe, se crea su cuenta y recibe un enlace para establecer
            contraseña. Si borras un email de la lista y guardas, se revoca su acceso.
          </p>
        </div>

        {/* Stats */}
        <div className="bg-[#f8f0f5] rounded-xl p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white rounded-lg">
              <Users className="w-5 h-5 text-[#8A4BAF]" />
            </div>
            <div>
              <p className="text-2xl font-bold text-[#4944a4] font-gazeta">{accessList.length}</p>
              <p className="text-sm text-gray-600 font-dm-sans">
                {accessList.length === 1 ? "usuario con acceso" : "usuarios con acceso"}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Panel derecho: lista de usuarios */}
      <div className="lg:col-span-2">
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h2 className="font-gazeta text-xl text-[#654177] flex items-center gap-2 mb-4">
            <Users className="w-5 h-5" />
            Usuarios con acceso a &ldquo;{courseTitle}&rdquo;
          </h2>

          {accessList.length === 0 ? (
            <div className="text-center py-12">
              <Users className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500 font-dm-sans">Ningún usuario tiene acceso todavía.</p>
              <p className="text-sm text-gray-400 font-dm-sans mt-1">
                Usa el formulario para dar acceso por email.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {accessList.map((entry) => (
                <div
                  key={entry.userId}
                  className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  {entry.userImage ? (
                    <Image
                      src={entry.userImage}
                      alt={entry.userName ?? "Usuario"}
                      width={36}
                      height={36}
                      className="rounded-full flex-shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-[#f8f0f5] flex items-center justify-center flex-shrink-0">
                      <span className="text-sm font-semibold text-[#8A4BAF]">
                        {(entry.userName ?? entry.userEmail ?? "?")[0].toUpperCase()}
                      </span>
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    {editingUserId === entry.userId ? (
                      <div className="flex flex-col sm:flex-row gap-2 mb-1.5">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          maxLength={160}
                          placeholder="Nombre y apellidos"
                          aria-label="Nombre y apellidos del estudiante"
                          disabled={savingName}
                          className="flex-1 min-h-10 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-dm-sans text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={savingName}
                            onClick={() => handleSaveStudentName(entry.userId)}
                            className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg bg-[#654177] px-3 text-xs font-semibold text-white hover:bg-[#563666] disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Guardar
                          </button>
                          <button
                            type="button"
                            disabled={savingName}
                            onClick={() => {
                              setEditingUserId(null);
                              setEditingName("");
                            }}
                            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-gray-300 px-2.5 text-xs text-gray-600 hover:bg-gray-50"
                            aria-label="Cancelar edición"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/admin/users/${entry.userId}`}
                          className="font-dm-sans font-medium text-gray-900 hover:text-[#654177] hover:underline text-sm break-all"
                        >
                          {entry.userName?.trim() || entry.userEmail}
                        </Link>
                        {!entry.userName?.trim() && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            Sin nombre
                          </span>
                        )}
                      </div>
                    )}
                    <div className="flex items-center gap-2 flex-wrap">
                      {entry.userName?.trim() && (
                        <p className="text-xs text-gray-500 font-dm-sans break-all">
                          {entry.userEmail}
                        </p>
                      )}
                      <span className="text-gray-300">·</span>
                      <span className="flex items-center gap-1 text-xs text-gray-400 font-dm-sans">
                        <Calendar className="w-3 h-3" />
                        {formatDate(entry.grantedAt)}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                          entry.grantType === "admin"
                            ? "bg-blue-50 text-blue-600"
                            : "bg-green-50 text-green-600"
                        }`}
                      >
                        {entry.grantType === "admin" ? "Admin" : "Compra"}
                      </span>
                      {entry.suspendedAt && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                          Acceso suspendido
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {editingUserId !== entry.userId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUserId(entry.userId);
                          setEditingName(entry.userName ?? "");
                          setError(null);
                          setSuccess(null);
                        }}
                        title={entry.userName?.trim() ? "Editar nombre" : "Completar nombre"}
                        aria-label={entry.userName?.trim() ? "Editar nombre" : "Completar nombre"}
                        className="p-2 text-gray-400 hover:text-[#654177] hover:bg-[#f8f0f5] rounded-lg transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRevoke(entry.userId, entry.userName)}
                      disabled={revoking === entry.userId}
                      title="Revocar acceso"
                      aria-label="Revocar acceso"
                      className="flex-shrink-0 p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
                    >
                      <UserMinus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
