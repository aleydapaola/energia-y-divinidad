import { academyDocumentTypes, newAcademyDocumentId } from "./academy-document-policy";

import type { NewDocumentOptionsResolver } from "sanity";

/** The ID hint improves creation UX; publication validation is the fail-closed guard. */
export const academyDocumentOptions: NewDocumentOptionsResolver = (previous) => previous.map((item) =>
  academyDocumentTypes.has(item.templateId) ? { ...item, initialDocumentId: newAcademyDocumentId() } : item
);
