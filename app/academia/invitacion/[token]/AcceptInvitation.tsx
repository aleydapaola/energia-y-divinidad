"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AcceptInvitation({ token, destination }: { token: string; destination: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function accept() {
    setBusy(true);
    try {
      const response = await fetch("/api/courses/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error);
      }
      router.push(destination);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo continuar.");
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        disabled={busy}
        onClick={() => void accept()}
        className="min-h-11 rounded-lg bg-purple-800 p-3 text-white"
      >
        {busy ? "Abriendo…" : "Aceptar invitación y consultar matrícula"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
