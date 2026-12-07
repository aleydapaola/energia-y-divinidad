import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import {
  isServiceProductWithoutDrive,
  resolveProductPresentation,
  type ProductOfferDetails,
  type ProductOfferModality,
} from "@/lib/digital-products/offer-presentation";
import { ownedProductFiles, type LegacyProductFiles } from "@/lib/digital-products/owned-files";
import { client } from "@/sanity/lib/client";

import type { PrivateProductFile } from "@/lib/digital-products/files";
export default async function OwnedProduct({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.id) {
    redirect(`/auth/signin?callbackUrl=${encodeURIComponent(`/mi-cuenta/productos/${id}`)}`);
  }
  const access = await ownedProductFiles(session.user.id, id);
  if (!access) {
    notFound();
  }
  const snapshot = access.snapshots[0];
  type ProductRecord = LegacyProductFiles & {
    title: string;
    digitalDeliveryVersion?: number;
    offerModality?: ProductOfferModality | string | null;
    offerDetails?: ProductOfferDetails | null;
  };
  const catalogMeta = await client.fetch<{
    offerModality?: ProductOfferModality | string | null;
    offerDetails?: ProductOfferDetails | null;
  } | null>(
    `*[_type == "product" && _id == $id][0]{offerModality, offerDetails{deliverySummary, startInstructions, accountPurpose, includesDriveAccess}}`,
    { id }
  );
  const product: ProductRecord | null = snapshot
    ? {
        title: snapshot.title,
        digitalDeliveryVersion: 1,
        ...snapshot.files,
        ...(catalogMeta ?? {}),
      }
    : access.allowCatalogFiles
      ? await client.fetch<ProductRecord | null>(
          `*[_type == "product" && _id == $id][0]{title,digitalDeliveryVersion,offerModality,offerDetails{deliverySummary,startInstructions,accountPurpose,includesDriveAccess},digitalFiles[]{_key,title,description,asset->{url,originalFilename}},privateDigitalFiles[]{_key,title,description,originalFilename,size}}`,
          { id }
        )
      : null;
  if (!product && !access.allowCatalogFiles) {
    redirect("/mi-cuenta/compras");
  }
  if (!product) {
    notFound();
  }
  const serviceWithoutDrive = isServiceProductWithoutDrive(product);
  if (product.digitalDeliveryVersion === 2 && !serviceWithoutDrive) {
    redirect("/mi-cuenta/compras");
  }
  const presentation = resolveProductPresentation(product);
  const hasDownloadableFiles = Boolean(
    product.digitalFiles?.length || product.privateDigitalFiles?.length
  );
  return (
    <section className="bg-white p-6 rounded-2xl space-y-5">
      {presentation.badge && (
        <p className="inline-block rounded-full bg-[#f8f0f5] px-3 py-1 text-xs font-semibold text-[#654177]">
          {presentation.badge}
        </p>
      )}
      <h1 className="text-3xl font-gazeta">{product.title}</h1>
      {serviceWithoutDrive && !hasDownloadableFiles ? (
        <div className="space-y-3 rounded-xl border border-[#8A4BAF]/20 bg-[#f8f0f5]/60 p-4 text-[#654177]">
          <p className="font-semibold">Tu compra está confirmada y registrada en tu cuenta.</p>
          {presentation.deliveryLabel && <p>{presentation.deliveryLabel}</p>}
          {presentation.firstStep && (
            <p>
              <strong>Siguiente paso:</strong> {presentation.firstStep}
            </p>
          )}
        </div>
      ) : (
        <p>Tu pago está verificado. Estos son los archivos de tu compra:</p>
      )}
      {product.privateDigitalFiles?.map((file: PrivateProductFile) => (
        <article key={file._key} className="p-4 rounded-xl border space-y-2 break-words">
          <h2 className="font-semibold">
            {file.title || file.originalFilename || "Archivo digital"}
          </h2>
          {file.description && <p>{file.description}</p>}
          <a
            className="underline inline-block py-3"
            href={`/api/productos/${encodeURIComponent(id)}/archivos/${encodeURIComponent(file._key)}`}
          >
            Descargar archivo
          </a>
        </article>
      ))}
      {product.digitalFiles?.map(
        (file: {
          _key: string;
          title?: string;
          description?: string;
          asset?: { url?: string; originalFilename?: string };
        }) =>
          file.asset?.url && (
            <article key={file._key} className="p-4 rounded-xl border">
              <h2 className="font-semibold">
                {file.title || file.asset.originalFilename || "Archivo digital"}
              </h2>
              <p>{file.description}</p>
              <a
                className="underline inline-block py-3"
                href={file.asset.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Abrir / descargar archivo
              </a>
            </article>
          )
      )}
      {!serviceWithoutDrive && !hasDownloadableFiles && (
        <p>
          Los archivos de este producto todavía no están disponibles. Conserva la confirmación de tu
          pedido.
        </p>
      )}
      <Link className="underline" href="/mi-cuenta/compras">
        Volver a Mis compras
      </Link>
    </section>
  );
}
