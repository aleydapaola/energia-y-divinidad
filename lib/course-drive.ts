import { randomUUID } from "node:crypto";

import { createClient } from "@sanity/client";

import { courseDriveKey, courseDrivePath } from "@/lib/course-files";
import {
  assertPrivateFolder,
  assertPrivatePermissions,
  connectedDrive,
  driveFetch,
  drivePermissions,
  validDriveId,
  type DriveFile,
} from "@/lib/digital-products/drive-api";
import {
  decryptDriveSecret,
  driveConfig,
  driveEnvironment,
  DRIVE_MAX_BYTES,
  encryptDriveSecret,
} from "@/lib/digital-products/drive-config";
import { driveFileIntegrity, validUploadSession } from "@/lib/digital-products/drive-upload";
import { attachmentHeader, safeFilename, validProductId } from "@/lib/digital-products/files";
import { prisma } from "@/lib/prisma";

const STREAM_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "sandbox",
};

const INLINE_MEDIA_RE =
  /^(image\/(png|jpeg|webp|gif)|audio\/(mpeg|mp4|ogg|wav|x-wav)|video\/(mp4|webm|ogg)|application\/pdf)$/;

function allowedPreviewOrigin(candidate?: string | null): string | null {
  if (!candidate) {
    return null;
  }
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol !== "https:" ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    if (
      parsed.hostname === "preview.energiaydivinidad.com" ||
      parsed.hostname.endsWith(".vercel.app")
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function resolveCourseDriveOrigin(request: Request, config: { environment: "preview" | "production"; origin: string }): string {
  const origin = request.headers.get("origin") || "";
  if (origin === config.origin) {
    return origin;
  }
  if (config.environment === "preview") {
    const previewAppOrigin = allowedPreviewOrigin(process.env.NEXT_PUBLIC_APP_URL);
    if (previewAppOrigin && origin === previewAppOrigin) {
      return origin;
    }
  }
  throw new Error("Inicia sesión en Sanity desde el Studio de este entorno.");
}

export async function authorizeCourseDriveEditor(
  request: Request,
  documentId: string,
  checkOnly = false
): Promise<{ documentId: string; origin: string }> {
  const config = driveConfig();
  const origin = resolveCourseDriveOrigin(request, config);
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ") || !validProductId(documentId)) {
    throw new Error("Inicia sesión en Sanity desde el Studio de este entorno.");
  }
  const id = documentId.replace(/^drafts\./, "");
  const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || "";
  const editor = createClient({
    projectId,
    dataset: config.environment,
    apiVersion: "2024-01-01",
    useCdn: false,
    token: authorization.slice(7),
    perspective: "raw",
  });
  const draftId = `drafts.${id}`;
  const draft = await editor.getDocument<{ _id: string; _type: string }>(draftId);
  const document = draft || (checkOnly ? await editor.getDocument<{ _id: string; _type: string }>(id) : undefined);
  if (!document || !["course", "courseLesson"].includes(document._type)) {
    throw new Error("Guarda primero el borrador de la formación o lección.");
  }
  // Sanity enforces write permission; a read-only viewer token cannot authorize uploads.
  await editor.patch(document._id).setIfMissing({ privateFilesVersion: 1 }).commit({ dryRun: checkOnly });
  return { documentId: id, origin };
}

async function reserveDriveId(token: string) {
  const ids = await driveFetch("files/generateIds?count=1&space=drive&type=files", token);
  if (!ids.ids?.[0]) {
    throw new Error("No se pudo reservar el archivo en Drive.");
  }
  return ids.ids[0] as string;
}

export async function courseDriveFolder(
  documentId: string,
  drive: Awaited<ReturnType<typeof connectedDrive>>
) {
  const key = courseDriveKey(documentId);
  await assertPrivateFolder(drive.connection.rootFolderId, drive, true);
  const folder = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`course-drive-folder:${drive.environment}:${documentId}`}))`;
    const existing = await tx.productDriveFolder.findUnique({
      where: { environment_productId: { environment: drive.environment, productId: key } },
    });
    if (existing) {
      return existing;
    }
    return tx.productDriveFolder.create({
      data: {
        environment: drive.environment,
        productId: key,
        folderId: await reserveDriveId(drive.accessToken),
      },
    });
  });
  const exists = await fetch(
    `https://www.googleapis.com/drive/v3/files/${validDriveId(folder.folderId)}?fields=id`,
    { headers: { Authorization: `Bearer ${drive.accessToken}` }, cache: "no-store" }
  );
  if (exists.status === 404) {
    await driveFetch("files?fields=id", drive.accessToken, {
      method: "POST",
      body: JSON.stringify({
        id: folder.folderId,
        name: `Academia ${documentId}`,
        mimeType: "application/vnd.google-apps.folder",
        parents: [drive.connection.rootFolderId],
        appProperties: { eydEnvironment: drive.environment, eydCourseDocument: documentId },
      }),
    });
  } else if (!exists.ok) {
    throw new Error("No se pudo comprobar la carpeta privada de Academia.");
  }
  await assertPrivateFolder(folder.folderId, drive);
  assertPrivatePermissions(
    await drivePermissions(folder.folderId, drive.accessToken),
    drive.connection.ownerPermissionId,
    []
  );
  return folder;
}

