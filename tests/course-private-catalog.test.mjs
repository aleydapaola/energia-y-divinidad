import assert from "node:assert/strict";
import { test } from "node:test";

import { evaluate, parse } from "groq-js";

import { loadMembership as load } from "./helpers/membership-loader.mjs";
const queries = load("sanity/lib/queries.ts", { "next-sanity": { groq: String.raw }, "../../lib/digital-products/catalog": { HOME_PRODUCTS_QUERY: "" } });
const base = { _type: "course", published: true, status: "active", pricing: { isFree: true }, featured: true };
test("published private courses stay out of public catalogue and recommendations", async () => {
  const dataset = [
    { ...base, _id: "public", visibility: "public" },
    { ...base, _id: "private", visibility: "private" },
    { ...base, _id: "drafts.public", visibility: "public" },
  ];
  for (const query of [queries.COURSES_QUERY, queries.FEATURED_COURSES_QUERY]) {
    assert.deepEqual((await (await evaluate(parse(query), { dataset })).get()).map((item) => item._id), ["public"]);
  }
});
test("protected course covers use application URLs without revealing storage locations", async () => {
  const dataset = [{ ...base, _id: "course", privateCoverFile: { fileId: "asset", pathname: "private-store-secret-path" } }];
  const result = await (await evaluate(parse(queries.COURSES_BY_IDS_QUERY), { dataset, params: { ids: ["course"] } })).get();
  assert.equal(result[0].coverImage.privateUrl, "/api/courses/course/files/course/asset");
  assert.ok(!JSON.stringify(result).includes("private-store-secret-path"));
});
