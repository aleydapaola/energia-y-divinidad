import { createClient } from "@sanity/client";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";

import { validCourseFilePath } from "@/lib/course-files";
import { validProductId } from "@/lib/digital-products/files";
import { productStorageConfig } from "@/lib/digital-products/storage";
import { applyRateLimit } from "@/lib/rate-limit";

const headers = { "Cache-Control": "private, no-store" };
export async function POST(request: Request) {
  const limited = applyRateLimit(request, { maxRequests: 30, windowMs: 60000 });
  if (limited) {
    return limited;
  }
  try {
    const config = productStorageConfig();
    const result = await handleUpload({
      token: config.token,
      request,
      body: (await request.json()) as HandleUploadBody,
      onBeforeGenerateToken: async (pathname, payload) => {
        const authorization = request.headers.get("authorization") || "";
        const { documentId } = JSON.parse(payload || "{}");
        if (!authorization.startsWith("Bearer ") || !validProductId(documentId)) {
          throw new Error("Sesión de edición requerida");
        }
        const id = documentId.replace(/^drafts\./, "");
        if (!validCourseFilePath(pathname, config.dataset, id) || pathname.length > 500) {
          throw new Error("Ruta no válida");
        }
        const editor = createClient({
          projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
          dataset: config.dataset,
          apiVersion: "2024-01-01",
          useCdn: false,
          token: authorization.slice(7),
          perspective: "raw",
        });
        const draftId = `drafts.${id}`;
        const draft = await editor.getDocument<{ _id: string; _type: string }>(draftId);
        if (!draft || !["course", "courseLesson"].includes(draft._type)) {
          throw new Error("Guarda primero el borrador de la formación o lección");
        }
        // Sanity enforces write permission, a read-only token cannot authorize uploads.
        await editor.patch(draftId).setIfMissing({ privateFilesVersion: 1 }).commit();
        return {
          maximumSizeInBytes: config.maximumSizeInBytes,
          validUntil: Date.now() + 7200000,
          addRandomSuffix: true,
          allowOverwrite: false,
        };
      },
    });
    return NextResponse.json(result, { headers });
  } catch {
    return NextResponse.json(
      { error: "No se pudo autorizar la carga privada." },
      { status: 403, headers }
    );
  }
}
export function GET() {
  try {
    return NextResponse.json(
      { ready: true, maximumSizeInBytes: productStorageConfig().maximumSizeInBytes },
      { headers }
    );
  } catch {
    return NextResponse.json({ ready: false }, { status: 503, headers });
  }
}
