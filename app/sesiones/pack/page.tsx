import { notFound, redirect } from "next/navigation";

import { CatalogPresentation, PresentationAction } from "@/components/catalog/CatalogPresentation";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { auth } from "@/lib/auth";
import { presentationBlocks } from "@/lib/catalog-presentation";
import { getSessionPresentation } from "@/lib/sanity/queries/session-presentations";

import type { Metadata } from "next";

export async function generateMetadata(): Promise<Metadata> {
  const session = await getSessionPresentation("packPresentation");
  return presentationBlocks(session?.packPresentation).length
    ? { title: "Bono de sesiones | Energía y Divinidad", alternates: { canonical: "/sesiones/pack" } }
    : { robots: { index: false, follow: false } };
}

export default async function SessionPackPage() {
  const session = await getSessionPresentation("packPresentation");
  if (!session) {
    notFound();
  }
  if (!presentationBlocks(session.packPresentation).length) {
    redirect("/sesiones#bono");
  }

  return (
    <>
      <Header session={await auth()} showSkipLink />
      <main id="contenido-principal" tabIndex={-1} className="bg-[#f8f0f5] px-4 py-8 sm:py-12">
        <div className="mx-auto max-w-3xl space-y-6">
          <PresentationAction href="/sesiones#bono">Volver a sesiones</PresentationAction>
          <h1 className="font-gazeta text-4xl text-[#654177] sm:text-5xl">Bono de sesiones</h1>
          <CatalogPresentation presentation={session.packPresentation} />
          <PresentationAction href="/contacto">Consultar disponibilidad del bono</PresentationAction>
        </div>
      </main>
      <Footer />
    </>
  );
}
