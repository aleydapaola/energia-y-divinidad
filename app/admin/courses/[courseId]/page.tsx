import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { groq } from "next-sanity";

import { getCourseAccessList } from "@/lib/course-access";
import { client } from "@/sanity/lib/client";

import { CourseAccessManager } from "./CourseAccessManager";
import { CourseAgreements } from "./CourseAgreements";
import { CourseInvitations } from "./CourseInvitations";

interface Props {
  params: Promise<{ courseId: string }>;
}

export default async function AdminCourseAccessPage({ params }: Props) {
  const { courseId } = await params;

  const course = await client.fetch(
    groq`*[_type == "course" && _id == $id][0] {
      _id,
      title,
      "slug": slug.current,
      status,
      published,
      "visibility": coalesce(visibility, "public"),
      "coverImage": coverImage.asset->url
    }`,
    { id: courseId }
  );

  if (!course) {
    notFound();
  }

  const accessList = await getCourseAccessList(courseId);

  const statusLabel: Record<string, string> = {
    draft: "Borrador",
    coming_soon: "Próximamente",
    active: "Activo",
    archived: "Archivado",
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-4 min-w-0">
          <Link
            href="/admin/courses"
            className="p-2 text-gray-500 hover:text-[#8A4BAF] hover:bg-[#f8f0f5] rounded-lg transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-gazeta text-2xl sm:text-3xl text-[#654177] break-words">
              {course.title}
            </h1>
            <p className="text-sm text-gray-500 font-dm-sans mt-0.5 break-words">
              {statusLabel[course.status] ?? course.status}
              {!course.published && " · No publicado"}
              {course.visibility === "private" && " · Formación privada"}
              {course.slug && ` · /academia/${course.slug}`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/installments?courseId=${encodeURIComponent(courseId)}`}
            className="min-h-11 inline-flex items-center justify-center rounded-lg bg-[#8A4BAF] hover:bg-[#654177] px-3.5 py-2 text-xs sm:text-sm font-medium text-white font-dm-sans transition-colors"
          >
            Crear plan de cuotas
          </Link>
          <Link
            href={`/studio/intent/edit/id=${encodeURIComponent(courseId)};type=course`}
            className="min-h-11 inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white hover:bg-gray-50 px-3.5 py-2 text-xs sm:text-sm font-medium text-gray-700 font-dm-sans transition-colors"
          >
            Editar en Studio
          </Link>
        </div>
      </div>

      {course.visibility === "private" && <CourseInvitations courseId={courseId} />}
      <CourseAgreements courseId={courseId} />
      <CourseAccessManager
        courseId={courseId}
        courseTitle={course.title}
        initialAccessList={accessList}
      />
    </div>
  );
}
