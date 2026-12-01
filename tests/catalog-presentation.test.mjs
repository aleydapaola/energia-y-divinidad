import assert from "node:assert/strict";
import { test } from "node:test";

import { evaluate, parse } from "groq-js";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

const { membershipPresentationHref, presentationBlocks, presentationLink } = load("lib/catalog-presentation.ts");
const { catalogPresentationProjection } = load("sanity/lib/catalog-presentation.ts");
const { COURSE_PRESENTATION_QUERY } = load("sanity/lib/course-presentation-query.ts");

const first = { _type: "presentationSection", _key: "one", title: "Programa", body: [] };
const second = { _type: "presentationPhoto", _key: "two", photo: { alt: "Costa", image: { asset: { _ref: "image-one" } } } };
const image = { _id: "image-one", url: "https://cdn.sanity.io/image.jpg", metadata: { dimensions: { width: 300, height: 900 } } };

async function query(source, dataset, params = {}) {
  return (await evaluate(parse(source), { dataset, params })).get();
}

test("legacy and disabled offers keep the existing presentation while editors retain order", () => {
  const blocks = [second, first];
  assert.deepEqual(presentationBlocks(undefined), []);
  assert.deepEqual(presentationBlocks({ enabled: false, blocks }), []);
  assert.deepEqual(presentationBlocks({ enabled: true, blocks }), [second, first]);
});

test("photo GROQ keeps dimensions and the session and pack toggles independent", async () => {
  const session = {
    _id: "session",
    presentation: { enabled: false, blocks: [first] },
    packPresentation: { enabled: true, blocks: [second, first] },
  };
  const result = await query(
    `*[_id == "session"][0]{ ${catalogPresentationProjection()}, ${catalogPresentationProjection("packPresentation")} }`,
    [session, image]
  );
  assert.equal(result.presentation, null);
  assert.deepEqual(result.packPresentation.blocks.map((block) => block._key), ["two", "one"]);
  assert.deepEqual(result.packPresentation.blocks[0].photo, {
    alt: "Costa", caption: null, url: image.url, width: 300, height: 900,
  });
});

test("course detail projects commercial fields and authorized protected photo URLs", async () => {
  const course = {
    _id: "academy.course",
    _type: "course",
    published: true,
    slug: { current: "course" },
    visibility: "private",
    modules: [{ _type: "reference", _ref: "module" }],
    previewVideoUrl: "https://private.example/preview-video",
    presentation: {
      enabled: true,
      blocks: [{ ...second, photo: {
        ...second.photo,
        protectedImage: { fileId: "protected-photo", pathname: "internal-folder" },
      } }],
    },
  };
  const courseModule = { _id: "module", title: "Módulo", lessons: [{ _ref: "lesson" }, { _ref: "unpublished" }] };
  const lesson = { _id: "lesson", title: "Lección", published: true, liveSession: { recordingUrl: "hidden-recording" } };
  const unpublished = { _id: "unpublished", title: "Borrador", published: false };
  const dataset = [course, courseModule, lesson, unpublished, image];
  assert.equal(await query(COURSE_PRESENTATION_QUERY, dataset, { id: course._id, visibility: "public" }), null);
  const detail = await query(COURSE_PRESENTATION_QUERY, dataset, { id: course._id, visibility: "private" });
  assert.equal(detail.presentation.blocks[0].photo.privateUrl, "/api/courses/academy.course/files/academy.course/protected-photo");
  assert.deepEqual(detail.modules[0].lessons.map(({ _id }) => _id), ["lesson"]);
  assert.doesNotMatch(JSON.stringify(detail), /internal-folder|hidden-recording|private\.example|cdn\.sanity/);
});

test("editorial links accept web and local destinations and reject unsafe protocols", () => {
  for (const href of ["/sesiones#agenda", "#seccion", "https://example.com/ficha"]) {
    assert.equal(presentationLink(href), href);
  }
  for (const href of ["javascript:alert(1)", "//example.com", "/\\example.com", "data:text/html,test", "https://a:b@example.com"]) {
    assert.equal(presentationLink(href), undefined);
  }
  assert.equal(membershipPresentationHref("checkout"), undefined);
  assert.equal(membershipPresentationHref("pendiente"), undefined);
  assert.equal(membershipPresentationHref("plan-premium"), "/membresia/plan-premium");
});

test("commercial event queries hide recordings, meeting links and fulfillment files", async () => {
  const event = {
    _id: "event", _type: "event", published: true, slug: { current: "event" },
    zoom: { meetingUrl: "private-meeting" }, recording: { url: "private-recording" },
    perks: [{ title: "Material", assetUrl: "private-asset" }],
    presentation: { enabled: true, blocks: [first] },
  };
  const fetch = (source, params) => query(source, [event], params);
  const eventQueries = load("lib/sanity/queries/events.ts", {
    "@/sanity/lib/catalog-presentation": { catalogPresentationProjection },
    "@/sanity/lib/projections": load("sanity/lib/projections.ts"),
    "@/lib/event-time": {},
    "@/sanity/lib/fetch": { sanityFetch: ({ query: source, params }) => fetch(source, params) },
    "../client": { client: { withConfig: () => ({ fetch }), fetch } },
  });
  const result = await eventQueries.getEventBySlug("event", true);
  assert.equal(result.hasRecording, true);
  assert.equal(result.presentation.blocks[0].title, "Programa");
  assert.doesNotMatch(JSON.stringify(result), /private-recording|private-meeting|private-asset/);
  const delivery = await eventQueries.getEventById("event");
  assert.equal(delivery.recording.url, "private-recording");
  assert.equal(delivery.perks[0].assetUrl, "private-asset");
});
