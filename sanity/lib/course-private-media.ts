import { academyDocumentTypes, academyProtectedDocumentsEnabled, isProtectedAcademyId, publishedAcademyId } from "./academy-document-policy";

import type { ValidationContext } from "sanity";

/** A private Sanity dataset does not make its asset CDN private. */
export function hasPublicCourseMedia(value: unknown): boolean {
  if (!value || typeof value !== "object") { return false; }
  const object = value as Record<string, unknown>;
  if (typeof object._ref === "string" && /^(image|file)-/.test(object._ref)) { return true; }
  for (const [key, child] of Object.entries(object)) {
    if (["videoUrl", "previewVideoUrl", "recordingUrl", "externalUrl"].includes(key) && typeof child === "string" && child.trim()) { return true; }
    if (hasPublicCourseMedia(child)) { return true; }
  }
  return false;
}
function references(value: unknown): string[] {
  if (!value || typeof value !== "object") { return []; }
  const object = value as Record<string, unknown>;
  if (typeof object._ref === "string" && !/^(image|file)-/.test(object._ref)) { return [object._ref]; }
  return Object.values(object).flatMap(references);
}
const mediaError = "Esta formación privada contiene archivos o medios públicos. Sustitúyelos por archivos protegidos y retira las referencias públicas antes de publicar.";

export async function validatePrivateCourseMedia(value: unknown, context: ValidationContext) {
  if (!value || typeof value !== "object") { return true; }
  const document = value as Record<string, unknown>;
  const source = context.getClient({ apiVersion: "2024-01-01" }).withConfig({ useCdn: false, perspective: "raw" });
  try {
    const protectedPaths = academyProtectedDocumentsEnabled();
    const id = publishedAcademyId(String(document._id || ""));
    if (protectedPaths && academyDocumentTypes.has(String(document._type)) && !isProtectedAcademyId(id)) {
      // Existing public documents keep working. New root documents (including accidental
      // duplicates of confidential documents) may not be published by this editor.
      const existing = id ? await source.getDocument(id) : null;
      if (!existing) { return "Crea este contenido desde la opción protegida de Academia antes de publicarlo."; }
    }
    if (document._type === "course" && document.visibility !== "private") { return true; }
    if (document._type !== "course") {
      const id = String(document._id || "").replace(/^drafts\./, "");
      let ancestors = [id];
      const seenAncestors = new Set<string>();
      let linked = false;
      while (ancestors.length && !linked) {
        const ids = ancestors.filter((item) => !seenAncestors.has(item));
        if (!ids.length) { break; }
        ids.forEach((item) => seenAncestors.add(item));
        if (seenAncestors.size > 2000) { return "No se pudo completar la comprobación de referencias privadas."; }
        const parents = await source.fetch<{ _id: string; _type: string; visibility?: string }[]>(
          '*[_type in ["course", "courseModule", "courseLesson", "quiz", "certificate"] && references($ids)]{_id,_type,visibility}', { ids }
        );
        linked = parents.some((parent) => parent._type === "course" && parent.visibility === "private");
        ancestors = parents.map((parent) => publishedAcademyId(parent._id));
      }
      if (!linked) { return true; }
    }
    let requiresProtectedPaths = false;
    if (protectedPaths) {
      requiresProtectedPaths = true;
      if (!isProtectedAcademyId(id)) {
        return "Este documento conserva un identificador público. Requiere una migración protegida antes de cambiarlo a privado.";
      }
    } else {
      const datasets = await source.datasets.list();
      if (datasets.find((item) => item.name === source.config().dataset)?.aclMode !== "private") {
        return "Antes de publicar una formación privada, configura este dataset como privado y la lectura autenticada del servidor.";
      }
    }
    if (hasPublicCourseMedia(document)) { return mediaError; }
    const seen = new Set<string>();
    let pending = references(document);
    // Walk only actual content documents; bounded by unique document IDs, never assets.
    while (pending.length) {
      const ids = [...new Set(pending)].filter((id) => !seen.has(id));
      if (!ids.length) { break; }
      ids.forEach((id) => seen.add(id));
      if (seen.size > 2000) { return "Divide la revisión de esta formación antes de publicar."; }
      const documents = await source.getDocuments(ids);
      pending = [];
      for (const child of documents) {
        if (!child) { return "Hay contenido referenciado que todavía no está publicado o no se puede comprobar."; }
        if (!academyDocumentTypes.has(child._type)) { continue; }
        if (requiresProtectedPaths && !isProtectedAcademyId(child._id)) {
          return "Una lección, módulo, quiz o certificado usa un identificador público. Protégelo antes de publicar esta formación privada.";
        }
        if (hasPublicCourseMedia(child)) { return mediaError; }
        pending.push(...references(child));
      }
    }
    return true;
  } catch { return "No se pudo verificar la privacidad de los contenidos. Reintenta antes de publicar."; }
}
