import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";
const files = load("lib/course-files.ts");
const privateFile = {
  _type: "coursePrivateFile",
  fileId: "file",
  pathname: "academy/preview/lesson/file",
  originalFilename: "test.pdf",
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
  assert.equal(result.videoUrl, "/api/courses/course/files/lesson/file");
  assert.equal(result.resources[0].fileUrl, result.videoUrl);
  assert.equal(result.submodules[0].blocks[0].imageUrl, result.videoUrl);
  assert.ok(!JSON.stringify(result).includes("academy/preview"));
  assert.ok(!JSON.stringify(result).includes("public"));
  assert.equal(lesson.videoUrl, "public-video");
  assert.equal(files.findCourseFile(lesson, "file").pathname, privateFile.pathname);
  assert.equal(files.findCourseFile(lesson, "unrelated"), null);
});
function fixture({
  signedIn = true,
  allowed = true,
  lessonId = "lesson",
  visibility = "private",
  pathname = privateFile.pathname,
} = {}) {
  let reads = 0;
  const course = { courseType: "simple", simpleLesson: { _id: lessonId, published: true } };
  const source = {
    fetch: async (query) =>
      query.includes('"slug": slug.current')
        ? { slug: "course", visibility }
        : query === "FULL_COURSE"
          ? course
          : { resources: [{ privateFile: { ...privateFile, pathname } }] },
  };
  const { GET } = load("app/api/courses/[courseId]/files/[documentId]/[fileId]/route.ts", {
    "@vercel/blob": {
      get: async () => {
        reads++;
        return {
          statusCode: 200,
          headers: new Headers(),
          stream: new ReadableStream({
            start(c) {
              c.enqueue(new Uint8Array([1]));
              c.close();
            },
          }),
          blob: { size: 1, contentType: "application/pdf" },
        };
      },
    },
    "@/lib/auth": { auth: async () => (signedIn ? { user: { id: "student" } } : null) },
    "@/lib/course-access": { canAccessLesson: async () => ({ canAccess: allowed }) },
    "@/lib/course-files": files,
    "@/lib/digital-products/files": load("lib/digital-products/files.ts"),
    "@/lib/digital-products/storage": {
      productStorageConfig: () => ({ dataset: "preview", token: "mock" }),
    },
    "@/lib/prisma": { prisma: { user: { findFirst: async () => ({ id: "student" }) } } },
    "@/lib/services/course-invitations": { canViewPrivateCourse: async () => allowed },
    "@/sanity/lib/client": { client: { withConfig: () => source } },
    "@/sanity/lib/queries": { COURSE_BY_SLUG_QUERY: "FULL_COURSE" },
  });
  return {
    reads: () => reads,
    run: (documentId = "lesson") =>
      GET(new Request("https://example.test"), {
        params: Promise.resolve({ courseId: "course", documentId, fileId: "file" }),
      }),
  };
}
test("anonymous, suspended, locked and unrelated lessons never reach private storage", async () => {
  for (const options of [
    { signedIn: false },
    { allowed: false },
    { lessonId: "different" },
    { pathname: "digital-products/preview/other/file" },
  ]) {
    const f = fixture(options);
    assert.equal((await f.run()).status, 404);
    assert.equal(f.reads(), 0);
  }
});
test("private covers require authorization and files stream without storage URLs or caching", async () => {
  const denied = fixture({ signedIn: false });
  assert.equal((await denied.run("course")).status, 404);
  const allowed = fixture();
  const response = await allowed.run();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(response.headers.get("location"), null);
  assert.equal((await response.arrayBuffer()).byteLength, 1);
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

test("private paths cannot escape their document through encoded traversal", () => {
  assert.equal(
    files.validCourseFilePath("academy/preview/lesson/file.pdf", "preview", "lesson"),
    true
  );
  for (const path of [
    "academy/preview/lesson/%2e%2e/other/file.pdf",
    "academy/preview/other/file.pdf",
    "academy/preview/lesson/%5c..%5cother",
    "academy/preview/lesson/%invalid",
  ]) {
    assert.equal(files.validCourseFilePath(path, "preview", "lesson"), false);
  }
});

test("Studio blocks private publication while its dataset remains public", async () => {
  const { validatePrivateCourseMedia } = load("sanity/lib/course-private-media.ts");
  const context = (aclMode) => ({
    getClient: () => ({
      withConfig: () => ({
        datasets: { list: async () => [{ name: "preview", aclMode }] },
        config: () => ({ dataset: "preview" }),
      }),
    }),
  });
  const document = { _type: "course", visibility: "private", privateCoverFile: privateFile };
  assert.match(
    await validatePrivateCourseMedia(document, context("public")),
    /dataset como privado/
  );
  assert.equal(await validatePrivateCourseMedia(document, context("private")), true);
  assert.equal(
    await validatePrivateCourseMedia({ ...document, visibility: "public" }, context("public")),
    true
  );
});
