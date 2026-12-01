import type { PortableTextBlock } from "@portabletext/types";

export interface PresentationPhoto {
  url?: string | null;
  privateUrl?: string | null;
  alt?: string | null;
  caption?: string | null;
  width?: number | null;
  height?: number | null;
}

export type PresentationBlock =
  | { _key: string; _type: "presentationSection"; title: string; body: PortableTextBlock[]; photo?: PresentationPhoto }
  | { _key: string; _type: "presentationPhoto"; photo?: PresentationPhoto };

export interface CatalogPresentation {
  enabled?: boolean | null;
  blocks?: PresentationBlock[] | null;
}

export function presentationBlocks(presentation?: CatalogPresentation | null): PresentationBlock[] {
  return presentation?.enabled === true ? presentation.blocks ?? [] : [];
}

export function presentationLink(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const link = value.trim();
  if (/[\u0000-\u0020\u007f\\]/.test(link)) {
    return undefined;
  }
  if (/^(\/[^/]|#[\w-])/.test(link)) {
    return link;
  }
  try {
    const url = new URL(link);
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
      return link;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function membershipPresentationHref(slug: string | null | undefined) {
  return slug && !["checkout", "pendiente"].includes(slug)
    ? `/membresia/${encodeURIComponent(slug)}`
    : undefined;
}
