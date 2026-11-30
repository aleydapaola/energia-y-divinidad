import { useEffect, useRef, useState } from "react";
import { useDocumentOperation, useDocumentStore, useDocumentPairPermissions, type DuplicateDocumentActionComponent } from "sanity";
import { useRouter } from "sanity/router";

import { newAcademyDocumentId } from "../lib/academy-document-policy";

/** Reuse Sanity's duplicate operation, explicitly supplying a protected destination. */
export const ProtectedAcademyDuplicateAction: DuplicateDocumentActionComponent = (props) => {
  const { duplicate } = useDocumentOperation(props.id, props.type, props.release);
  const [permissions, permissionsLoading] = useDocumentPairPermissions({ id: props.id, type: props.type, version: props.release, permission: "duplicate" });
  const store = useDocumentStore();
  const { navigateIntent } = useRouter();
  const subscription = useRef<{ unsubscribe(): void } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => subscription.current?.unsubscribe(), []);
  return {
    label: busy ? "Duplicando…" : "Duplicar",
    disabled: busy || permissionsLoading || !permissions?.granted || Boolean(duplicate.disabled),
    title: error || "Crear una copia protegida",
    onHandle: () => {
      const targetId = newAcademyDocumentId();
      setBusy(true); setError("");
      subscription.current?.unsubscribe();
      subscription.current = store.pair.operationEvents(props.id, props.type).subscribe((event) => {
        if (event.op !== "duplicate") { return; }
        subscription.current?.unsubscribe();
        setBusy(false);
        if (event.type === "error") { setError("No se pudo duplicar. Comprueba tus permisos e inténtalo de nuevo."); return; }
        navigateIntent("edit", { id: targetId, type: props.type });
        props.onComplete();
      });
      try {
        duplicate.execute(targetId, { mapDocument: props.mapDocument });
      } catch {
        subscription.current?.unsubscribe();
        setBusy(false);
        setError("No se pudo duplicar. Comprueba tus permisos e inténtalo de nuevo.");
      }
    },
  };
};
ProtectedAcademyDuplicateAction.action = "duplicate";
