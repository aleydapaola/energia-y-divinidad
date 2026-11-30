import { upload } from "@vercel/blob/client";
import { useEffect, useState } from "react";
import { PatchEvent, set, useClient, useFormValue, type ObjectInputProps } from "sanity";

import { courseFilePrefix } from "../../lib/course-files";
import { safeFilename } from "../../lib/digital-products/files";

export function CoursePrivateFileInput(props: ObjectInputProps) {
  const client = useClient({ apiVersion: "2024-01-01" });
  const documentId = useFormValue(["_id"]) as string;
  const [limit, setLimit] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/studio/course-files").then((response) => response.json()).then((data) => {
      if (active && data.ready) { setLimit(data.maximumSizeInBytes); }
    }).catch(() => { if (active) { setError("No se pudo comprobar el almacenamiento."); } });
    return () => { active = false; };
  }, []);
  async function select(file: File) {
    const { token, dataset } = client.config();
    if (!token || !dataset || !documentId || !limit || file.size > limit) {
      setError("Comprueba tu sesión, el borrador y el tamaño permitido del archivo."); return;
    }
    setBusy(true); setError("");
    try {
      const fileId = crypto.randomUUID();
      const result = await upload(`${courseFilePrefix(dataset, documentId)}${fileId}/${encodeURIComponent(safeFilename(file.name))}`, file, {
        access: "private", multipart: true, handleUploadUrl: "/api/studio/course-files",
        clientPayload: JSON.stringify({ documentId }), headers: { Authorization: `Bearer ${token}` },
        contentType: file.type || "application/octet-stream",
      });
      props.onChange(PatchEvent.from(set({ _type: "coursePrivateFile", fileId, pathname: result.pathname,
        originalFilename: safeFilename(file.name), contentType: file.type || "application/octet-stream", size: file.size })));
    } catch { setError("No se pudo subir el archivo. Revisa la conexión y tus permisos."); }
    finally { setBusy(false); }
  }
  return <div style={{ display: "grid", gap: 12 }}>
    <p>{props.value?.originalFilename || "Archivo pendiente de subir"}</p>
    {!limit && <p role="status">El almacenamiento privado debe estar configurado en este entorno.</p>}
    <label>Subir o reemplazar archivo
      <input type="file" disabled={busy || !limit || props.readOnly} style={{ display: "block", maxWidth: "100%", minHeight: 44, padding: "12px 0" }} onChange={(event) => {
        const file = event.target.files?.[0]; if (file) { void select(file); } event.target.value = "";
      }} />
    </label>
    {busy && <p role="status">Subiendo… Mantén esta ventana abierta.</p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
