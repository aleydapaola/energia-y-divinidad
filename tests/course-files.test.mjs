/* eslint-disable require-await -- Isolated test doubles for Sanity and Google Drive. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const files = load("lib/course-files.ts");
const FILE_UUID = "11111111-2222-4333-8444-555555555555";
const privateFile = {
  _type: "coursePrivateFile",
  fileId: FILE_UUID,
  internalFileRef: FILE_UUID,
  pathname: `drive:preview/lesson/${FILE_UUID}`,
  originalFilename: "test.pdf",
  contentType: "application/pdf",
};

test("protected lesson media expose only application URLs and preserve original data", () => {
  const lesson = {
    lessonType: "video",
    privateFile,
    videoUrl: "public-video",
    resources: [{ privateFile, file: { asset: "public" } }],
    submodules: [{ blocks: [{ blockType: "image", privateFile, image: { asset: "public" } }] }],
  };
  const result = files.resolveCourseFiles(lesson, "course", "lesson");
  assert.equal(result.videoUrl, `/api/courses/course/files/lesson/${FILE_UUID}`);
  assert.equal(result.resources[0].fileUrl, result.videoUrl);
  assert.equal(result.submodules[0].blocks[0].imageUrl, result.videoUrl);
  assert.ok(!JSON.stringify(result).includes("drive:preview"));
  assert.ok(!JSON.stringify(result).includes("public"));
  assert.equal(lesson.videoUrl, "public-video");
  assert.equal(files.findCourseFile(lesson, FILE_UUID).pathname, privateFile.pathname);
  assert.equal(files.findCourseFile(lesson, "unrelated"), null);
});

function fixture({
  signedIn = true,
  allowed = true,
  lessonId = "lesson",
  visibility = "private",
  pathname = privateFile.pathname,
  internalFileRef = FILE_UUID,
  streamResponse = null,
} = {}) {
  let reads = 0;
  const course = { courseType: "simple", simpleLesson: { _id: lessonId, published: true } };
  const source = {
    fetch: async (query, params = {}) => {
      if (query.includes('"slug": slug.current')) {
        return { slug: "course", visibility };
      }
      if (query === "FULL_COURSE") {
        return course;
      }
      if (params.id === "course") {
        return {
          privateCoverFile: {
            ...privateFile,
            pathname: pathname.replace("drive:preview/lesson/", "drive:preview/course/"),
            internalFileRef,
          },
        };
      }
      return {
        resources: [{ privateFile: { ...privateFile, pathname, internalFileRef } }],
      };
    },
  };
  const route = load("app/api/courses/[courseId]/files/[documentId]/[fileId]/route.ts", {
    "@/lib/auth": { auth: async () => (signedIn ? { user: { id: "student" } } : null) },
    "@/lib/course-access": { canAccessLesson: async () => ({ canAccess: allowed }) },
    "@/lib/course-drive": {
      streamCourseDriveFile: async (request, input) => {
        reads++;
        if (streamResponse) {
          return streamResponse(request, input);
        }
        const range = request.headers.get("range");
        if (range && !/^bytes=(?:[0-9]+-[0-9]*|-[0-9]+)$/.test(range)) {
          return new Response("Rango no válido", {
            status: 416,
            headers: { "Cache-Control": "private, no-store" },
          });
        }
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: range ? 206 : 200,
          headers: {
            "Cache-Control": "private, no-store",
            "Content-Type": "application/pdf",
            "Accept-Ranges": "bytes",
            ...(range ? { "Content-Range": "bytes 0-3/4" } : {}),
          },
        });
      },
    },
    "@/lib/course-files": files,
    "@/lib/digital-products/drive-config": { driveEnvironment: () => "preview" },
    "@/lib/digital-products/files": load("lib/digital-products/files.ts"),
    "@/lib/prisma": { prisma: { user: { findFirst: async () => ({ id: "student" }) } } },
    "@/lib/services/course-invitations": { canViewPrivateCourse: async () => allowed },
    "@/sanity/lib/client": { client: { withConfig: () => source } },
    "@/sanity/lib/queries": { COURSE_BY_SLUG_QUERY: "FULL_COURSE" },
  });
  return {
    reads: () => reads,
    run: (documentId = "lesson", headers = {}) =>
      route.GET(new Request("https://example.test", { headers }), {
        params: Promise.resolve({ courseId: "course", documentId, fileId: FILE_UUID }),
      }),
  };
}

test("anonymous, suspended, locked, unrelated and malformed Drive refs never reach Google Drive", async () => {
  for (const options of [
    { signedIn: false },
    { allowed: false },
    { lessonId: "different" },
    { pathname: `academy/preview/lesson/${FILE_UUID}` },
    { pathname: `drive:preview/other/${FILE_UUID}` },
    { internalFileRef: "99999999-2222-4333-8444-555555555555" },
  ]) {
    const f = fixture(options);
    assert.equal((await f.run()).status, 404);
    assert.equal(f.reads(), 0);
  }
});

test("private covers require authorization and Drive files stream 200 and 206 ranges without caching", async () => {
  const denied = fixture({ signedIn: false });
  assert.equal((await denied.run("course")).status, 404);
  assert.equal(denied.reads(), 0);

  const allowed = fixture();
  const response = await allowed.run();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(response.headers.get("location"), null);
  assert.equal((await response.arrayBuffer()).byteLength, 4);

  const ranged = await allowed.run("lesson", { range: "bytes=0-3" });
  assert.equal(ranged.status, 206);
  assert.equal(ranged.headers.get("content-range"), "bytes 0-3/4");

  const invalidRange = await allowed.run("lesson", { range: "bytes=bad" });
  assert.equal(invalidRange.status, 416);
});

const { hasPublicCourseMedia } = load("sanity/lib/course-private-media.ts");
test("private publication rejects Sanity CDN assets and external lesson media", () => {
  assert.equal(
    hasPublicCourseMedia({ resources: [{ file: { asset: { _ref: "file-abc-pdf" } } }] }),
    true
  );
  assert.equal(
    hasPublicCourseMedia({ content: [{ image: { asset: { _ref: "image-abc-png" } } }] }),
    true
  );
  assert.equal(hasPublicCourseMedia({ videoUrl: "https://example.test/video" }), true);
  assert.equal(hasPublicCourseMedia({ privateFile }), false);
});

test("private Drive paths cannot escape their document or accept non-UUID refs", () => {
  assert.equal(
    files.validCourseFilePath(`drive:preview/lesson/${FILE_UUID}`, "preview", "lesson"),
    true
  );
  for (const path of [
    `drive:preview/lesson/%2e%2e/other/${FILE_UUID}`,
    `drive:preview/other/${FILE_UUID}`,
    `drive:preview/lesson/%5c..%5cother`,
    `drive:preview/lesson/%invalid`,
    `drive:preview/lesson/not-a-uuid`,
    `academy/preview/lesson/${FILE_UUID}`,
  ]) {
    assert.equal(files.validCourseFilePath(path, "preview", "lesson"), false);
  }
});

test("driveEnvironment allows isolated cuokjftc only in Preview and blocks it in Production", () => {
  const saved = {
    VERCEL_ENV: process.env.VERCEL_ENV,
    NEXT_PUBLIC_SANITY_PROJECT_ID: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID,
    NEXT_PUBLIC_SANITY_DATASET: process.env.NEXT_PUBLIC_SANITY_DATASET,
    PREVIEW_SANITY_DATASET: process.env.PREVIEW_SANITY_DATASET,
  };
  try {
    const driveConfigMod = load("lib/digital-products/drive-config.ts");
    Object.assign(process.env, {
      VERCEL_ENV: "preview",
      NEXT_PUBLIC_SANITY_PROJECT_ID: "cuokjftc",
      NEXT_PUBLIC_SANITY_DATASET: "preview",
      PREVIEW_SANITY_DATASET: "preview",
    });
    assert.equal(driveConfigMod.driveEnvironment(), "preview");

    process.env.VERCEL_ENV = "production";
    process.env.NEXT_PUBLIC_SANITY_DATASET = "production";
    assert.throws(() => driveConfigMod.driveEnvironment(), /aislado/);
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  }
});

test("Studio warns instead of blocking private publication on a public Free Sanity dataset", async () => {
  const { validatePrivateCourseMedia, warnPrivateCourseMedia } = load(
    "sanity/lib/course-private-media.ts"
  );
  const context = (aclMode) => ({
    getClient: () => ({
      withConfig: () => ({
        datasets: { list: async () => [{ name: "preview", aclMode }] },
        config: () => ({ dataset: "preview" }),
      }),
    }),
  });
  const document = { _type: "course", visibility: "private", privateCoverFile: privateFile };
  assert.equal(await validatePrivateCourseMedia(document, context("public")), true);
  assert.match(await warnPrivateCourseMedia(document, context("public")), /dataset público/);
  assert.equal(await warnPrivateCourseMedia(document, context("private")), true);
  assert.equal(
    await warnPrivateCourseMedia({ ...document, visibility: "public" }, context("public")),
    true
  );
});
