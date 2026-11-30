import { auth } from "@/lib/auth";
import { canAccessLesson, type CourseWithDrip, type LessonWithDrip } from "@/lib/course-access";
import { streamCourseDriveFile } from "@/lib/course-drive";
import { findCourseFile, resolveCourseDriveRef } from "@/lib/course-files";
import { driveEnvironment } from "@/lib/digital-products/drive-config";
import { validProductId } from "@/lib/digital-products/files";
import { prisma } from "@/lib/prisma";
import { canViewPrivateCourse } from "@/lib/services/course-invitations";
import { client } from "@/sanity/lib/client";
import { COURSE_BY_SLUG_QUERY } from "@/sanity/lib/queries";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "sandbox",
};
const unavailable = () => new Response("Archivo no disponible", { status: 404, headers });

async function handle(
  request: Request,
  context: { params: Promise<{ courseId: string; documentId: string; fileId: string }> }
) {
  const session = await auth();
  const { courseId, documentId, fileId } = await context.params;
  if (![courseId, documentId, fileId].every(validProductId) || documentId.startsWith("drafts.")) {
    return unavailable();
  }
  const user = session?.user?.id
    ? await prisma.user.findFirst({
        where: { id: session.user.id, deletedAt: null },
        select: { id: true },
      })
    : null;
  try {
    const source = client.withConfig({ useCdn: false });
    const head = await source.fetch<{ slug: string; visibility?: string } | null>(
      '*[_type == "course" && _id == $id && published == true][0]{"slug": slug.current,visibility}',
      { id: courseId },
      { cache: "no-store" }
    );
    if (!head) {
      return unavailable();
    }
    if (documentId === courseId) {
      if (
        head.visibility === "private" &&
        (!user || !(await canViewPrivateCourse(user.id, courseId)))
      ) {
        return unavailable();
      }
    } else {
      if (!user) {
        return unavailable();
      }
      const course = await source.fetch<
        (CourseWithDrip & {
          courseType?: string;
          simpleLesson?: LessonWithDrip & { published?: boolean };
          modules?: Array<{
            unlockDate?: string | null;
            lessons?: Array<LessonWithDrip & { published?: boolean }>;
          }>;
        }) | null
      >(
        COURSE_BY_SLUG_QUERY,
        { slug: head.slug },
        { cache: "no-store" }
      );
      if (!course) {
        return unavailable();
      }
      const modules =
        course.courseType === "simple"
          ? [{ unlockDate: undefined, lessons: course.simpleLesson ? [course.simpleLesson] : [] }]
          : course.modules || [];
      let found = false;
      let index = 0;
      for (const courseModule of modules) {
        for (const lesson of courseModule.lessons || []) {
          if (lesson?._id === documentId && lesson.published !== false) {
            found = (
              await canAccessLesson(
                user.id,
                courseId,
                lesson,
                course,
                courseModule.unlockDate,
                index
              )
            ).canAccess;
          }
          index++;
        }
      }
      if (!found) {
        return unavailable();
      }
    }
    const document = await source.fetch<unknown>(
      '*[_id == $id && _type in ["course", "courseLesson"] && published == true][0]',
      { id: documentId },
      { cache: "no-store" }
    );
    const file = findCourseFile(document, fileId);
    const dataset = driveEnvironment();
    const internalFileRef = file ? resolveCourseDriveRef(file, dataset, documentId) : null;
    if (!file || !internalFileRef) {
      return unavailable();
    }
    return await streamCourseDriveFile(request, {
      documentId,
      internalFileRef,
      originalFilename: file.originalFilename,
    });
  } catch {
    return new Response("Archivo temporalmente no disponible", { status: 503, headers });
  }
}

export function GET(
  request: Request,
  context: { params: Promise<{ courseId: string; documentId: string; fileId: string }> }
) {
  return handle(request, context);
}

export function HEAD(
  request: Request,
  context: { params: Promise<{ courseId: string; documentId: string; fileId: string }> }
) {
  return handle(request, context);
}
