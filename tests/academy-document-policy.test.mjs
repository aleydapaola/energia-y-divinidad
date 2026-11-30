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
  const { validatePrivateCourseMedia } = load("sanity/lib/course-private-media.ts", {
    "./academy-document-policy": { ...policy, academyProtectedDocumentsEnabled: () => true },
  });
  return (doc) =>
    validatePrivateCourseMedia(doc, {
      getClient: () => ({
        withConfig: () => ({
          getDocument: async () => existing,
          getDocuments: async () => documents,
          fetch: async () => parents,
        }),
      }),
    });
}
const privateCourse = { _id: "drafts.academy.course", _type: "course", visibility: "private" };
test("private publication requires protected IDs throughout the referenced graph", async () => {
  assert.equal(await validator()(privateCourse), true);
  const course = { ...privateCourse, lesson: { _ref: "ordinary" } };
  assert.match(
    await validator({ documents: [{ _id: "ordinary", _type: "courseLesson" }] })(course),
    /identificador público/
  );
  assert.equal(
    await validator({ documents: [{ _id: "academy.lesson", _type: "courseLesson" }] })({
      ...privateCourse,
      lesson: { _ref: "academy.lesson" },
    }),
    true
  );
  assert.match(await validator({ documents: [null] })(course), /no está publicado/);
});
test("accidental root duplicates cannot publish, existing public courses remain editable", async () => {
  const root = { _id: "drafts.ordinary", _type: "course", visibility: "public" };
  assert.match(await validator()(root), /opción protegida/);
  assert.equal(await validator({ existing: { _id: "ordinary" } })(root), true);
  assert.match(
    await validator({ existing: { _id: "ordinary" } })({ ...root, visibility: "private" }),
    /migración protegida/
  );
});
test("a protected ID never makes a public CDN asset private", async () => {
  assert.match(
    await validator()({ ...privateCourse, image: { asset: { _ref: "image-example" } } }),
    /medios públicos/
  );
});

test("editing a lesson checks transitive private course ancestors", async () => {
  const { validatePrivateCourseMedia } = load("sanity/lib/course-private-media.ts", {
    "./academy-document-policy": { ...policy, academyProtectedDocumentsEnabled: () => true },
  });
  const source = {
    getDocument: async () => ({ _id: "ordinary" }),
    getDocuments: async () => [],
    fetch: async (_query, { ids }) =>
      ids.includes("ordinary")
        ? [{ _id: "academy.module", _type: "courseModule" }]
        : [{ _id: "academy.course", _type: "course", visibility: "private" }],
  };
  const result = await validatePrivateCourseMedia(
    { _id: "drafts.ordinary", _type: "courseLesson" },
    {
      getClient: () => ({ withConfig: () => source }),
    }
  );
  assert.match(result, /identificador público/);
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
