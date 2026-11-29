"use client";

import { Check, Loader2, Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface UserNameEditorProps {
  userId: string;
  initialName: string | null;
}

export function UserNameEditor({ userId, initialName }: UserNameEditorProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName || "");
  const [editing, setEditing] = useState(!initialName?.trim());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  const hasName = Boolean(initialName?.trim());

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Escribe el nombre y apellidos del usuario.");
      return;
    }

    setSaving(true);
    setError(null);
    setSavedMessage(null);

    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        setError(data.error || "No se pudo actualizar el nombre");
        return;
      }

      setName(data.user?.name || trimmed);
      setEditing(false);
      setSavedMessage(data.message || "Nombre actualizado");
      router.refresh();
    } catch {
      setError("No se pudo actualizar el nombre");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium text-gray-900 font-dm-sans break-words">
            {initialName || "Sin nombre"}
          </p>
          <button
            type="button"
            onClick={() => {
              setName(initialName || "");
              setError(null);
              setSavedMessage(null);
              setEditing(true);
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d8c7e3] bg-[#f8f0f5] px-3 py-1.5 text-xs font-medium text-[#654177] hover:bg-[#efe1eb] transition-colors"
          >
            <Pencil className="h-3.5 w-3.5" />
            {hasName ? "Editar nombre" : "Completar nombre"}
          </button>
        </div>
        {savedMessage && <p className="text-xs text-green-700 font-dm-sans">{savedMessage}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-2">
      <input
        type="text"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        maxLength={160}
        placeholder="Nombre y apellidos"
        aria-label="Nombre y apellidos del usuario"
        disabled={saving}
        className="w-full min-h-11 rounded-lg border border-gray-300 px-3 py-2 text-sm font-dm-sans text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#8A4BAF]"
      />
      {error && <p className="text-xs text-red-600 font-dm-sans">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[#654177] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#563666] disabled:opacity-50 transition-colors"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
          Guardar nombre
        </button>
        {hasName && (
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setName(initialName || "");
              setError(null);
              setEditing(false);
            }}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-3.5 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