export async function verifyCourseDriveUpload(
  uploadId: string,
  documentId: string,
  drive: Awaited<ReturnType<typeof connectedDrive>>
) {
  const key = courseDriveKey(documentId);
  const upload = await prisma.productDriveUpload.findFirst({
    where: { id: uploadId, folder: { productId: key, environment: drive.environment } },
    include: { folder: true },
  });
  if (!upload) {
    throw new Error("Subida no encontrada.");
  }
  await assertPrivateFolder(drive.connection.rootFolderId, drive, true);
  await assertPrivateFolder(upload.folder.folderId, drive);
  const file: DriveFile = await driveFetch(
    `files/${validDriveId(upload.fileId)}?fields=id,size,sha256Checksum,parents,trashed,owners(permissionId)`,
    drive.accessToken
  );
  if (
    driveFileIntegrity(file, {
      size: upload.size,
      sha256: upload.sha256,
      folderId: upload.folder.folderId,
      ownerId: drive.connection.ownerPermissionId,
    }) !== "valid"
  ) {
    throw new Error("El archivo no está completo o no coincide con el original.");
  }
  // Academy files are strictly owner-only in Drive and delivered only through server authorization.
  assertPrivatePermissions(
    await drivePermissions(upload.fileId, drive.accessToken),
    drive.connection.ownerPermissionId,
    []
  );
  await prisma.productDriveUpload.update({
    where: { id: upload.id },
    data: { verifiedAt: new Date(), encryptedSession: null },
  });
  return {
    fileId: upload.id,
    internalFileRef: upload.id,
    pathname: courseDrivePath(drive.environment, documentId, upload.id),
    originalFilename: upload.filename,
    contentType: upload.contentType,
    size: upload.size,
  };
}

