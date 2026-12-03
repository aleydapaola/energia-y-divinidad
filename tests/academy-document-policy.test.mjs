import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";
const policy = load("sanity/lib/academy-document-policy.ts");
test("only protected published IDs qualify, not ordinary drafts or release versions", () => {
  for (const id of ["academy.abc", "drafts.academy.abc"]) {
    assert.equal(policy.isProtectedAcademyId(id), true);
  }
  for (const id of [
    "ordinary",
    "drafts.ordinary",
    "versions.release.ordinary",
    "academy..abc",
    "academy.",
    "academy." + "a".repeat(130),
  ]) {
    assert.equal(policy.isProtectedAcademyId(id), false);
  }
});
test("new-document options protect course content without changing unrelated types", () => {
  const { academyDocumentOptions } = load("sanity/lib/academy-document-options.ts");
  const options = ["course", "courseModule", "courseLesson", "quiz", "certificate", "product"].map(
    (templateId) => ({ templateId, title: templateId })
  );
  const result = academyDocumentOptions(options);
  assert.ok(
    result.slice(0, 5).every((item) => policy.isProtectedAcademyId(item.initialDocumentId))
  );
  assert.equal(result[5], options[5]);
  assert.equal(new Set(result.slice(0, 5).map((item) => item.initialDocumentId)).size, 5);
});
function validator({ existing = null, documents = [], parents = [] } = {}) {
  const { validatePrivateCourseMedia, warnPrivateCourseMedia } = load(
    "sanity/lib/course-private-media.ts",
    {
      "./academy-document-policy": { ...policy, academyProtectedDocumentsEnabled: () => true },
    }
  );
  const context = {
    getClient: () => ({
      withConfig: () => ({
        getDocument: async () => existing,
        getDocuments: async () => documents,
        fetch: async () => parents,
      }),
    }),
  };
  return {
    validate: (doc) => validatePrivateCourseMedia(doc, context),
    warn: (doc) => warnPrivateCourseMedia(doc, context),
  };
}
const privateCourse = { _id: "drafts.academy.course", _type: "course", visibility: "private" };
test("private publication blocks unpublished refs while warning on legacy IDs", async () => {
  const clean = validator();
  assert.equal(await clean.validate(privateCourse), true);
  assert.equal(await clean.warn(privateCourse), true);

  const course = { ...privateCourse, lesson: { _ref: "ordinary" } };
  const withLegacyChild = validator({
    documents: [{ _id: "ordinary", _type: "courseLesson" }],
  });
  assert.equal(await withLegacyChild.validate(course), true);
  assert.match(await withLegacyChild.warn(course), /identificadores clásicos/);

  const withProtectedChild = validator({
    documents: [{ _id: "academy.lesson", _type: "courseLesson" }],
  });
  const protectedCourse = { ...privateCourse, lesson: { _ref: "academy.lesson" } };
  assert.equal(await withProtectedChild.validate(protectedCourse), true);
  assert.equal(await withProtectedChild.warn(protectedCourse), true);

  assert.match(await validator({ documents: [null] }).validate(course), /no está publicado/);
});
test("accidental root duplicates cannot publish, while existing public and private courses stay editable", async () => {
  const root = { _id: "drafts.ordinary", _type: "course", visibility: "public" };
  assert.match(await validator().validate(root), /opción protegida/);
  assert.equal(await validator({ existing: { _id: "ordinary" } }).validate(root), true);

  const existingPrivate = {
    ...root,
    visibility: "private",
    videoUrl: "https://youtu.be/example",
    image: { asset: { _ref: "image-example" } },
  };
  const existingCheck = validator({ existing: { _id: "ordinary" } });
  assert.equal(await existingCheck.validate(existingPrivate), true);
  const warning = await existingCheck.warn(existingPrivate);
  assert.match(warning, /identificadores clásicos/);
  assert.match(warning, /YouTube oculto/);
});
test("protected private courses allow YouTube and Sanity media with a non-blocking warning", async () => {
  const courseWithMedia = {
    ...privateCourse,
    videoUrl: "https://youtu.be/hidden",
    image: { asset: { _ref: "image-example" } },
  };
  const check = validator();
  assert.equal(await check.validate(courseWithMedia), true);
  assert.match(await check.warn(courseWithMedia), /plan gratuito/);
});

test("editing a legacy lesson inside a private course warns without blocking publication", async () => {
  const { validatePrivateCourseMedia, warnPrivateCourseMedia } = load(
    "sanity/lib/course-private-media.ts",
    {
      "./academy-document-policy": { ...policy, academyProtectedDocumentsEnabled: () => true },
    }
  );
  const source = {
    getDocument: async () => ({ _id: "ordinary" }),
    getDocuments: async () => [],
    fetch: async (_query, { ids }) =>
      ids.includes("ordinary")
        ? [{ _id: "academy.module", _type: "courseModule" }]
        : [{ _id: "academy.course", _type: "course", visibility: "private" }],
  };
  const ctx = { getClient: () => ({ withConfig: () => source }) };
  const lesson = {
    _id: "drafts.ordinary",
    _type: "courseLesson",
    videoUrl: "https://youtu.be/abc",
  };
  assert.equal(await validatePrivateCourseMedia(lesson, ctx), true);
  const warning = await warnPrivateCourseMedia(lesson, ctx);
  assert.match(warning, /identificadores clásicos/);
  assert.match(warning, /YouTube oculto/);
});
test("an unavailable privacy check blocks publication", async () => {
  const { validatePrivateCourseMedia } = load("sanity/lib/course-private-media.ts", {
    "./academy-document-policy": { ...policy, academyProtectedDocumentsEnabled: () => true },
  });
  const result = await validatePrivateCourseMedia(
    { ...privateCourse, lesson: { _ref: "academy.lesson" } },
    {
      getClient: () => ({
        withConfig: () => ({
          getDocuments: async () => {
            throw Error("Unavailable");
          },
        }),
      }),
    }
  );
  assert.match(result, /No se pudo verificar/);
});
