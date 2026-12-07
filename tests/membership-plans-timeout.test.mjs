import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, Module } from "node:module";
import test from "node:test";

import {
  createLatestAttemptTracker,
  DEFAULT_MEMBERSHIP_PLANS_TIMEOUT_MS,
  loadMembershipTiers,
  resolveMembershipPlansTimeoutMs,
} from "../lib/membership-plans-loader.ts";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function loadComponent(file, deps) {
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

test("M2.1: timeout configuration defaults to 10s and validates bounds", () => {
  assert.equal(DEFAULT_MEMBERSHIP_PLANS_TIMEOUT_MS, 10_000);
  assert.equal(resolveMembershipPlansTimeoutMs(undefined), 10_000);
  assert.equal(resolveMembershipPlansTimeoutMs(""), 10_000);
  assert.equal(resolveMembershipPlansTimeoutMs("abc"), 10_000);
  assert.equal(resolveMembershipPlansTimeoutMs("500"), 10_000);
  assert.equal(resolveMembershipPlansTimeoutMs("999999"), 10_000);
  assert.equal(resolveMembershipPlansTimeoutMs("8000"), 8_000);
});

test("M2.3: handles valid plans, empty list, HTTP 500/503, and unexpected JSON", async () => {
  const sampleTiers = [
    { _id: "tier-1", name: "Plan 1" },
    { _id: "tier-2", name: "Plan 2" },
  ];

  const okResult = await loadMembershipTiers({
    fetchImpl: () => Promise.resolve(new Response(JSON.stringify(sampleTiers), { status: 200 })),
    timeoutMs: 1_000,
  });
  assert.deepEqual(okResult, { status: "ready", tiers: sampleTiers });

  const emptyResult = await loadMembershipTiers({
    fetchImpl: () => Promise.resolve(new Response("[]", { status: 200 })),
    timeoutMs: 1_000,
  });
  assert.deepEqual(emptyResult, { status: "ready", tiers: [] });

  for (const status of [500, 503]) {
    const failResult = await loadMembershipTiers({
      fetchImpl: () => Promise.resolve(new Response("error", { status })),
      timeoutMs: 1_000,
    });
    assert.deepEqual(failResult, { status: "error" });
  }

  const nonArrayResult = await loadMembershipTiers({
    fetchImpl: () => Promise.resolve(new Response(JSON.stringify({ plans: [] }), { status: 200 })),
    timeoutMs: 1_000,
  });
  assert.deepEqual(nonArrayResult, { status: "error" });

  const badJsonResult = await loadMembershipTiers({
    fetchImpl: () => Promise.resolve(new Response("{invalid", { status: 200 })),
    timeoutMs: 1_000,
  });
  assert.deepEqual(badJsonResult, { status: "error" });
});

test("M2.2: stalled request aborts on timeout and distinguishes timeout from unmount abort", async () => {
  let abortedByTimeout = false;
  const timeoutResult = await loadMembershipTiers({
    timeoutMs: 30,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          abortedByTimeout = true;
          reject(new DOMException("Aborted", "AbortError"));
        });
      }),
  });
  assert.equal(abortedByTimeout, true);
  assert.deepEqual(timeoutResult, { status: "timeout" });

  // Unmount abort before timeout returns "aborted" instead of "timeout"
  const unmountController = new AbortController();
  let abortedByUnmount = false;
  const unmountPromise = loadMembershipTiers({
    timeoutMs: 5_000,
    signal: unmountController.signal,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          abortedByUnmount = true;
          reject(new DOMException("Aborted", "AbortError"));
        });
      }),
  });
  unmountController.abort();
  const unmountResult = await unmountPromise;
  assert.equal(abortedByUnmount, true);
  assert.deepEqual(unmountResult, { status: "aborted" });
});

test("M2.3: late response from earlier attempt is discarded and second successful retry governs UI", async () => {
  const tracker = createLatestAttemptTracker();
  let state = { plansState: "loading", tiers: [] };

  let resolveFirst;
  const attempt1Id = tracker.next();
  const attempt1 = loadMembershipTiers({
    timeoutMs: 5_000,
    fetchImpl: () =>
      new Promise((resolve) => {
        resolveFirst = resolve;
      }),
  }).then((result) => {
    if (tracker.isCurrent(attempt1Id) && result.status === "ready") {
      state = { plansState: "ready", tiers: result.tiers };
    }
  });

  // Second retry fires before attempt 1 settles and succeeds first
  const attempt2Id = tracker.next();
  const attempt2Tiers = [{ _id: "tier-fresh", name: "Plan vigente" }];
  const result2 = await loadMembershipTiers({
    timeoutMs: 5_000,
    fetchImpl: () => Promise.resolve(new Response(JSON.stringify(attempt2Tiers), { status: 200 })),
  });
  if (tracker.isCurrent(attempt2Id) && result2.status === "ready") {
    state = { plansState: "ready", tiers: result2.tiers };
  }

  // Attempt 1 resolves late with stale data
  resolveFirst(
    new Response(JSON.stringify([{ _id: "tier-stale", name: "Obsoleto" }]), { status: 200 })
  );
  await attempt1;

  assert.deepEqual(state, { plansState: "ready", tiers: attempt2Tiers });
});

test("M2.3: MembresiaPage renders accessible loading, timeout and error recovery controls", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const React = require("react");
  const Link = ({ href, children, ...props }) =>
    React.createElement("a", { href, ...props }, children);

  const renderForState = (plansState) => {
    const states = [[], plansState, 0, null];
    let idx = 0;
    const { default: MembresiaPage } = loadComponent("app/membresia/page.tsx", {
      react: {
        ...React,
        useState: () => [states[idx++], () => {}],
        useEffect: () => {},
        useRef: (initial) => ({ current: initial }),
      },
      "next/link": { default: Link },
      "next-auth/react": { useSession: () => ({ data: null, status: "unauthenticated" }) },
      "@/components/layout/Footer": { Footer: () => null },
      "@/components/layout/Header": { Header: () => null },
      "@/components/membership/pricing-section": { PricingSection: () => null },
      "@/components/testimonials/MembershipTestimonialsSection": {
        MembershipTestimonialsSection: () => null,
      },
      "@/lib/membership-plans-loader": {
        createLatestAttemptTracker,
        loadMembershipTiers,
        resolveMembershipPlansTimeoutMs,
      },
    });
    return renderToStaticMarkup(React.createElement(MembresiaPage));
  };

  const loadingHtml = renderForState("loading");
  assert.ok(loadingHtml.includes('role="status"'));
  assert.ok(loadingHtml.includes("Cargando planes…"));

  const timeoutHtml = renderForState("timeout");
  assert.ok(timeoutHtml.includes('role="alert"'));
  assert.ok(timeoutHtml.includes("La carga de los planes está tardando más de lo esperado."));
  assert.ok(timeoutHtml.includes("Volver a intentar"));
  assert.ok(timeoutHtml.includes("min-h-11"));

  const errorHtml = renderForState("error");
  assert.ok(errorHtml.includes('role="alert"'));
  assert.ok(errorHtml.includes("No pudimos cargar los planes en este momento."));
  assert.ok(errorHtml.includes("Volver a intentar"));
});
