import assert from "node:assert/strict";
import { test } from "node:test";

import { sanityReadToken } from "../lib/sanity/read-token.ts";

test("protected content cannot activate without the corresponding server credential", () => {
  const env = {
    NEXT_PUBLIC_ACADEMIA_PROTECTED_DOCUMENTS: "true",
    SANITY_API_READ_TOKEN: "production-fixture",
  };
  assert.throws(() => sanityReadToken(env, true), /server read token/);
  assert.equal(
    sanityReadToken({ ...env, PREVIEW_SANITY_READ_TOKEN: "preview-fixture" }, true),
    "preview-fixture"
  );
  assert.throws(() =>
    sanityReadToken(
      {
        ...env,
        VERCEL_ENV: "production",
        SANITY_API_READ_TOKEN: undefined,
        PREVIEW_SANITY_READ_TOKEN: "preview-fixture",
      },
      true
    )
  );
  assert.equal(sanityReadToken({ ...env, VERCEL_ENV: "production" }, true), "production-fixture");
});
test("browser never receives credentials and existing flag-off reads remain compatible", () => {
  assert.equal(
    sanityReadToken(
      { NEXT_PUBLIC_ACADEMIA_PROTECTED_DOCUMENTS: "true", PREVIEW_SANITY_READ_TOKEN: "fixture" },
      false
    ),
    undefined
  );
  assert.equal(sanityReadToken({}, true), undefined);
});
