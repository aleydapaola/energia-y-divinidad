/** Content types share the same schemas regardless of public/private visibility. */
export const academyDocumentTypes = new Set(["course", "courseModule", "courseLesson", "quiz", "certificate"]);

export function publishedAcademyId(id: string) {
  return id.replace(/^drafts\./, "");
}

/** Never mistake a draft of an ordinary root ID for a protected published ID. */
export function isProtectedAcademyId(id: unknown): id is string {
  return typeof id === "string" && /^academy\.[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(publishedAcademyId(id)) &&
    publishedAcademyId(id).length <= 128 && !id.includes("..");
}

export function newAcademyDocumentId() {
  return `academy.${crypto.randomUUID()}`;
}

export function academyProtectedDocumentsEnabled() {
  return (process.env.NEXT_PUBLIC_ACADEMIA_PROTECTED_DOCUMENTS ?? process.env.SANITY_STUDIO_ACADEMIA_PROTECTED_DOCUMENTS) === "true";
}
