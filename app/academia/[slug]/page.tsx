import { Metadata } from "next";
import { notFound } from "next/navigation";

import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { auth } from "@/lib/auth";
import { canViewPrivateCourse } from "@/lib/services/course-invitations";
import { getInstallmentOfferConfig } from "@/lib/services/installment-config";
import { client } from "@/sanity/lib/client";
import { sanityFetch } from "@/sanity/lib/fetch";
import { COURSE_BY_SLUG_QUERY, COURSES_QUERY } from "@/sanity/lib/queries";

import { CourseDetailClient } from "./CourseDetailClient";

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
    .fetch<any>(COURSE_BY_SLUG_QUERY, { slug }, { cache: "no-store" });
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
    description: course.shortDescription || course.description?.slice(0, 160),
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

  const installments = await getInstallmentOfferConfig("course", course._id);

  // Calculate lesson count
  let lessonCount = 0;
  if (course.courseType === "simple" && course.simpleLesson) {
    lessonCount = 1;
  } else if (course.modules) {
    lessonCount = course.modules.reduce((acc: number, m: any) => acc + (m.lessons?.length || 0), 0);
  }

  return (
    <>
      <Header session={session} />
      <main className="min-h-screen bg-white">
        <CourseDetailClient course={{ ...course, installments, lessonCount }} />
      </main>
      <Footer />
    </>
  );
}
