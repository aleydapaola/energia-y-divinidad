import Image from "next/image";
import { notFound, redirect } from "next/navigation";

import { CatalogPresentation, PresentationAction } from "@/components/catalog/CatalogPresentation";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { PricingSection } from "@/components/membership/pricing-section";
import { auth } from "@/lib/auth";
import { membershipPresentationHref, presentationBlocks } from "@/lib/catalog-presentation";
import { getUserMembershipTier } from "@/lib/membership-access";
import { getMembershipPresentation } from "@/lib/sanity/queries/membership";

import type { Metadata } from "next";

interface PlanPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PlanPageProps): Promise<Metadata> {
  const { slug } = await params;
  const tier = await getMembershipPresentation(slug);
  if (!tier || !presentationBlocks(tier.presentation).length) {
    return { robots: { index: false, follow: false } };
  }
  return {
    title: tier.seo?.metaTitle || `${tier.name} | Membresía`,
    description: tier.seo?.metaDescription || tier.tagline,
    alternates: { canonical: membershipPresentationHref(slug) },
  };
}

export default async function MembershipPlanPage({ params }: PlanPageProps) {
  const { slug } = await params;
  const tier = await getMembershipPresentation(slug);
  if (!tier) {
    notFound();
  }
  const { presentation, ...plan } = tier;
  if (!presentationBlocks(presentation).length) {
    redirect("/membresia#planes");
  }
  const session = await auth();
  const currentTier = session?.user?.id ? await getUserMembershipTier(session.user.id) : null;

  return (
    <>
      <Header session={session} showSkipLink />
      <main id="contenido-principal" tabIndex={-1} className="bg-[#f8f0f5] px-4 py-8 sm:py-12">
        <div className="mx-auto max-w-3xl space-y-6">
          <PresentationAction href="/membresia#planes">Ver todos los planes</PresentationAction>
          <header className="space-y-4 [overflow-wrap:anywhere]">
            {plan.icon?.asset?.url && (
              <Image src={plan.icon.asset.url} alt={plan.icon.alt || ""} width={96} height={96} className="h-20 w-20 object-contain" />
            )}
            <h1 className="font-gazeta text-4xl text-[#654177] sm:text-5xl">{plan.name}</h1>
            {plan.tagline && <p className="text-lg text-gray-700">{plan.tagline}</p>}
            <PresentationAction href="#opciones-del-plan">Ver opciones del plan</PresentationAction>
          </header>
          <CatalogPresentation presentation={presentation} />
          <section id="opciones-del-plan" className="scroll-mt-24 space-y-6">
            <h2 className="font-gazeta text-2xl text-[#654177]">Opciones del plan</h2>
            <PricingSection
              tiers={[plan]}
              isAuthenticated={Boolean(session?.user?.id)}
              currentTierId={currentTier?.tierId}
              currentTierLevel={currentTier?.tierLevel}
            />
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
