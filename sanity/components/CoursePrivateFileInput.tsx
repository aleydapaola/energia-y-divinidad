import { useEffect, useState } from "react";
import { PatchEvent, set, useClient, useFormValue, type ObjectInputProps } from "sanity";

import { safeFilename } from "../../lib/digital-products/files";

async function uploadCourseDrive(
  file: File,
  documentId: string,
  fileKey: string,
  token: string,
  onProgress: (percent: number) => void
) {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(hash))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
  async function call(body: Record<string, unknown>) {
    const response = await fetch("/api/studio/course-files", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ...body, documentId }),
    });
    if (!response.ok) {
      throw new Error("No se pudo verificar la subida privada en Drive.");
    }
    return response.json();
  }
  const upload = await call({
    action: "start",
    fileKey,
    sha256,
    filename: safeFilename(file.name),
    contentType: file.type || "application/octet-stream",
    size: file.size,
  });
  let status = upload.complete
    ? { complete: true, offset: file.size }
    : await call({ action: "status", id: upload.id });
  while (!status.complete) {
    const start = status.offset as number;
    if (!Number.isSafeInteger(start) || start < 0 || start >= file.size) {
      throw new Error("Estado de subida no válido.");
    }
    const end = Math.min(start + 4 * 1024 * 1024, file.size);
    const url = new URL(upload.sessionUrl);
    if (url.origin !== "https://www.googleapis.com" || url.pathname !== "/upload/drive/v3/files") {
      throw new Error("Destino de Drive no válido.");
    }
    const response = await fetch(url, {
      method: "PUT",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "Content-Range": `bytes ${start}-${end - 1}/${file.size}`,
      },
      body: file.slice(start, end),
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok && response.status !== 308) {
      throw new Error("Se interrumpió la subida. Puedes reintentar con el mismo archivo.");
    }
    status = await call({ action: "status", id: upload.id });
    if (!status.complete && status.offset <= start) {
      throw new Error("Drive no confirmó el bloque. Reintenta con el mismo archivo.");
    }
    onProgress(Math.round((status.offset / file.size) * 100));
  }
  const result = await call({ action: "finalize", id: upload.id });
  onProgress(100);
  return result as {
    fileId: string;
    internalFileRef: string;
    pathname: string;
    originalFilename: string;
    contentType: string;
    size: number;
  };
}

export function CoursePrivateFileInput(props: ObjectInputProps) {
  const client = useClient({ apiVersion: "2024-01-01" });
  const documentId = useFormValue(["_id"]) as string;
  const [limit, setLimit] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/studio/course-files")
      .then((response) => response.json())
      .then((data) => {
        if (active && data.ready) {
          setLimit(data.maximumSizeInBytes);
        }
      })
      .catch(() => {
        if (active) {
          setError("No se pudo comprobar Google Drive privado.");
        }
      });
    return () => {
      active = false;
    };
  }, []);
  async function select(file: File) {
    const { token } = client.config();
    if (!token || !documentId || !limit || file.size < 1 || file.size > limit) {
      setError("Comprueba tu sesión, el borrador guardado y el tamaño máximo permitido (50 MB).");
      return;
    }
    setBusy(true);
    setProgress(0);
    setError("");
    try {
      const fileKey = String(props.id || "course-file")
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .slice(0, 80) || "course-file";
      const result = await uploadCourseDrive(file, documentId, fileKey, token, setProgress);
      props.onChange(
        PatchEvent.from(
          set({
            _type: "coursePrivateFile",
            fileId: result.fileId,
            internalFileRef: result.internalFileRef,
            pathname: result.pathname,
            originalFilename: result.originalFilename,
            contentType: result.contentType,
            size: result.size,
          })
        )
      );
    } catch {
      setError("No se pudo subir el archivo a Google Drive privado. Revisa la conexión y tus permisos.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <p>{props.value?.originalFilename || "Archivo pendiente de subir a Google Drive privado"}</p>
      {!limit && (
        <p role="status">Conecta primero Google Drive privado en este entorno para subir archivos.</p>
      )}
      <label>
        Subir o reemplazar archivo (Google Drive privado)
        <input
          type="file"
          disabled={busy || !limit || props.readOnly}
          style={{ display: "block", maxWidth: "100%", minHeight: 44, padding: "12px 0" }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              void select(file);
            }
            event.target.value = "";
          }}
        />
      </label>
      {busy && <p role="status">Subiendo a Google Drive… {progress} % · Mantén esta ventana abierta.</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
