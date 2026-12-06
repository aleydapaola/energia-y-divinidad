import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, Module } from "node:module";
import test from "node:test";

import { loadTestimonialsSafely, normalizeEligibleTestimonials } from "../lib/testimonials.ts";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function loadModule(file, deps) {
  const filename = new URL("../" + file, import.meta.url).pathname;
  const mod = new Module(filename);
  mod.require = (name) => {
    if (Object.hasOwn(deps, name)) {
      return deps[name];
    }
    if (name.startsWith("@/")) {
      throw new Error("Unexpected dependency: " + name);
    }
    return require(name);
  };
  mod._compile(
    ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    filename
  );
  return mod.exports;
}

function makeSyntheticTestimonial(index) {
  return {
    _id: `qa-testimonial-${index}`,
    quote: `PRUEBA — Testimonio sintético #${index} — NO REAL.`,
    authorName: `Persona QA ${index}`,
    role: "Sesión de prueba",
    initials: `Q${index}`,
    accentColor: index % 2 === 0 ? "blue" : "violet",
    published: true,
    displayOrder: index,
  };
}

test("home and listing pages contain no static FALLBACK_TESTIMONIALS or hardcoded personal quotes", () => {
  for (const relPath of ["app/page.tsx", "app/testimonios/page.tsx"]) {
    const source = readFileSync(new URL("../" + relPath, import.meta.url), "utf8");
    assert.ok(
      !source.includes("FALLBACK_TESTIMONIALS"),
      `${relPath} still defines fallback quotes`
    );
    assert.ok(!source.includes("Alicia C.M."), `${relPath} still contains hardcoded attribution`);
    assert.ok(
      !source.includes("Mary Lolita A."),
      `${relPath} still contains hardcoded attribution`
    );
    assert.ok(!source.includes("Andrea R."), `${relPath} still contains hardcoded attribution`);
  }
});

test("T3.1: 0, 1, 2, and 4 eligible entries never pad with static fallbacks and home caps at 3", async () => {
  for (const count of [0, 1, 2, 4]) {
    const entries = Array.from({ length: count }, (_, idx) => makeSyntheticTestimonial(idx + 1));
    const signals = [];

    const home = await loadTestimonialsSafely(() => Promise.resolve(entries), {
      surface: "home",
      limit: 3,
      onSignal: (signal) => signals.push(signal),
    });
    assert.equal(home.items.length, Math.min(count, 3));
    assert.equal(home.state, count === 0 ? "empty" : "ready");

    const listing = await loadTestimonialsSafely(() => Promise.resolve(entries), {
      surface: "testimonials_page",
      onSignal: (signal) => signals.push(signal),
    });
    assert.equal(listing.items.length, count);
    assert.equal(listing.state, count === 0 ? "empty" : "ready");

    if (count === 0) {
      assert.deepEqual(signals, [
        { surface: "home", state: "empty", count: 0 },
        { surface: "testimonials_page", state: "empty", count: 0 },
      ]);
    } else {
      assert.equal(signals.length, 0);
    }
  }

  // Unpublished entries are excluded even if returned unexpectedly
  const filtered = normalizeEligibleTestimonials([
    makeSyntheticTestimonial(1),
    { ...makeSyntheticTestimonial(2), published: false },
  ]);
  assert.deepEqual(
    filtered.map((item) => item._id),
    ["qa-testimonial-1"]
  );
});

test("T2.1 / T2.3 / T3.2: Sanity errors and malformed payloads return neutral empty state with non-PII signal", async () => {
  const signals = [];

  const failed = await loadTestimonialsSafely(
    () => Promise.reject(new Error("Sanity timeout for Alicia C.M.")),
    { surface: "home", limit: 3, onSignal: (s) => signals.push(s) }
  );
  assert.deepEqual(failed, { items: [], state: "error" });

  const malformed = await loadTestimonialsSafely(() => Promise.resolve({ unexpected: true }), {
    surface: "testimonials_page",
    onSignal: (s) => signals.push(s),
  });
  assert.deepEqual(malformed, { items: [], state: "error" });

  assert.deepEqual(signals, [
    { surface: "home", state: "error", count: 0 },
    { surface: "testimonials_page", state: "error", count: 0 },
  ]);
  for (const signal of signals) {
    const serialized = JSON.stringify(signal);
    assert.ok(!serialized.includes("Alicia"), "Signal must not leak names or error messages");
  }
});

test("T2.2: testimonial revalidation invalidates tag testimonials and / + /testimonios without touching products or courses", async () => {
  const tags = [];
  const paths = [];
  const { revalidateSanityDocument } = loadModule("lib/sanity/revalidate.ts", {
    "next/cache": {
      revalidateTag: (tag) => tags.push(tag),
      revalidatePath: (path) => paths.push(path),
    },
    "@/lib/membership-posts": { syncMembershipPost: () => Promise.resolve() },
  });

  await revalidateSanityDocument({
    documentId: "qa-testimonial-1",
    documentType: "testimonial",
    operation: "delete",
  });

  assert.ok(tags.includes("testimonials"));
  assert.ok(!tags.includes("product"));
  assert.ok(!tags.includes("course"));
  assert.deepEqual(paths, ["/", "/testimonios"]);
});

test("TestimoniosPage renders neutral states on empty and error, and renders exact eligible items when ready", async () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const React = require("react");
  const Link = ({ href, children, ...props }) =>
    React.createElement("a", { href, ...props }, children);

  const { TestimonialCard } = loadModule("components/testimonials/TestimonialCard.tsx", {});

  const renderPage = async (loader) => {
    const { default: TestimoniosPage } = loadModule("app/testimonios/page.tsx", {
      "next/link": { default: Link },
      "@/components/layout/Footer": { Footer: () => null },
      "@/components/layout/Header": { Header: () => null },
      "@/components/testimonials/TestimonialCard": { TestimonialCard },
      "@/lib/auth": { auth: () => Promise.resolve(null) },
      "@/lib/sanity/queries/testimonials": { getPublishedTestimonials: loader },
      "@/lib/testimonials": {
        loadTestimonialsSafely: (fn, opts) =>
          loadTestimonialsSafely(fn, { ...opts, onSignal: () => {} }),
      },
    });
    const element = await TestimoniosPage();
    return renderToStaticMarkup(element);
  };

  const emptyHtml = await renderPage(() => Promise.resolve([]));
  assert.ok(emptyHtml.includes("Aún no hay testimonios publicados en este momento."));
  assert.ok(!emptyHtml.includes("Alicia"));

  const errorHtml = await renderPage(() => Promise.reject(new Error("boom")));
  assert.ok(errorHtml.includes("En este momento no pudimos cargar los testimonios."));
  assert.ok(!errorHtml.includes("Alicia"));

  const readyHtml = await renderPage(() =>
    Promise.resolve([
      { ...makeSyntheticTestimonial(1), countryEmoji: "🇨🇴" },
      makeSyntheticTestimonial(2),
    ])
  );
  assert.ok(readyHtml.includes("PRUEBA — Testimonio sintético #1 — NO REAL."));
  assert.ok(readyHtml.includes("PRUEBA — Testimonio sintético #2 — NO REAL."));
  assert.ok(readyHtml.includes("🇨🇴"));
  assert.ok(readyHtml.includes("<blockquote"));
  assert.ok(!readyHtml.includes("Alicia"));
});
