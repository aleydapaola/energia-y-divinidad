import { PortableText } from "@portabletext/react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CatalogPresentation, PresentationAction } from "@/components/catalog/CatalogPresentation";
import { DigitalCartButton } from "@/components/products/DigitalCartButton";
import { FreeProductViewer } from "@/components/products/FreeProductViewer";
import { OfferTestimonialsSection } from "@/components/testimonials/OfferTestimonialsSection";
import { auth } from "@/lib/auth";
import { presentationBlocks } from "@/lib/catalog-presentation";
import { productDeliveryProjection } from "@/lib/digital-products/catalog";
import { activeProductEntitlement } from "@/lib/digital-products/drive-delivery";
import { freeProductFiles } from "@/lib/digital-products/free-product";
import {
  productUsesDriveDelivery,
  resolveProductPresentation,
} from "@/lib/digital-products/offer-presentation";
import { prisma } from "@/lib/prisma";
import { getTestimonialsForOffer } from "@/lib/sanity/queries/testimonials";
import { getInstallmentOfferConfig } from "@/lib/services/installment-config";
import { loadTestimonialsSafely } from "@/lib/testimonials";
import { catalogPresentationProjection } from "@/sanity/lib/catalog-presentation";
import { client } from "@/sanity/lib/client";
import { pricingProjection } from "@/sanity/lib/projections";

import { DigitalProductCheckout } from "./DigitalProductCheckout";
const productDetail = `*[_type == "product" && (slug.current == $slug || _id == $slug) &&
  published == true && status == "active" && productType in ["digital","ebook","audio","course"]][0]`;

type ProductPageProps = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await client.fetch<{ title: string; slug: string | null; shortDescription?: string } | null>(
    `${productDetail}{title,"slug": slug.current,shortDescription}`,
    { slug }
  );
  if (!product) {
    return { robots: { index: false, follow: false } };
  }
  return {
    title: `${product.title} | Energía y Divinidad`,
    description: product.shortDescription,
    alternates: product.slug ? { canonical: `/productos/${encodeURIComponent(product.slug)}` } : undefined,
  };
}

export default async function Product({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await client.fetch(
    `${productDetail}{_id,title,shortDescription,description,${productDeliveryProjection},"coverUrl": images[0].asset->url,"coverAlt": images[0].alt,"fileContentTypes": array::unique(coalesce(privateDigitalFiles[].contentType, []) + coalesce(digitalFiles[].asset->mimeType, [])),${pricingProjection},whatYouGet,${catalogPresentationProjection()}}`,
    { slug }
  );
  if (!product) {
    notFound();
  }
  const [session, installments, offerTestimonials] = await Promise.all([
    !product.isFree ? auth() : Promise.resolve(null),
    !product.isFree ? getInstallmentOfferConfig("product", product._id) : Promise.resolve(null),
    loadTestimonialsSafely(() => getTestimonialsForOffer(product._id), {
      surface: "offer_detail",
    }),
  ]);
  const owned =
    session?.user?.id &&
    (await prisma.entitlement.findFirst({
      where: activeProductEntitlement(session.user.id, product._id),
      select: { id: true },
    }));
  const hasPresentation = presentationBlocks(product.presentation).length > 0;
  const presentation = resolveProductPresentation(product);
  const driveDelivery = productUsesDriveDelivery(product);
  const cartItem = {
    id: product._id,
    title: product.title,
    slug,
    price: product.price,
    priceUSD: product.priceUSD,
    installments,
    driveDelivery,
    offerModality: product.offerModality ?? null,
    deliveryKind: presentation.deliveryKind,
    checkoutInstruction: presentation.checkoutInstruction,
  };
  return (
    <main className="bg-[#f8f0f5] min-h-screen p-4 sm:p-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <Link href="/productos" className="inline-flex min-h-11 items-center underline">
          ← Productos y programas
        </Link>
        <section className="bg-white p-6 rounded-2xl space-y-4">
          {product.coverUrl && (
            <Image
              src={product.coverUrl}
              alt={product.coverAlt || product.title}
              width={960}
              height={640}
              className="w-full h-auto rounded-xl"
            />
          )}
          {presentation.badge && (
            <p className="inline-block rounded-full bg-[#f8f0f5] px-3 py-1 text-xs font-semibold text-[#654177]">
              {presentation.badge}
            </p>
          )}
          <h1 className="font-gazeta text-3xl text-[#654177]">{product.title}</h1>
          <p>{product.shortDescription}</p>
          {hasPresentation && <PresentationAction href="#opciones-del-producto">Ver opciones del producto</PresentationAction>}
          {(presentation.deliveryLabel || presentation.firstStep || presentation.accountNote) && (
            <div
              aria-label="Modalidad y primer paso"
              className="rounded-xl border border-[#8A4BAF]/15 bg-[#f8f0f5]/70 p-4 space-y-2 text-sm text-[#654177]"
            >
              {presentation.deliveryLabel && (
                <p>
                  <strong>Qué incluye y entrega:</strong> {presentation.deliveryLabel}
                </p>
              )}
              {presentation.firstStep && (
                <p>
                  <strong>Cómo empieza:</strong> {presentation.firstStep}
                </p>
              )}
              {presentation.accountNote && (
                <p>
                  <strong>Tu cuenta en la web:</strong> {presentation.accountNote}
                </p>
              )}
            </div>
          )}
          {product.description && <PortableText value={product.description} />}
          {product.whatYouGet?.length > 0 && (
            <ul className="list-disc pl-5">
              {product.whatYouGet.map((text: string) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
        </section>
        {hasPresentation && <CatalogPresentation presentation={product.presentation} />}
        <div id={hasPresentation ? "opciones-del-producto" : undefined} className={hasPresentation ? "scroll-mt-24 space-y-6" : "contents"}>
          {product.isFree ? (
            <FreeProductViewer productId={product._id} files={await freeProductFiles(product._id)} />
          ) : owned ? (
            <Link href="/mi-cuenta/compras" className="inline-block min-h-11 py-3 underline">
              Ya tienes este producto en Mis compras
            </Link>
          ) : (
            <>
              <DigitalCartButton product={cartItem} />
              <DigitalProductCheckout driveDelivery={cartItem.driveDelivery} products={[cartItem]} />
            </>
          )}
        </div>
        <OfferTestimonialsSection
          testimonials={offerTestimonials.items}
          heading={`Testimonios sobre ${product.title}`}
          className="pt-6 pb-4"
        />
      </div>
    </main>
  );
}
