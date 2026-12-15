import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, Module } from "node:module";
import test from "node:test";

import {
  isServiceProductWithoutDrive,
  productUsesDriveDelivery,
  resolveProductPresentation,
} from "../lib/digital-products/offer-presentation.ts";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function loadTs(relative, dependencies = {}) {
  const filename = new URL("../" + relative, import.meta.url).pathname;
  const mod = new Module(filename);
  mod.require = (name) => {
    if (name in dependencies) {
      return dependencies[name];
    }
    if (name.startsWith("@/") || name.startsWith("./")) {
      throw new Error(`Unmocked dependency ${name}`);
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

test("C2.2 / C4.1: Volver a ti annual accompaniment never renders Imagen or Google Drive even with legacy image attachment", () => {
  const volverATi = {
    productType: "digital",
    offerModality: "annual_accompaniment",
    digitalDeliveryVersion: 2,
    hasPrivateFiles: true,
    fileContentTypes: ["image/jpeg"],
    offerDetails: {
      includesDriveAccess: false,
      deliverySummary:
        "25 consultas individuales y 3 trabajos complementarios (opción de 6 presenciales en Bogotá sin costo adicional). No incluye Google Drive.",
      startInstructions:
        "Comienza al confirmarse el pago único o la primera cuota. Recibirás un correo de bienvenida para coordinar tu primer encuentro.",
    },
  };

  assert.equal(isServiceProductWithoutDrive(volverATi), true);
  assert.equal(productUsesDriveDelivery(volverATi), false);

  const presentation = resolveProductPresentation(volverATi);
  assert.equal(presentation.badge, "Programa anual de acompañamiento");
  assert.equal(presentation.deliveryKind, "service");
  assert.doesNotMatch(presentation.badge ?? "", /Imagen/i);
  assert.match(presentation.deliveryLabel ?? "", /25 consultas/i);
  assert.match(presentation.firstStep ?? "", /correo de bienvenida/i);
});

test("C4.2: Un viaje de regreso a ti session package exposes virtual consultations and web account without Drive", () => {
  const paquete10 = {
    productType: "digital",
    offerModality: "session_package",
    digitalDeliveryVersion: 2,
    hasPrivateFiles: false,
  };

  assert.equal(isServiceProductWithoutDrive(paquete10), true);
  assert.equal(productUsesDriveDelivery(paquete10), false);

  const presentation = resolveProductPresentation(paquete10);
  assert.equal(presentation.badge, "Paquete de consultas individuales");
  assert.equal(presentation.deliveryKind, "service");
  assert.match(
    presentation.deliveryLabel ?? "",
    /No incluye formación académica ni acceso a Google Drive/i
  );
  assert.match(presentation.accountNote ?? "", /cuenta en la web/i);
});

test("C4.3: Un mensaje de luz y amor custom audio explains WhatsApp questions, email+WhatsApp delivery, 24h SLA and account", () => {
  const audioPersonalizado = {
    productType: "audio",
    offerModality: "custom_audio",
    digitalDeliveryVersion: 2,
  };

  assert.equal(isServiceProductWithoutDrive(audioPersonalizado), true);
  assert.equal(productUsesDriveDelivery(audioPersonalizado), false);

  const presentation = resolveProductPresentation(audioPersonalizado);
  assert.equal(presentation.badge, "Audio personalizado");
  assert.equal(presentation.deliveryKind, "service");
  assert.match(presentation.firstStep ?? "", /WhatsApp/i);
  assert.match(presentation.firstStep ?? "", /dos preguntas/i);
  assert.match(presentation.deliveryLabel ?? "", /24 horas/i);
  assert.match(presentation.accountNote ?? "", /cuenta en la web/i);
});

test("C2.3 / C4.4: pure downloadable files preserve technical format while incomplete legacy image-only services omit dubious Imagen badge", () => {
  const purePdfDrive = {
    productType: "digital",
    digitalDeliveryVersion: 2,
    hasPrivateFiles: true,
    fileContentTypes: ["application/pdf", "audio/mpeg"],
  };
  assert.equal(productUsesDriveDelivery(purePdfDrive), true);
  const pdfPres = resolveProductPresentation(purePdfDrive);
  assert.equal(pdfPres.badge, "PDF + Audio");
  assert.equal(pdfPres.deliveryKind, "drive");

  const incompleteImageOnlyLegacy = {
    productType: "digital",
    digitalDeliveryVersion: 2,
    hasPrivateFiles: true,
    fileContentTypes: ["image/png"],
  };
  const legacyPres = resolveProductPresentation(incompleteImageOnlyLegacy);
  assert.equal(legacyPres.badge, null);

  const explicitDownloadableImage = {
    productType: "digital",
    offerModality: "downloadable_files",
    digitalDeliveryVersion: 2,
    hasPrivateFiles: true,
    fileContentTypes: ["image/png"],
  };
  assert.equal(resolveProductPresentation(explicitDownloadableImage).badge, "Imagen");

  const freeOnline = {
    productType: "digital",
    isFree: true,
    digitalDeliveryVersion: 2,
    hasPrivateFiles: true,
    fileContentTypes: ["application/pdf"],
  };
  const freePres = resolveProductPresentation(freeOnline);
  assert.equal(freePres.deliveryKind, "free_online");
  assert.match(freePres.deliveryLabel ?? "", /sin descarga/i);
});

test("C2.2: Sanity product schema allows publishing service modalities without dummy private files while keeping file validation for digital downloads", () => {
  const schema = loadTs("sanity/schemas/product.ts", {
    sanity: { defineType: (x) => x, defineField: (x) => x },
    "./objects/catalogPresentation": { presentationField: () => ({ name: "presentation" }) },
  }).default;

  const validateFiles = schema.fields
    .find((f) => f.name === "privateDigitalFiles")
    .validation({ custom: (fn) => fn });

  assert.equal(
    validateFiles([], {
      document: { digitalDeliveryVersion: 2, offerModality: "annual_accompaniment" },
    }),
    true
  );
  assert.equal(
    validateFiles([], {
      document: { digitalDeliveryVersion: 2, offerModality: "session_package" },
    }),
    true
  );
  assert.equal(
    validateFiles([], {
      document: { digitalDeliveryVersion: 2, offerModality: "custom_audio" },
    }),
    true
  );
  assert.notEqual(
    validateFiles([], {
      document: {
        digitalDeliveryVersion: 2,
        offerModality: "annual_accompaniment",
        offerDetails: { includesDriveAccess: true },
      },
    }),
    true
  );
  assert.notEqual(
    validateFiles([], {
      document: { digitalDeliveryVersion: 2, offerModality: "downloadable_files" },
    }),
    true
  );
});

test("C3.3 / C3.4: DigitalProductCheckout separates per-item instructions for mixed carts and only requires Drive sign-in for Drive items", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const Link = ({ href, children, ...props }) =>
    React.createElement("a", { href, ...props }, children);

  const { DigitalProductCheckout } = loadTs("app/productos/[slug]/DigitalProductCheckout.tsx", {
    react: React,
    "next/link": { default: Link },
    "next/navigation": { useRouter: () => ({ push: () => {} }) },
    "next-auth/react": { useSession: () => ({ data: null }) },
    "@/components/checkout/CheckoutDiscountField": { CheckoutDiscountField: () => null },
    "@/components/checkout/InstallmentSelector": { InstallmentSelector: () => null },
    "@/components/checkout/PurchasePolicy": { PurchasePolicy: () => null },
    "@/lib/checkout/installments": { getAvailableInstallmentOptions: () => [] },
    "@/lib/digital-products/prices": loadTs("lib/digital-products/prices.ts"),
    "@/lib/purchase-methods": {
      purchaseMethods: () => [
        { method: "paypal_direct", label: "PayPal", description: "USD" },
        { method: "breb_manual", label: "Bre-B", description: "COP" },
      ],
    },
  });

  // Service-only checkout does NOT show Drive sign-in gate
  const serviceHtml = renderToStaticMarkup(
    React.createElement(DigitalProductCheckout, {
      driveDelivery: false,
      products: [
        {
          id: "prod-volver-a-ti",
          title: "Volver a ti",
          price: 1000000,
          priceUSD: 250,
          deliveryKind: "service",
          checkoutInstruction:
            "Tras confirmar el pago recibirás un correo de bienvenida para coordinar tu primer encuentro.",
        },
      ],
    })
  );
  assert.doesNotMatch(serviceHtml, /El acceso a Drive es exclusivo del titular/);
  assert.match(serviceHtml, /correo de bienvenida para coordinar tu primer encuentro/);
  assert.match(serviceHtml, /primer encuentro\. Recibirás un correo con el acceso a tu cuenta\./);

  // Mixed cart (service + Drive) separates per-item instructions and keeps Drive sign-in gate
  const mixedCartHtml = renderToStaticMarkup(
    React.createElement(DigitalProductCheckout, {
      removeItem: () => {},
      driveDelivery: true,
      products: [
        {
          id: "prod-audio",
          title: "Un mensaje de luz y amor",
          price: 150000,
          priceUSD: 40,
          driveDelivery: false,
          deliveryKind: "service",
          checkoutInstruction: "Escribe al WhatsApp oficial con hasta dos preguntas.",
        },
        {
          id: "prod-drive",
          title: "Guía PDF Drive",
          price: 80000,
          priceUSD: 20,
          driveDelivery: true,
          deliveryKind: "drive",
          checkoutInstruction: "Acceso lector por Google Drive desde Mis compras.",
        },
      ],
    })
  );
  assert.match(mixedCartHtml, /Cómo recibirás cada artículo/);
  assert.match(mixedCartHtml, /Un mensaje de luz y amor.*Escribe al WhatsApp oficial/s);
  assert.match(mixedCartHtml, /Guía PDF Drive.*Google Drive desde Mis compras/s);
  assert.match(mixedCartHtml, /El acceso a Drive es exclusivo del titular/);
});

test("C3.4: quoteCatalogItem skips Drive snapshot for service modalities without Drive while preserving Drive snapshot for file products", async () => {
  let driveSnapshotCalls = 0;
  const mockClientFor = (doc) => ({
    withConfig: () => ({
      fetch: () => Promise.resolve(doc),
    }),
  });

  const serviceQuoteMod = loadTs("lib/checkout/catalog-quote.ts", {
    "@/sanity/lib/client": {
      client: mockClientFor({
        _id: "prod-volver-a-ti",
        title: "Volver a ti",
        status: "active",
        price: 5000000,
        priceUSD: 1200,
        productType: "digital",
        offerModality: "annual_accompaniment",
        offerDetails: { includesDriveAccess: false },
        digitalDeliveryVersion: 2,
        privateDigitalFiles: [],
      }),
    },
    "@/sanity/lib/projections": { pricingProjection: "price, priceUSD" },
    "@/lib/digital-products/drive-delivery": {
      driveCheckoutSnapshot: () => {
        driveSnapshotCalls += 1;
        return Promise.resolve({ environment: "preview", folderId: "folder-1" });
      },
    },
  });

  const serviceQuote = await serviceQuoteMod.quoteCatalogItem({
    productType: "product",
    productId: "prod-volver-a-ti",
    currency: "COP",
  });
  assert.equal(serviceQuote.driveDelivery, undefined);
  assert.equal(driveSnapshotCalls, 0);

  const driveQuoteMod = loadTs("lib/checkout/catalog-quote.ts", {
    "@/sanity/lib/client": {
      client: mockClientFor({
        _id: "prod-drive",
        title: "Guía PDF",
        status: "active",
        price: 80000,
        priceUSD: 20,
        productType: "digital",
        offerModality: "downloadable_files",
        digitalDeliveryVersion: 2,
        privateDigitalFiles: [{ internalFileRef: "11111111-1111-1111-1111-111111111111" }],
      }),
    },
    "@/sanity/lib/projections": { pricingProjection: "price, priceUSD" },
    "@/lib/digital-products/drive-delivery": {
      driveCheckoutSnapshot: () => {
        driveSnapshotCalls += 1;
        return Promise.resolve({ environment: "preview", folderId: "folder-1" });
      },
    },
  });

  const driveQuote = await driveQuoteMod.quoteCatalogItem({
    productType: "product",
    productId: "prod-drive",
    currency: "COP",
  });
  assert.deepEqual(driveQuote.driveDelivery, { environment: "preview", folderId: "folder-1" });
  assert.equal(driveSnapshotCalls, 1);
});

test("C1.2 / refund policies: PurchasePolicy renders modality-specific policies (30d/15d/3h) and preserves 14d for downloadable files", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const Link = ({ href, children, ...props }) =>
    React.createElement("a", { href, ...props }, children);
  const policyMod = loadTs("lib/commercial-policy.ts");
  const { PurchasePolicy } = loadTs("components/checkout/PurchasePolicy.tsx", {
    react: React,
    "next/link": { default: Link },
    "@/lib/commercial-policy": policyMod,
  });

  const annualHtml = renderToStaticMarkup(
    React.createElement(PurchasePolicy, {
      kind: "product",
      modalities: ["annual_accompaniment"],
    })
  );
  assert.match(annualHtml, /30 días calendario/);
  assert.match(annualHtml, /\$700\.000 COP/);

  const packageHtml = renderToStaticMarkup(
    React.createElement(PurchasePolicy, {
      kind: "product",
      modalities: ["session_package"],
    })
  );
  assert.match(packageHtml, /15 días calendario/);
  assert.match(packageHtml, /\$350\.000 COP/);

  const audioHtml = renderToStaticMarkup(
    React.createElement(PurchasePolicy, {
      kind: "product",
      modalities: ["custom_audio"],
    })
  );
  assert.match(audioHtml, /3 horas/);
  assert.match(audioHtml, /100 %/);

  const mixedHtml = renderToStaticMarkup(
    React.createElement(PurchasePolicy, {
      kind: "product",
      modalities: ["custom_audio", "downloadable_files", "custom_audio"],
    })
  );
  assert.match(mixedHtml, /3 horas/);
  assert.match(mixedHtml, /14 días naturales/);
  assert.equal((mixedHtml.match(/3 horas/g) || []).length, 1);
});
