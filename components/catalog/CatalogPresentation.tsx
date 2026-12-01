import { PortableText, type PortableTextComponents } from "@portabletext/react";
import Image from "next/image";
import Link from "next/link";

import {
  type CatalogPresentation as Presentation,
  type PresentationPhoto,
  presentationBlocks,
  presentationLink,
} from "@/lib/catalog-presentation";

const portableTextComponents: PortableTextComponents = {
  block: {
    h3: ({ children }) => (
      <h3 className="font-gazeta text-xl text-[#654177] sm:text-2xl">{children}</h3>
    ),
  },
  list: {
    bullet: ({ children }) => <ul className="list-disc space-y-1 pl-6">{children}</ul>,
    number: ({ children }) => <ol className="list-decimal space-y-1 pl-6">{children}</ol>,
  },
  marks: {
    link: ({ value, children }) => {
      const href = presentationLink(value?.href);
      return href ? (
        <a href={href} className="text-[#4944a4] underline underline-offset-2">{children}</a>
      ) : <>{children}</>;
    },
  },
};

function Photo({ photo }: { photo?: PresentationPhoto | null }) {
  const src = photo?.privateUrl || photo?.url;
  if (!src || !photo?.alt?.trim()) {
    return null;
  }

  return (
    <figure className="min-w-0 space-y-2">
      <Image
        src={src}
        alt={photo.alt}
        width={photo.privateUrl ? 960 : photo.width || 960}
        height={photo.privateUrl ? 640 : photo.height || 640}
        sizes="(max-width: 640px) 90vw, 768px"
        unoptimized={Boolean(photo.privateUrl)}
        className="mx-auto h-auto max-h-[34rem] w-auto max-w-full rounded-xl object-contain"
      />
      {photo.caption && <figcaption className="text-center text-sm text-gray-600">{photo.caption}</figcaption>}
    </figure>
  );
}

export function PresentationAction({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center rounded-lg border border-[#4944a4] px-4 py-2 font-semibold text-[#4944a4] hover:bg-[#f8f0f5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4944a4]"
    >
      {children}
    </Link>
  );
}

export function CatalogPresentation({ presentation }: { presentation?: Presentation | null }) {
  const blocks = presentationBlocks(presentation);
  if (!blocks.length) {
    return null;
  }
  return (
    <div className="min-w-0 space-y-6 font-dm-sans [overflow-wrap:anywhere]">
      {blocks.map((block) => {
        if (block._type === "presentationPhoto") {
          return <Photo key={block._key} photo={block.photo} />;
        }
        if (block._type !== "presentationSection") {
          return null;
        }
        return (
          <section key={block._key} className="space-y-4 rounded-2xl bg-white p-4 sm:p-6">
            <h2 className="font-gazeta text-2xl text-[#654177] sm:text-3xl">{block.title}</h2>
            <div className="space-y-3 leading-relaxed text-gray-700">
              <PortableText value={block.body || []} components={portableTextComponents} />
            </div>
            <Photo photo={block.photo} />
          </section>
        );
      })}
    </div>
  );
}
