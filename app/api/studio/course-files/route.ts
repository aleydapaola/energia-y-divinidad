import { NextResponse } from "next/server";
import { z } from "zod";

import {
  authorizeCourseDriveEditor,
  checkCourseDriveUpload,
  courseDriveUploadStatus,
  startCourseDriveUpload,
  verifyCourseDriveUpload,
} from "@/lib/course-drive";
import { driveNoStore } from "@/lib/digital-products/drive-admin";
import { connectedDrive } from "@/lib/digital-products/drive-api";
import { driveConfig, DRIVE_MAX_BYTES } from "@/lib/digital-products/drive-config";
import { prisma } from "@/lib/prisma";
import { applyRateLimit } from "@/lib/rate-limit";

const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    documentId: z.string().min(1).max(150),
    fileKey: z.string().min(1).max(100),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    filename: z.string().min(1).max(250),
    contentType: z.string().min(1).max(150),
    size: z.number().int().positive().max(DRIVE_MAX_BYTES),
  }),
  z.object({
    action: z.enum(["status", "finalize", "check"]),
    documentId: z.string().min(1).max(150),
    id: z.string().uuid(),
  }),
]);

export async function POST(request: Request) {
  const limited = applyRateLimit(request, { maxRequests: 90, windowMs: 60_000 });
  if (limited) {
    return limited;
  }
  try {
    const body = input.parse(await request.json());
    const { documentId, origin } = await authorizeCourseDriveEditor(
      request,
      body.documentId,
      body.action === "check"
    );
    let result;
    if (body.action === "start") {
      result = await startCourseDriveUpload(documentId, origin, body);
    } else if (body.action === "status") {
      result = await courseDriveUploadStatus(body.id, documentId);
    } else if (body.action === "check") {
      result = await checkCourseDriveUpload(body.id, documentId, await connectedDrive());
    } else {
      result = await verifyCourseDriveUpload(body.id, documentId, await connectedDrive());
    }
    return NextResponse.json(result, { headers: driveNoStore });
  } catch {
    return NextResponse.json(
      {
        error:
          "No se pudo completar la carga privada en Google Drive. Revisa la conexión Drive, tu permiso de edición y vuelve a intentarlo.",
      },
      { status: 403, headers: driveNoStore }
    );
  }
}

export async function GET() {
  try {
    const config = driveConfig();
    const connection = await prisma.productDriveConnection.findUnique({
      where: { environment: config.environment },
      select: { ownerEmail: true },
    });
    return NextResponse.json(
      {
        ready: connection?.ownerEmail === config.ownerEmail,
        maximumSizeInBytes: DRIVE_MAX_BYTES,
        storage: "google-drive",
      },
      { headers: driveNoStore }
    );
  } catch {
    return NextResponse.json(
      { ready: false, maximumSizeInBytes: DRIVE_MAX_BYTES, storage: "google-drive" },
      { status: 503, headers: driveNoStore }
    );
  }
}
