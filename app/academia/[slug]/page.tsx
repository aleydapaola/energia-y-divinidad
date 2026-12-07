import { Metadata } from "next";
import { notFound } from "next/navigation";

import { CatalogPresentation, PresentationAction } from "@/components/catalog/CatalogPresentation";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { OfferTestimonialsSection } from "@/components/testimonials/OfferTestimonialsSection";
import { auth } from "@/lib/auth";
import { presentationBlocks, type CatalogPresentation as Presentation } from "@/lib/catalog-presentation";
import { getTestimonialsForOffer } from "@/lib/sanity/queries/testimonials";
import { canViewPrivateCourse } from "@/lib/services/course-invitations";
import { getInstallmentOfferConfig } from "@/lib/services/installment-config";
import { loadTestimonialsSafely } from "@/lib/testimonials";
import { client } from "@/sanity/lib/client";
import { COURSE_PRESENTATION_QUERY } from "@/sanity/lib/course-presentation-query";
import { sanityFetch } from "@/sanity/lib/fetch";
import { COURSES_QUERY } from "@/sanity/lib/queries";

import { CourseDetailClient, type CourseDetailClientProps } from "./CourseDetailClient";

export const dynamic = "force-dynamic";

async function authorizedCourse(slug: string, userId?: string) {
  const head = await client.withConfig({ useCdn: false }).fetch<{
    _id: string;
    visibility?: string;
  } | null>('*[_type == "course" && slug.current == $slug && published == true][0]{_id,visibility}', { slug }, { cache: "no-store" });
  if (
    !head ||
    (head.visibility === "private" && (!userId || !(await canViewPrivateCourse(userId, head._id))))
  ) {
    return null;
  }
  return client
    .withConfig({ useCdn: false })
    .fetch<CourseDetailClientProps["course"] & { presentation?: Presentation }>(
      COURSE_PRESENTATION_QUERY,
      { id: head._id, visibility: head.visibility ?? "public" },
      { cache: "no-store" }
    );
}

interface CoursePageProps {
  params: Promise<{ slug: string }>;
}

function decodeSlugParam(slug: string) {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const slug = decodeSlugParam(rawSlug);
  const session = await auth();
  const course = await authorizedCourse(slug, session?.user?.id);

  if (!course) {
    return {
      title: "Curso no encontrado | Academia",
    };
  }

  if (course.visibility === "private") {
    return { title: "Formación privada | Academia", robots: { index: false, follow: false } };
  }
  return {
    title: `${course.title} | Academia`,
    description: course.shortDescription,
    openGraph: {
      title: course.title,
      description: course.shortDescription || "",
      images: course.coverImage ? [course.coverImage] : [],
    },
  };
}

export async function generateStaticParams() {
  // Skip during build if Sanity is not configured
  if (!process.env.NEXT_PUBLIC_SANITY_PROJECT_ID) {
    return [];
  }

  try {
    const courses = await sanityFetch<{ slug: { current: string } }[]>({
      query: COURSES_QUERY,
    });

    return (courses || []).map((course) => ({
      slug: course.slug.current,
    }));
  } catch {
    return [];
  }
}

export default async function CoursePage({ params }: CoursePageProps) {
  const { slug: rawSlug } = await params;
  const slug = decodeSlugParam(rawSlug);
  const session = await auth();

  const course = await authorizedCourse(slug, session?.user?.id);

  if (!course) {
    notFound();
  }

  const { presentation, ...detail } = course;
  const hasPresentation = presentationBlocks(presentation).length > 0;
  const [installments, courseTestimonials] = await Promise.all([
    getInstallmentOfferConfig("course", course._id),
    loadTestimonialsSafely(() => getTestimonialsForOffer(course._id), {
      surface: "offer_detail",
    }),
  ]);

  // Calculate lesson count
  let lessonCount = 0;
  if (course.courseType === "simple" && course.simpleLesson) {
    lessonCount = 1;
  } else if (course.modules) {
    lessonCount = course.modules.reduce((acc, m) => acc + (m.lessons?.length || 0), 0);
  }

  return (
    <>
      <Header session={session} />
      <main className="min-h-screen bg-white">
        <CourseDetailClient
          course={{ ...detail, installments, lessonCount }}
          presentation={hasPresentation ? <CatalogPresentation presentation={presentation} /> : undefined}
          action={hasPresentation ? <PresentationAction href="#opciones-del-curso">Ver opciones del curso</PresentationAction> : undefined}
        />
        <OfferTestimonialsSection
          testimonials={courseTestimonials.items}
          heading={`Experiencias en ${detail.title}`}
          className="bg-[#f8f0f5]/60 px-4 py-14 sm:py-16"
        />
      </main>
      <Footer />
    </>
  );
}
