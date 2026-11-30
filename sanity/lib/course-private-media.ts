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
    if (document._type === "course" && document.visibility !== "private") { return true; }
    if (["courseLesson", "courseModule"].includes(String(document._type))) {
      const id = String(document._id || "").replace(/^drafts\./, "");
      const modules = await source.fetch<string[]>('*[_type == "courseModule" && references($id)]._id', { id });
      const linked = await source.fetch<string | null>('*[_type == "course" && visibility == "private" && references($ids)][0]._id', { ids: [id, ...modules.map((item) => item.replace(/^drafts\./, ""))] });
      if (!linked) { return true; }
    }
    const datasets = await source.datasets.list();
    if (datasets.find((item) => item.name === source.config().dataset)?.aclMode !== "private") {
      return "Antes de publicar una formación privada, configura este dataset como privado y la lectura autenticada del servidor.";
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
        if (!child || !["courseLesson", "courseModule", "quiz"].includes(child._type)) { continue; }
        if (hasPublicCourseMedia(child)) { return mediaError; }
        pending.push(...references(child));
      }
    }
    return true;
  } catch { return "No se pudo verificar la privacidad de los contenidos. Reintenta antes de publicar."; }
}