export async function startCourseDriveUpload(
  documentId: string,
  uploadOrigin: string,
  input: { fileKey: string; sha256: string; filename: string; contentType: string; size: number }
) {
  const drive = await connectedDrive();
  const folder = await courseDriveFolder(documentId, drive);
  if (
    !/^[a-zA-Z0-9_-]{1,100}$/.test(input.fileKey) ||
    !/^[a-f0-9]{64}$/.test(input.sha256) ||
    !Number.isSafeInteger(input.size) ||
    input.size < 1 ||
    input.size > DRIVE_MAX_BYTES ||
    input.filename.length > 250 ||
    input.contentType.length > 150
  ) {
    throw new Error("Archivo no válido o superior a 50 MB.");
  }
  const upload = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`course-drive-upload:${folder.id}:${input.fileKey}:${input.sha256}`}))`;
    const existing = await tx.productDriveUpload.findUnique({
      where: {
        folderRecordId_fileKey_sha256: {
          folderRecordId: folder.id,
          fileKey: input.fileKey,
          sha256: input.sha256,
        },
      },
    });
    if (existing) {
      return existing;
    }
    return tx.productDriveUpload.create({
      data: {
        id: randomUUID(),
        folderRecordId: folder.id,
        fileKey: input.fileKey,
        sha256: input.sha256,
        fileId: await reserveDriveId(drive.accessToken),
        filename: safeFilename(input.filename),
        contentType: input.contentType,
        size: input.size,
      },
    });
  });
  if (upload.verifiedAt) {
    return { id: upload.id, complete: true };
  }
  const existing = await fetch(
    `https://www.googleapis.com/drive/v3/files/${validDriveId(upload.fileId)}?fields=id`,
    { headers: { Authorization: `Bearer ${drive.accessToken}` }, cache: "no-store" }
  );
  if (existing.ok) {
    await verifyCourseDriveUpload(upload.id, documentId, drive);
    return { id: upload.id, complete: true };
  }
  if (existing.status !== 404) {
    throw new Error("No se pudo comprobar el intento anterior.");
  }
  if (upload.encryptedSession) {
    return {
      id: upload.id,
      sessionUrl: validUploadSession(decryptDriveSecret(upload.encryptedSession)),
      complete: false,
    };
  }
  const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable", {
    method: "POST",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${drive.accessToken}`,
      "Content-Type": "application/json",
      "X-Upload-Content-Type": upload.contentType,
      "X-Upload-Content-Length": String(upload.size),
      Origin: uploadOrigin,
    },
    body: JSON.stringify({
      id: upload.fileId,
      name: upload.filename,
      mimeType: upload.contentType,
      parents: [folder.folderId],
      appProperties: {
        eydEnvironment: drive.environment,
        eydCourseDocument: documentId,
        eydUpload: upload.id,
      },
    }),
  });
  if (!response.ok) {
    throw new Error("Drive no pudo iniciar la subida. Comprueba conexión y espacio disponible.");
  }
  const sessionUrl = validUploadSession(response.headers.get("Location") || "");
  await prisma.productDriveUpload.update({
    where: { id: upload.id },
    data: { encryptedSession: encryptDriveSecret(sessionUrl) },
  });
  return { id: upload.id, sessionUrl, complete: false };
}

export async function courseDriveUploadStatus(id: string, documentId: string) {
  const drive = await connectedDrive();
  const key = courseDriveKey(documentId);
  const upload = await prisma.productDriveUpload.findFirst({
    where: { id, folder: { productId: key, environment: drive.environment } },
  });
  if (!upload) {
    throw new Error("Subida no encontrada.");
  }
  if (upload.verifiedAt) {
    return { complete: true, offset: upload.size };
  }
  if (!upload.encryptedSession) {
    throw new Error("Vuelve a seleccionar el mismo archivo para reintentar.");
  }
  const response = await fetch(validUploadSession(decryptDriveSecret(upload.encryptedSession)), {
    method: "PUT",
    cache: "no-store",
    redirect: "manual",
    headers: { "Content-Range": `bytes */${upload.size}`, "Content-Length": "0" },
  });
  if (response.ok) {
    await verifyCourseDriveUpload(id, documentId, drive);
    return { complete: true, offset: upload.size };
  }
  if (response.status === 404 || response.status === 410) {
    await prisma.productDriveUpload.update({ where: { id }, data: { encryptedSession: null } });
    throw new Error("La sesión de subida caducó. Selecciona el mismo archivo para reintentar.");
  }
  if (response.status !== 308) {
    throw new Error("No se pudo consultar la subida. Puedes reintentar.");
  }
  const range = response.headers.get("Range");
  const match = range?.match(/^bytes=0-(\d+)$/);
  const offset = match ? Number(match[1]) + 1 : 0;
  if (offset > upload.size) {
    throw new Error("Respuesta de subida no válida.");
  }
  return { complete: false, offset };
}

export async function checkCourseDriveUpload(
  uploadId: string,
  documentId: string,
  drive: Awaited<ReturnType<typeof connectedDrive>>
) {
  const key = courseDriveKey(documentId);
  const upload = await prisma.productDriveUpload.findFirst({
    where: { id: uploadId, folder: { productId: key, environment: drive.environment } },
    include: { folder: true },
  });
  if (!upload) {
    throw new Error("Subida no encontrada.");
  }
  await assertPrivateFolder(drive.connection.rootFolderId, drive, true);
  await assertPrivateFolder(upload.folder.folderId, drive);
  const response = await fetch(
    `https://www.googleapis.com/drive/v3/files/${validDriveId(upload.fileId)}?fields=id,size,sha256Checksum,parents,trashed,owners(permissionId)`,
    { headers: { Authorization: `Bearer ${drive.accessToken}` }, cache: "no-store" }
  );
  let state: "valid" | "missing" | "moved" | "changed";
  if (response.status === 404 || response.status === 410) {
    state = "missing";
  } else {
    if (!response.ok) {
      throw new Error("No se pudo comprobar el archivo en Drive.");
    }
    state = driveFileIntegrity(await response.json(), {
      size: upload.size,
      sha256: upload.sha256,
      folderId: upload.folder.folderId,
      ownerId: drive.connection.ownerPermissionId,
    });
  }
  if (state === "valid") {
    assertPrivatePermissions(
      await drivePermissions(upload.fileId, drive.accessToken),
      drive.connection.ownerPermissionId,
      []
    );
  }
  await prisma.productDriveUpload.update({
    where: { id: upload.id },
    data: { verifiedAt: state === "valid" ? new Date() : null },
  });
  return { state };
}

