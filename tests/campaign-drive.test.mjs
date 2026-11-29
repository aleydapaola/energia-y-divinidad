/* eslint-disable require-await -- Isolated adapters for Drive and Prisma. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const fileId = "synthetic-pdf";
const folderId = "synthetic-folder";
const pdf = {
  id: "attachment",
  campaignId: "draft",
  fileId,
  folderId,
  filename: "Guía.pdf",
  size: 200,
  sha256: "a".repeat(64),
  encryptedSession: null,
  downloadUrl: "https://drive.google.com/uc?export=download&id=synthetic-pdf",
  removedAt: null,
};
const owner = { id: "owner", role: "owner", type: "user" };
const reader = { id: "anyone", role: "reader", type: "anyone", allowFileDiscovery: false };
const previewHost = "ep-still-star-agi8b3ka.c-2.eu-central-1.aws.neon.tech";
const productionHost = "ep-production-fixture.c-2.eu-central-1.aws.neon.tech";

function driveDatabase(t, databaseHost = previewHost, production = false) {
  const env = {
    VERCEL_ENV: production ? "production" : "preview",
    DATABASE_URL: `postgresql://fixture:fixture@${databaseHost}/neondb?sslmode=require`,
    DIRECT_URL: "",
    CAMPAIGN_PRODUCTION_DATABASE_HOST: productionHost,
    CAMPAIGN_DRIVE_ENABLED: production ? "true" : "false",
  };
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });
  Object.assign(process.env, env);
}

function setup(prisma, driveFetch, extras = {}) {
  const connected = {
    environment: "preview",
    accessToken: "synthetic",
    origin: "https://preview.energiaydivinidad.com",
    connection: { ownerPermissionId: "owner" },
  };
  const verifyOwner = (entries) => assert.deepEqual(entries, [owner]);
  return load("lib/services/campaign-drive.ts", {
    "@/lib/campaign-attachment": { CAMPAIGN_PDF_LIMIT: 10_000_000 },
    "@/lib/digital-products/drive-api": {
      assertPrivateFolder: async (id) => assert.equal(id, folderId),
      assertPrivatePermissions: verifyOwner,
      connectedDrive: async (environment) => {
        assert.equal(environment, extras.environment ?? "preview");
        return { ...connected, environment };
      },
      driveFetch,
      validDriveId: (id) => id,
    },
    "@/lib/digital-products/drive-config": {
      driveConfig: () => ({ environment: extras.environment ?? "preview" }),
      driveEnvironment: () => extras.environment ?? "preview",
      decryptDriveSecret: (v) => v,
      encryptDriveSecret: (v) => v,
    },
    "@/lib/digital-products/drive-upload": {
      driveFileIntegrity: (file, expected) =>
        file.sha256Checksum === expected.sha256 && file.size === expected.size
          ? "valid"
          : "changed",
      validUploadSession: (v) => v,
    },
    "@/lib/digital-products/files": { safeFilename: (v) => v },
    "@/lib/prisma": { prisma },
  });
}

test("download requires a verified PDF and a link-only reader permission", async (t) => {
  driveDatabase(t);
  let acl = [owner, reader];
  let checksum = pdf.sha256;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      mimeType: "application/pdf",
      size: pdf.size,
      sha256Checksum: checksum,
      webContentLink: pdf.downloadUrl,
    })
  );
  const prisma = {
    campaignAttachment: { findMany: async () => [pdf] },
    campaignDriveFolder: { findUnique: async () => ({ fileId: folderId }) },
  };
  const service = setup(prisma, async () => ({ permissions: acl }));
  assert.equal((await service.campaignDownloads("draft"))[0].downloadUrl, pdf.downloadUrl);
  acl = [owner];
  await assert.rejects(service.campaignDownloads("draft"), /por enlace/);
  acl = [owner, { ...reader, allowFileDiscovery: true }];
  await assert.rejects(service.campaignDownloads("draft"), /por enlace/);
  acl = [owner, reader];
  checksum = "different";
  await assert.rejects(service.campaignDownloads("draft"), /ya no coincide/);
  await assert.rejects(
    setup(prisma, async () => assert.fail(), { environment: "production" }).campaignDownloads(
      "draft"
    ),
    /deshabilitado en Producción/
  );
});

test("retries use the existing upload session and quota blocks a new upload", async (t) => {
  driveDatabase(t);
  let available = 0;
  let existing = null;
  let newFile = 0;
  const session = "https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture";
  const tx = {
    $executeRaw: async () => 0,
    $queryRaw: async () => [{ id: "draft" }],
    campaignDriveFolder: { findUnique: async () => ({ fileId: folderId }) },
    campaignAttachment: {
      findUnique: async () => existing,
      create: async ({ data }) => {
        newFile++;
        return (existing = { ...data, id: pdf.id });
      },
      update: async ({ data }) => (existing = { ...existing, ...data }),
    },
  };
  const prisma = {
    emailCampaign: { findFirst: async () => ({ id: "draft" }) },
    $transaction: async (fn) => fn(tx),
  };
  const service = setup(prisma, async (path) =>
    path.startsWith("about?")
      ? {
          storageQuota: { limit: "1000", usage: String(1000 - available) },
        }
      : { ids: [pdf.fileId] }
  );
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.includes("/upload/drive/v3/")) {
      return new Response(null, { headers: { Location: session } });
    }
    return url.includes(folderId)
      ? Response.json({ id: folderId })
      : new Response(null, { status: 404 });
  });
  const input = { filename: pdf.filename, size: pdf.size, sha256: pdf.sha256 };
  await assert.rejects(service.startCampaignAttachment("draft", input), /No queda espacio/);
  assert.equal(newFile, 0);
  available = 500;
  assert.equal((await service.startCampaignAttachment("draft", input)).sessionUrl, session);
  assert.equal((await service.startCampaignAttachment("draft", input)).sessionUrl, session);
  assert.equal(newFile, 1);
});

test("Production validates only its registered Drive folder and rejects the Preview database", async (t) => {
  driveDatabase(t, productionHost, true);
  let attachment = pdf;
  const prisma = {
    campaignAttachment: { findMany: async () => [attachment] },
    campaignDriveFolder: {
      findUnique: async ({ where }) => {
        assert.equal(where.environment, "production");
        return { fileId: folderId };
      },
    },
  };
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      mimeType: "application/pdf",
      size: pdf.size,
      sha256Checksum: pdf.sha256,
      webContentLink: pdf.downloadUrl,
    })
  );
  const service = setup(prisma, async () => ({ permissions: [owner, reader] }), {
    environment: "production",
  });
  assert.equal((await service.campaignDownloads("draft"))[0].downloadUrl, pdf.downloadUrl);
  attachment = { ...pdf, folderId: "preview-folder" };
  await assert.rejects(service.campaignDownloads("draft"), /carpeta de Drive distinta/);
  process.env.DATABASE_URL = `postgresql://fixture:fixture@${previewHost}/neondb?sslmode=require`;
  await assert.rejects(service.campaignDownloads("draft"), /no corresponde a Neon de Producción/);
  assert.equal(fetch.mock.callCount(), 2);
});

test("Worker scheduled dispatch validates persisted PDF invariants without Drive OAuth credentials", async (t) => {
  driveDatabase(t, productionHost, false);
  process.env.VERCEL_ENV = "production";
  process.env.CAMPAIGN_DRIVE_ENABLED = "false";

  let attachment = pdf;
  const prisma = {
    campaignAttachment: { findMany: async () => [attachment] },
    campaignDriveFolder: {
      findUnique: async ({ where }) => {
        assert.equal(where.environment, "production");
        return { fileId: folderId };
      },
    },
  };

  const fetch = t.mock.method(globalThis, "fetch", async () => {
    assert.fail("Worker dispatch must not call external Google Drive API");
  });

  const service = load("lib/services/campaign-drive.ts", {
    "@/lib/campaign-attachment": { CAMPAIGN_PDF_LIMIT: 10_000_000 },
    "@/lib/digital-products/drive-api": {
      assertPrivateFolder: async () => assert.fail("Must not touch Drive API"),
      assertPrivatePermissions: () => assert.fail("Must not touch Drive API"),
      connectedDrive: async () => assert.fail("Must not require Drive OAuth in Worker"),
      driveFetch: async () => assert.fail("Must not call driveFetch in Worker"),
      validDriveId: (id) => id,
    },
    "@/lib/digital-products/drive-config": {
      driveConfig: () => {
        throw new Error("Drive OAuth secrets not present in Worker");
      },
      driveEnvironment: () => "production",
      decryptDriveSecret: () => assert.fail("Must not decrypt Drive secrets in Worker"),
      encryptDriveSecret: () => assert.fail("Must not encrypt Drive secrets in Worker"),
    },
    "@/lib/digital-products/drive-upload": {
      driveFileIntegrity: () => "valid",
      validUploadSession: (v) => v,
    },
    "@/lib/digital-products/files": { safeFilename: (v) => v },
    "@/lib/prisma": { prisma },
  });

  const downloads = await service.campaignDownloads("draft", { verifyRemote: false });
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].downloadUrl, pdf.downloadUrl);
  assert.equal(fetch.mock.callCount(), 0);

  // Rejects mismatched folderId
  attachment = { ...pdf, folderId: "other-folder" };
  await assert.rejects(
    service.campaignDownloads("draft", { verifyRemote: false }),
    /carpeta de Drive distinta/
  );

  // Rejects tampered non-Google download URL
  attachment = { ...pdf, downloadUrl: "https://evil.example/file.pdf" };
  await assert.rejects(
    service.campaignDownloads("draft", { verifyRemote: false }),
    /Drive no confirmó un enlace/
  );
});
