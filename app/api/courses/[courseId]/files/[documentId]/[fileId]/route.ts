import { get } from "@vercel/blob";

import { auth } from "@/lib/auth";
import { canAccessLesson } from "@/lib/course-access";
import { findCourseFile, validCourseFilePath } from "@/lib/course-files";
import { attachmentHeader, validProductId } from "@/lib/digital-products/files";
import { productStorageConfig } from "@/lib/digital-products/storage";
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
  "Content-Security-Policy": "sandbox",
};
const unavailable = () => new Response("Archivo no disponible", { status: 404, headers });

export async function GET(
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
      const course = await source.fetch<any>(
        COURSE_BY_SLUG_QUERY,
        { slug: head.slug },
        { cache: "no-store" }
      );
      const modules =
        course?.courseType === "simple"
          ? [{ lessons: [course.simpleLesson] }]
          : course?.modules || [];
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
    const config = productStorageConfig();
    if (!file || !validCourseFilePath(file.pathname, config.dataset, documentId)) {
      return unavailable();
    }
    const range = request.headers.get("range");
    if (range && !/^bytes=(?:[0-9]+-[0-9]*|-[0-9]+)$/.test(range)) {
      return new Response("Rango no válido", { status: 416, headers });
    }
    const blob = await get(file.pathname, {
      access: "private",
      token: config.token,
      useCache: false,
      ...(range ? { headers: { Range: range } } : {}),
    });
    if (!blob || blob.statusCode !== 200) {
      return unavailable();
    }
    const type = blob.blob.contentType.split(";")[0];
    const inline =
      /^(image\/(png|jpeg|webp|gif)|audio\/(mpeg|mp4|ogg|wav|x-wav)|video\/(mp4|webm|ogg)|application\/pdf)$/.test(
        type
      );
    const contentRange = blob.headers.get("content-range");
    return new Response(blob.stream, {
      status: contentRange ? 206 : 200,
      headers: {
        ...headers,
        ...(contentRange ? { "Content-Range": contentRange } : {}),
        "Accept-Ranges": "bytes",
        "Content-Type": inline ? type : "application/octet-stream",
        "Content-Disposition": inline
          ? "inline"
          : attachmentHeader(file.originalFilename || "archivo"),
        "Content-Length": String(blob.blob.size),
      },
    });
  } catch {
    return new Response("Archivo temporalmente no disponible", { status: 503, headers });
  }
}
