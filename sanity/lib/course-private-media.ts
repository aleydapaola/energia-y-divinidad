import { academyDocumentTypes, academyProtectedDocumentsEnabled, isProtectedAcademyId, publishedAcademyId } from "./academy-document-policy";

import type { ValidationContext } from "sanity";

type SanitySource = ReturnType<ReturnType<ValidationContext["getClient"]>["withConfig"]>;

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

const mediaWarning =
  "Esta formación privada incluye vídeos externos (p. ej. YouTube) o archivos/imágenes alojados en Sanity. El acceso al curso sigue protegido por matrícula en la web; usa YouTube oculto para vídeos largos y evita subir archivos muy pesados a Sanity para mantener el plan gratuito.";
const legacyIdWarning =
  "Esta formación privada conserva identificadores clásicos para no afectar a los alumnos actuales. El acceso sigue protegido por matrícula en la web.";
const publicDatasetWarning =
  "Este entorno usa un dataset público de Sanity (plan gratuito). El acceso a la formación sigue protegido por matrícula en la web.";

async function isLinkedToPrivateCourse(
  document: Record<string, unknown>,
  source: SanitySource
): Promise<{ linked: boolean; error?: string }> {
  if (document._type === "course") {
    return { linked: document.visibility === "private" };
  }
  const id = publishedAcademyId(String(document._id || ""));
  let ancestors = id ? [id] : [];
  const seenAncestors = new Set<string>();
  let linked = false;
  while (ancestors.length && !linked) {
    const ids = ancestors.filter((item) => !seenAncestors.has(item));
    if (!ids.length) { break; }
    ids.forEach((item) => seenAncestors.add(item));
    if (seenAncestors.size > 2000) {
      return { linked: false, error: "No se pudo completar la comprobación de referencias privadas." };
    }
    const parents = await source.fetch<{ _id: string; _type: string; visibility?: string }[]>(
      '*[_type in ["course", "courseModule", "courseLesson", "quiz", "certificate"] && references($ids)]{_id,_type,visibility}',
      { ids }
    );
    linked = parents.some((parent) => parent._type === "course" && parent.visibility === "private");
    ancestors = parents.map((parent) => publishedAcademyId(parent._id));
  }
  return { linked };
}

async function collectReferencedAcademyDocuments(
  document: Record<string, unknown>,
  source: SanitySource
): Promise<{
  children: Array<Record<string, unknown> & { _id: string; _type: string }>;
  error?: string;
}> {
  const seen = new Set<string>();
  const children: Array<Record<string, unknown> & { _id: string; _type: string }> = [];
  let pending = references(document);
  // Walk only actual content documents; bounded by unique document IDs, never assets.
  while (pending.length) {
    const ids = [...new Set(pending)].filter((item) => !seen.has(item));
    if (!ids.length) { break; }
    ids.forEach((item) => seen.add(item));
    if (seen.size > 2000) {
      return { children, error: "Divide la revisión de esta formación antes de publicar." };
    }
    const documents = await source.getDocuments(ids);
    pending = [];
    for (const child of documents) {
      if (!child) {
        return {
          children,
          error: "Hay contenido referenciado que todavía no está publicado o no se puede comprobar.",
        };
      }
      if (!academyDocumentTypes.has(child._type)) { continue; }
      children.push(child);
      pending.push(...references(child));
    }
  }
  return { children };
}

export async function validatePrivateCourseMedia(value: unknown, context: ValidationContext) {
  if (!value || typeof value !== "object") { return true; }
  const document = value as Record<string, unknown>;
  const source = context.getClient({ apiVersion: "2024-01-01" }).withConfig({ useCdn: false, perspective: "raw" });
  try {
    const protectedPaths = academyProtectedDocumentsEnabled();
    const id = publishedAcademyId(String(document._id || ""));
    if (protectedPaths && academyDocumentTypes.has(String(document._type)) && !isProtectedAcademyId(id)) {
      // Existing published documents remain editable without migrating active enrollments.
      // Brand-new root documents (including accidental unprotected duplicates) stay blocked.
      const existing = id ? await source.getDocument(id) : null;
      if (!existing) { return "Crea este contenido desde la opción protegida de Academia antes de publicarlo."; }
    }
    const privacy = await isLinkedToPrivateCourse(document, source);
    if (privacy.error) { return privacy.error; }
    if (!privacy.linked) { return true; }

    const traversal = await collectReferencedAcademyDocuments(document, source);
    if (traversal.error) { return traversal.error; }
    return true;
  } catch {
    return "No se pudo verificar la privacidad de los contenidos. Reintenta antes de publicar.";
  }
}

export async function warnPrivateCourseMedia(value: unknown, context: ValidationContext) {
  if (!value || typeof value !== "object") { return true; }
  const document = value as Record<string, unknown>;
  const source = context.getClient({ apiVersion: "2024-01-01" }).withConfig({ useCdn: false, perspective: "raw" });
  try {
    const privacy = await isLinkedToPrivateCourse(document, source);
    if (privacy.error || !privacy.linked) { return true; }

    const protectedPaths = academyProtectedDocumentsEnabled();
    const id = publishedAcademyId(String(document._id || ""));
    const traversal = await collectReferencedAcademyDocuments(document, source);
    const warnings: string[] = [];

    if (protectedPaths) {
      const hasLegacyIds =
        !isProtectedAcademyId(id) ||
        traversal.children.some((child) => !isProtectedAcademyId(child._id));
      if (hasLegacyIds) {
        warnings.push(legacyIdWarning);
      }
    } else if (typeof source.datasets?.list === "function") {
      const datasets = await source.datasets.list();
      if (datasets.find((item) => item.name === source.config().dataset)?.aclMode !== "private") {
        warnings.push(publicDatasetWarning);
      }
    }

    const hasMedia =
      hasPublicCourseMedia(document) ||
      traversal.children.some((child) => hasPublicCourseMedia(child));
    if (hasMedia) {
      warnings.push(mediaWarning);
    }

    return warnings.length ? warnings.join(" ") : true;
  } catch {
    return true;
  }
}
