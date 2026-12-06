import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, Module } from "node:module";
import test from "node:test";

import { formatPrice, hasCartCoursePrice } from "../lib/stores/cart-store.ts";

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

function normalizeSpaces(text) {
  return text.replace(/\u00a0/g, " ");
}

test("Academia displays each currency code once with regional grouping", () => {
  assert.equal(normalizeSpaces(formatPrice(5_200_000, "COP")), "COP 5.200.000");
  assert.equal(normalizeSpaces(formatPrice(1_200, "USD")), "USD 1,200");
});

test("a paid course is unavailable in a currency with no positive finite price", () => {
  for (const priceUSD of [undefined, null, 0, -1, NaN, Infinity]) {
    const course = { price: 5_200_000, priceUSD, isFree: false };
    assert.equal(hasCartCoursePrice(course, "COP"), true);
    assert.equal(hasCartCoursePrice(course, "USD"), false);
  }
  assert.equal(hasCartCoursePrice({ price: 0, priceUSD: 0, isFree: false }, "USD"), false);
});

test("explicitly free courses and previously saved zero-price enrollments remain available", () => {
  assert.equal(hasCartCoursePrice({ isFree: true }, "USD"), true);
  assert.equal(hasCartCoursePrice({ price: 0, priceUSD: 0 }, "COP"), true);
  assert.equal(hasCartCoursePrice({ price: 5_200_000, priceUSD: 1_200 }, "USD"), true);
});

test("CourseCard and CourseSidebar show COP/USD codes, accessible strike-through prices, and guard missing prices", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const React = require("react");
  const courseSlug = loadComponent("lib/course-slug.ts", {});
  const AddToCartButton = ({ course }) =>
    React.createElement(
      "button",
      { type: "button", "data-testid": "add-to-cart" },
      course.isFree ? "Obtener gratis" : "Añadir al carrito"
    );
  const Link = ({ href, children, ...props }) =>
    React.createElement("a", { href, ...props }, children);

  const { CourseCard } = loadComponent("components/academia/CourseCard.tsx", {
    "next/image": { default: () => null },
    "next/link": { default: Link },
    "@/components/cart/AddToCartButton": { AddToCartButton },
    "@/lib/course-slug": courseSlug,
    "@/lib/stores/cart-store": { formatPrice },
    "@/sanity/lib/image": {
      urlFor: () => ({ width: () => ({ height: () => ({ url: () => "/img.jpg" }) }) }),
    },
  });

  const { CourseSidebar } = loadComponent("components/academia/CourseSidebar.tsx", {
    "next/link": { default: Link },
    "@/components/cart/AddToCartButton": { AddToCartButton },
    "@/lib/course-slug": courseSlug,
    "@/lib/stores/cart-store": { formatPrice },
  });

  const paidCourse = {
    _id: "course-luz",
    title: "Formación Canaliza tu Luz",
    slug: { current: "formacion-canaliza-tu-luz" },
    courseType: "modular",
    price: 5_200_000,
    priceUSD: 1_200,
    compareAtPrice: 6_000_000,
    compareAtPriceUSD: 1_500,
    isFree: false,
    visibility: "public",
  };

  // A2.1: Direct COP view with discount strike-through and accessible label
  const cardCop = normalizeSpaces(
    renderToStaticMarkup(React.createElement(CourseCard, { course: paidCourse, currency: "COP" }))
  );
  assert.ok(cardCop.includes("COP 5.200.000"));
  assert.ok(cardCop.includes("<del"));
  assert.ok(cardCop.includes("Precio anterior: "));
  assert.ok(cardCop.includes("COP 6.000.000"));
  assert.ok(!cardCop.includes("COP COP"));
  assert.ok(cardCop.includes('data-testid="add-to-cart"'));

  const sidebarCop = normalizeSpaces(
    renderToStaticMarkup(
      React.createElement(CourseSidebar, { course: paidCourse, currency: "COP" })
    )
  );
  assert.ok(sidebarCop.includes("COP 5.200.000"));
  assert.ok(sidebarCop.includes("Precio anterior: "));
  assert.ok(sidebarCop.includes("COP 6.000.000"));
  assert.ok(sidebarCop.includes('data-testid="add-to-cart"'));

  // A2.2: USD view
  const sidebarUsd = normalizeSpaces(
    renderToStaticMarkup(
      React.createElement(CourseSidebar, { course: paidCourse, currency: "USD" })
    )
  );
  assert.ok(sidebarUsd.includes("USD 1,200"));
  assert.ok(sidebarUsd.includes("USD 1,500"));
  assert.ok(!sidebarUsd.includes("USD USD"));

  // A2.3: Paid course missing USD price must NOT show Gratis or AddToCartButton
  const missingUsdCourse = { ...paidCourse, priceUSD: 0, compareAtPriceUSD: undefined };
  const cardMissingUsd = normalizeSpaces(
    renderToStaticMarkup(
      React.createElement(CourseCard, { course: missingUsdCourse, currency: "USD" })
    )
  );
  assert.ok(cardMissingUsd.includes("Precio no disponible en USD"));
  assert.ok(!cardMissingUsd.includes("Gratis"));
  assert.ok(!cardMissingUsd.includes('data-testid="add-to-cart"'));

  const sidebarMissingUsd = normalizeSpaces(
    renderToStaticMarkup(
      React.createElement(CourseSidebar, { course: missingUsdCourse, currency: "USD" })
    )
  );
  assert.ok(sidebarMissingUsd.includes("Precio no disponible en USD"));
  assert.ok(!sidebarMissingUsd.includes("Gratis"));
  assert.ok(!sidebarMissingUsd.includes('data-testid="add-to-cart"'));

  // A2.3: Explicitly free course
  const freeCourse = {
    ...paidCourse,
    price: 0,
    priceUSD: 0,
    compareAtPrice: undefined,
    compareAtPriceUSD: undefined,
    isFree: true,
  };
  const sidebarFree = normalizeSpaces(
    renderToStaticMarkup(
      React.createElement(CourseSidebar, { course: freeCourse, currency: "USD" })
    )
  );
  assert.ok(sidebarFree.includes("Gratis"));
  assert.ok(sidebarFree.includes("Añádelo a tu cuenta gratis"));
  assert.ok(sidebarFree.includes("Obtener gratis"));

  // A2.4: Private course without access vs owned course
  const privateCourse = { ...paidCourse, visibility: "private" };
  const sidebarPrivate = normalizeSpaces(
    renderToStaticMarkup(
      React.createElement(CourseSidebar, { course: privateCourse, currency: "COP" })
    )
  );
  assert.ok(sidebarPrivate.includes("Acceso restringido"));
  assert.ok(sidebarPrivate.includes("Acceso por invitación"));
  assert.ok(!sidebarPrivate.includes("COP 5.200.000"));
  assert.ok(!sidebarPrivate.includes('data-testid="add-to-cart"'));

  const sidebarOwned = normalizeSpaces(
    renderToStaticMarkup(
      React.createElement(CourseSidebar, {
        course: privateCourse,
        currency: "COP",
        hasAccess: true,
      })
    )
  );
  assert.ok(sidebarOwned.includes("Ya tienes acceso"));
  assert.ok(sidebarOwned.includes("Acceder al Curso"));
  assert.ok(!sidebarOwned.includes('data-testid="add-to-cart"'));
});

