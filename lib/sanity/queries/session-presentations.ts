import { catalogPresentationProjection } from "@/sanity/lib/catalog-presentation";
import { sanityFetch } from "@/sanity/lib/fetch";

import type { CatalogPresentation } from "@/lib/catalog-presentation";

const activeSession = '*[_type == "sessionConfig" && published == true && status == "active"][0]';

export function getSessionPresentationLinks() {
  return sanityFetch<{
    slug: string | null;
    single: boolean;
    pack: boolean;
  } | null>({
    query: `${activeSession}{
      "slug": slug.current,
      "single": presentation.enabled == true && count(presentation.blocks) > 0,
      "pack": packPresentation.enabled == true && count(packPresentation.blocks) > 0
    }`,
    tags: ["session"],
  });
}

export function getSessionPresentation(kind: "presentation" | "packPresentation") {
  return sanityFetch<{
    slug: string | null;
    presentation?: CatalogPresentation | null;
    packPresentation?: CatalogPresentation | null;
  } | null>({
    query: `${activeSession}{"slug": slug.current,${catalogPresentationProjection(kind)}}`,
    tags: ["session"],
  });
}
