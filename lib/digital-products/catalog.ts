import {
  type ProductOfferDetails,
  type ProductOfferModality,
  resolveProductPresentation,
} from "@/lib/digital-products/offer-presentation";
import { pricingProjection } from "@/sanity/lib/projections";

export interface CatalogProduct {
  _id: string;
  title: string;
  slug?: { current?: string };
  productType?: string;
  offerModality?: ProductOfferModality | string | null;
  offerDetails?: ProductOfferDetails | null;
  digitalDeliveryVersion?: number;
  hasPrivateFiles?: boolean;
  shortDescription?: string;
  whatYouGet?: string[];
  coverUrl?: string;
  coverAlt?: string;
  fileContentTypes?: string[];
  price?: number;
  priceUSD?: number;
  isFree?: boolean;
}

const catalogFilter = `_type == "product" && published == true && status == "active" && productType in ["digital","ebook","audio","course"]`;

// Only public card metadata: never project file references or delivery URLs.
export const productDeliveryProjection = `productType, offerModality, offerDetails{deliverySummary, startInstructions, accountPurpose, includesDriveAccess}, digitalDeliveryVersion,
  "hasPrivateFiles": count(coalesce(privateDigitalFiles, [])) > 0`;

const catalogProjection = `{
  _id, title, slug, shortDescription, whatYouGet,
  ${productDeliveryProjection},
  "coverUrl": images[0].asset->url,
  "coverAlt": images[0].alt,
  "fileContentTypes": array::unique(coalesce(privateDigitalFiles[].contentType, []) + coalesce(digitalFiles[].asset->mimeType, [])),
  ${pricingProjection}
}`;

export const PRODUCT_CATALOG_QUERY = `*[${catalogFilter}]${catalogProjection}`;

// Only editorial picks, in the order chosen in Studio; no unselected fillers.
export const HOME_PRODUCTS_QUERY = `*[${catalogFilter} && featured == true]
  | order(coalesce(displayOrder, 2147483647) asc, title asc, _id asc)
  [0...4]${catalogProjection}`;

export function productHref(product: CatalogProduct): string {
  return `/productos/${encodeURIComponent(product.slug?.current || product._id)}`;
}

export function productPrices(product: CatalogProduct): string[] {
  if (product.isFree) {
    return ["Gratis"];
  }
  return [
    product.price ? `${product.price.toLocaleString("es-CO")} COP · Bre-B / Global66` : "",
    product.priceUSD ? `${product.priceUSD} USD · PayPal` : "",
  ].filter(Boolean);
}

export function productDeliveryLabel(product: {
  isFree?: boolean;
  offerModality?: ProductOfferModality | string | null;
  offerDetails?: ProductOfferDetails | null;
  digitalDeliveryVersion?: number;
  hasPrivateFiles?: boolean;
  productType?: string;
  fileContentTypes?: string[];
}): string | null {
  return resolveProductPresentation(product).deliveryLabel;
}

export function productFormat(product: CatalogProduct): string | null {
  return resolveProductPresentation(product).badge;
}