test("AcademiaCheckoutClient blocks checkout when a paid course lacks price in the active currency", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const React = require("react");
  const states = [null, "paypal_direct", 1, false, null, true];
  let idx = 0;
  const store = {
    items: [
      {
        id: "course-no-usd",
        title: "Curso solo COP",
        price: 5_200_000,
        priceUSD: 0,
        isFree: false,
      },
    ],
  };

  const { AcademiaCheckoutClient } = loadComponent(
    "app/academia/checkout/AcademiaCheckoutClient.tsx",
    {
      react: { ...React, useState: () => [states[idx++], () => {}], useEffect: () => {} },
      "next/navigation": { useRouter: () => ({ push: () => {} }) },
      "next-auth/react": { useSession: () => ({ data: null, status: "unauthenticated" }) },
      "next/image": { default: () => null },
      "next/link": { default: () => null },
      "@/components/cart": { DiscountCodeInput: () => null },
      "@/components/checkout/CheckoutHeader": { CheckoutHeader: () => null },
      "@/components/checkout/InstallmentSelector": { InstallmentSelector: () => null },
      "@/components/checkout/PurchasePolicy": { PurchasePolicy: () => null },
      "@/lib/checkout/installments": loadComponent("lib/checkout/installments.ts", {}),
      "@/lib/purchase-methods": { purchaseMethods: () => [] },
      "@/sanity/lib/image": {},
      "@/lib/stores/cart-store": {
        useCartStore: (selector) => selector(store),
        useCartSummary: () => ({
          discountAmount: 0,
          currency: "USD",
          isEmpty: false,
          isFree: false,
          hasUnavailablePrice: true,
          discount: null,
        }),
        formatPrice,
        hasCartCoursePrice,
      },
    }
  );

  const html = normalizeSpaces(renderToStaticMarkup(React.createElement(AcademiaCheckoutClient)));
  assert.ok(html.includes("Precio no disponible en USD"));
  assert.ok(html.includes("No disponible"));
  assert.ok(!html.includes("Obtener Gratis"));
  assert.ok(html.includes('disabled=""'));
});

test("AcademiaPageClient renders accessible currency toggle controls", () => {
  const { renderToStaticMarkup } = require("react-dom/server");
  const React = require("react");
  const { AcademiaPageClient } = loadComponent("app/academia/AcademiaPageClient.tsx", {
    react: { ...React, useState: () => [true, () => {}], useEffect: () => {} },
    "@/components/academia": { CourseCatalog: () => React.createElement("div", null, "catalog") },
    "@/lib/stores/cart-store": {
      useCartStore: (selector) => selector({ currency: "COP", setCurrency: () => {} }),
    },
  });

  const html = renderToStaticMarkup(React.createElement(AcademiaPageClient, { courses: [] }));
  assert.ok(html.includes('role="group"'));
  assert.ok(html.includes('aria-label="Seleccionar moneda"'));
  assert.ok(html.includes('aria-pressed="true"'));
  assert.ok(html.includes('aria-pressed="false"'));
  assert.ok(html.includes("min-h-[44px]"));
});