export async function streamCourseDriveFile(
  request: Request,
  input: { documentId: string; internalFileRef: string; originalFilename?: string }
): Promise<Response> {
  const unavailable = () => new Response("Archivo no disponible", { status: 404, headers: STREAM_HEADERS });
  const range = request.headers.get("range");
  if (range && !/^bytes=(?:[0-9]+-[0-9]*|-[0-9]+)$/.test(range)) {
    return new Response("Rango no válido", { status: 416, headers: STREAM_HEADERS });
  }
  const environment = driveEnvironment();
  const upload = await prisma.productDriveUpload.findFirst({
    where: {
      id: input.internalFileRef,
      verifiedAt: { not: null },
      folder: { productId: courseDriveKey(input.documentId), environment },
    },
    include: { folder: true },
  });
  if (!upload) {
    return unavailable();
  }
  const drive = await connectedDrive(environment);
  await assertPrivateFolder(drive.connection.rootFolderId, drive, true);
  await assertPrivateFolder(upload.folder.folderId, drive);
  const metadata: DriveFile = await driveFetch(
    `files/${validDriveId(upload.fileId)}?fields=id,size,sha256Checksum,parents,trashed,owners(permissionId)`,
    drive.accessToken
  );
  if (
    driveFileIntegrity(metadata, {
      size: upload.size,
      sha256: upload.sha256,
      folderId: upload.folder.folderId,
      ownerId: drive.connection.ownerPermissionId,
    }) !== "valid"
  ) {
    return new Response("Archivo temporalmente no disponible", { status: 503, headers: STREAM_HEADERS });
  }
  assertPrivatePermissions(
    await drivePermissions(upload.fileId, drive.accessToken),
    drive.connection.ownerPermissionId,
    []
  );
  const upstream = await fetch(
    `https://www.googleapis.com/drive/v3/files/${validDriveId(upload.fileId)}?alt=media`,
    {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(45_000),
      headers: {
        Authorization: `Bearer ${drive.accessToken}`,
        ...(range ? { Range: range } : {}),
      },
    }
  );
  if (![200, 206].includes(upstream.status) || (range && upstream.status !== 206)) {
    await upstream.body?.cancel();
    return new Response("Archivo temporalmente no disponible", { status: 503, headers: STREAM_HEADERS });
  }
  const type = upload.contentType.split(";")[0];
  const inline = INLINE_MEDIA_RE.test(type);
  const responseHeaders = new Headers({
    ...STREAM_HEADERS,
    "Accept-Ranges": "bytes",
    "Content-Type": inline ? type : "application/octet-stream",
    "Content-Disposition": inline
      ? "inline"
      : attachmentHeader(input.originalFilename || upload.filename || "archivo"),
  });
  const contentRange = upstream.headers.get("content-range");
  if (upstream.status === 206) {
    if (!contentRange || !/^bytes \d+-\d+\/\d+$/.test(contentRange)) {
      await upstream.body?.cancel();
      return new Response("Archivo temporalmente no disponible", { status: 503, headers: STREAM_HEADERS });
    }
    responseHeaders.set("Content-Range", contentRange);
  }
  const length = upstream.headers.get("content-length");
  if (length && /^\d+$/.test(length)) {
    responseHeaders.set("Content-Length", length);
  } else if (upstream.status === 200) {
    responseHeaders.set("Content-Length", String(upload.size));
  }
  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}
