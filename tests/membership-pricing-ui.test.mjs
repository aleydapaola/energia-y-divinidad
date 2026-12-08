import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, Module } from "node:module";
import test from "node:test";

import {
  buildMembershipAuthRedirectUrl,
  calculateAnnualSavings,
  formatSavingsLabel,
} from "../lib/membership-pricing.ts";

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

const sampleTiers = [
  {
    _id: "tier-esencia",
    name: "Esencia",
    slug: { current: "esencia" },
    tagline: "Conexión mensual para sostener tu práctica",
    tierLevel: 1,
    ctaButtonText: "Quiero mi Periodo de Prueba",
    pricing: { monthlyPriceUSD: 22, yearlyPriceUSD: 239, yearlyDiscount: 15 },
    trialPeriod: { enabled: true, durationDays: 7 },
    features: [
      {
        feature: "Encuentro mensual",
        description: "Acceso en vivo al encuentro mensual de canalización.",
        included: true,
      },
      { feature: "Acceso desde la web", included: true },
    ],
  },
  {
    _id: "tier-divinidad",
    name: "Divinidad",
    slug: { current: "divinidad" },
    tagline: "Acompañamiento semanal completo",
    tierLevel: 2,
    ctaButtonText: "Quiero mi Periodo de Prueba",
    pricing: { monthlyPriceUSD: 33, yearlyPriceUSD: 357, yearlyDiscount: 15 },
    trialPeriod: { enabled: true, durationDays: 7 },
    features: [{ feature: "4 encuentros semanales", included: true }],
  },
];

test("M1.3: calculates exact annual savings in minor units for 22/239 and 33/357 USD and hides invalid or non-favorable claims", () => {
  const esencia = calculateAnnualSavings(sampleTiers[0], "USD");
  assert.equal(esencia?.savingsAmount, 25);
  assert.equal(esencia?.savingsCents, 2500);
  assert.equal(esencia?.percentApprox, 9);
  assert.equal(formatSavingsLabel(esencia, "USD"), "Ahorras $25 USD al año (aprox. 9%)");

  const divinidad = calculateAnnualSavings(sampleTiers[1], "USD");
  assert.equal(divinidad?.savingsAmount, 39);
  assert.equal(divinidad?.savingsCents, 3900);
  assert.equal(divinidad?.percentApprox, 10);
  assert.equal(formatSavingsLabel(divinidad, "USD"), "Ahorras $39 USD al año (aprox. 10%)");

  // Missing data or no real savings hides the claim
  assert.equal(calculateAnnualSavings({ pricing: { monthlyPriceUSD: 22 } }, "USD"), null);
  assert.equal(
    calculateAnnualSavings({ pricing: { monthlyPriceUSD: 22, yearlyPriceUSD: 264 } }, "USD"),
    null
  );
  assert.equal(
    calculateAnnualSavings({ pricing: { monthlyPriceUSD: 22, yearlyPriceUSD: 280 } }, "USD"),
    null
  );
  assert.equal(calculateAnnualSavings(sampleTiers[0], "EUR"), null);
});

test("M1.2 / M1.4: PricingSection renders full cards without redundant switcher and collapses long feature descriptions", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const React = require("react");
  const Link = ({ href, children, ...props }) =>
    React.createElement("a", { href, ...props }, children);

  const pricingHelper = loadComponent("lib/membership-pricing.ts", {});
  const { PricingCard } = loadComponent("components/membership/pricing-card.tsx", {
    "next/link": { default: Link },
    "@/lib/catalog-presentation": { membershipPresentationHref: (slug) => `/membresia/${slug}` },
    "@/lib/membership-pricing": pricingHelper,
  });

  const renderSection = (interval, tiers = sampleTiers) => {
    const states = ["USD", interval];
    let idx = 0;
    const { PricingSection } = loadComponent("components/membership/pricing-section.tsx", {
      react: { ...React, useState: () => [states[idx++], () => {}] },
      "next/navigation": { useRouter: () => ({ push: () => {} }) },
      "@/lib/membership-pricing": pricingHelper,
      "./pricing-card": { PricingCard },
    });
    return renderToStaticMarkup(
      React.createElement(PricingSection, { tiers, isAuthenticated: false })
    );
  };

  const monthlyHtml = renderSection("monthly");
  assert.ok(monthlyHtml.includes('id="pricing"'));
  assert.ok(monthlyHtml.includes('id="plan-esencia"'));
  assert.ok(monthlyHtml.includes('id="plan-divinidad"'));
  // Zero redundant switcher or hidden cards
  assert.ok(!monthlyHtml.includes("Resumen comparativo de planes"));
  assert.ok(!monthlyHtml.includes("Elegir Esencia"));
  assert.ok(!monthlyHtml.includes("Elegir Divinidad"));
  assert.ok(!monthlyHtml.includes("hidden md:flex"));
  // Collapsible benefit details keep cards compact while preserving full copy
  assert.ok(monthlyHtml.includes("<details"));
  assert.ok(monthlyHtml.includes("<summary"));
  assert.ok(monthlyHtml.includes("Pulsa un beneficio para ver el detalle"));
  assert.ok(monthlyHtml.includes("Acceso en vivo al encuentro mensual de canalización."));
  assert.ok(monthlyHtml.includes("— Plan Esencia"));
  assert.ok(monthlyHtml.includes("— Plan Divinidad"));

  const yearlyHtml = renderSection("yearly");
  assert.ok(yearlyHtml.includes("Ahorras $25 USD al año (aprox. 9%)"));
  assert.ok(yearlyHtml.includes("Ahorras $39 USD al año (aprox. 10%)"));
  assert.ok(!yearlyHtml.includes("Ahorra 15%"));

  // When no tier has favorable annual savings, the "Ahorra" badge and savings text are hidden
  const noSavingsTiers = sampleTiers.map((tier) => ({
    ...tier,
    pricing: { monthlyPriceUSD: 20, yearlyPriceUSD: 240, yearlyDiscount: 20 },
  }));
  const noSavingsHtml = renderSection("yearly", noSavingsTiers);
  assert.ok(!noSavingsHtml.includes("Ahorra"));
});

test("M1.4: unauthenticated selection preserves tier, interval and currency across sign-in callback URL", () => {
  const redirectUrl = buildMembershipAuthRedirectUrl("tier-divinidad", "yearly", "USD");
  assert.equal(
    redirectUrl,
    "/auth/signin?callbackUrl=%2Fmembresia%2Fcheckout%3Ftier%3Dtier-divinidad%26interval%3Dyearly%26currency%3DUSD"
  );
  const parsed = new URL("https://preview.test" + redirectUrl);
  const callback = new URL("https://preview.test" + parsed.searchParams.get("callbackUrl"));
  assert.equal(callback.pathname, "/membresia/checkout");
  assert.equal(callback.searchParams.get("tier"), "tier-divinidad");
  assert.equal(callback.searchParams.get("interval"), "yearly");
  assert.equal(callback.searchParams.get("currency"), "USD");
});
