import { client } from "@/sanity/lib/client";
import { pricingProjection } from "@/sanity/lib/projections";

export type PurchaseKind = "session" | "pack" | "event" | "product" | "course";
export const SESSION_PACK_PRICES = { COP: 1850000, USD: 450 }; // Existing published offer, unchanged.
export async function quoteCatalogItem(input: {
  productType: string;
  productId: string;
  currency: "COP" | "USD";
  seats?: number;
  scheduledAt?: string;
  installmentCount?: number;
  snapshotProductFiles?: boolean;
  userId?: string;
}) {
  const { productType, productId, currency } = input;
  if (!["session", "pack", "event", "product", "course"].includes(productType)) {
    throw new Error("Tipo de compra no disponible en este checkout.");
  }
  const type = productType === "session" || productType === "pack" ? "sessionConfig" : productType;
  const doc = await client.withConfig({ useCdn: false }).fetch<{
    _id: string;
    title: string;
    status?: string;
    isFree?: boolean;
    price?: number;
    priceUSD?: number;
    productType?: string;
    offerModality?: string | null;
    offerDetails?: { includesDriveAccess?: boolean | null } | null;
    digitalDeliveryVersion?: number;
    privateDigitalFiles?: {
      internalFileRef?: string;
      _key: string;
      title?: string;
      description?: string;
      pathname?: string;
      originalFilename?: string;
    }[];
    digitalFiles?: {
      _key: string;
      title?: string;
      description?: string;
      asset?: { url?: string; originalFilename?: string };
    }[];
    earlyBirdPrice?: number;
    earlyBirdDeadline?: string;
    eventDate?: string;
    maxPerBooking?: number;
    capacity?: number;
    visibility?: string;
  } | null>(`*[_type == $type && published == true && !(status in ["paused", "sold_out", "discontinued", "coming_soon", "inactive"]) && !(_id in path("drafts.**")) && ($type == "sessionConfig" || _id == $id)][0]{_id,title,status,${pricingProjection},productType,offerModality,offerDetails{includesDriveAccess},digitalDeliveryVersion,privateDigitalFiles[]{internalFileRef${input.snapshotProductFiles ? ",_key,title,description,pathname,originalFilename" : ""}}${input.snapshotProductFiles ? ",digitalFiles[]{_key,title,description,asset->{url,originalFilename}}" : ""},earlyBirdPrice,earlyBirdDeadline,eventDate,maxPerBooking,capacity,visibility}`, { type, id: productId });
  let privateAuthorized = false;
  if (doc?.visibility === "private" && productType === "course" && input.userId) {
    const { canViewPrivateCourse } = await import("@/lib/services/course-invitations");
    privateAuthorized = await canViewPrivateCourse(input.userId, productId);
  }
  if (!doc || (doc.visibility === "private" && !privateAuthorized)) {
    throw new Error("Producto no disponible.");
  }
  if (
    productType === "product" &&
    (doc.status !== "active" ||
      doc.isFree === true ||
      !["digital", "ebook", "audio", "course"].includes(doc.productType || ""))
  ) {
    throw new Error("Este checkout es para productos digitales.");
  }
  let amount =
    productType === "pack"
      ? SESSION_PACK_PRICES[currency]
      : currency === "COP"
        ? doc.price
        : doc.priceUSD;
  const isFreeEvent = productType === "event" && doc.isFree === true;
  let scheduledAt = productType === "pack" ? null : input.scheduledAt || null;
  let seats = 1;
  if (productType === "event") {
    seats = input.seats ?? 1;
    if (!Number.isInteger(seats) || seats < 1 || seats > (doc.maxPerBooking || 10)) {
      throw new Error("Número de plazas inválido.");
    }
    const eventTime = Date.parse(doc.eventDate ?? "");
    if (
      !doc.eventDate ||
      !Number.isFinite(eventTime) ||
      eventTime <= Date.now() ||
      doc.status === "cancelled" ||
      doc.status === "completed"
    ) {
      throw new Error("Este evento ya no admite reservas.");
    }
    scheduledAt = doc.eventDate;
    if (isFreeEvent) {
      amount = 0;
    } else if (
      currency === "COP" &&
      doc.earlyBirdPrice != null &&
      doc.earlyBirdDeadline &&
      Date.parse(doc.earlyBirdDeadline) > Date.now()
    ) {
      amount = doc.earlyBirdPrice;
    }
    amount = amount === undefined ? undefined : amount * seats;
  }
  if (
    productType === "session" &&
    scheduledAt &&
    (!Number.isFinite(Date.parse(scheduledAt)) || Date.parse(scheduledAt) <= Date.now())
  ) {
    throw new Error("Selecciona una fecha futura válida.");
  }
  if (typeof amount !== "number" || !Number.isFinite(amount) || (!isFreeEvent && amount <= 0)) {
    throw new Error(`Precio en ${currency} no configurado.`);
  }
  const baseAmount = amount;
  let installmentPlan:
    | {
        totalInstallments: number;
        installmentNumber: number;
        installmentAmount: number;
        installmentAmounts: number[];
        totalAmount: number;
        baseAmount: number;
        intervalDays: number;
        graceDays: number;
      }
    | undefined;
  let installmentConfig:
    | import("@/lib/checkout/installments").SanityInstallmentsConfig
    | null
    | undefined;
  if (input.installmentCount && input.installmentCount > 1) {
    if (isFreeEvent) {
      throw new Error("Las cuotas no aplican a eventos gratuitos.");
    }
    if (productType === "course" && doc.visibility === "private") {
      throw new Error("Las formaciones privadas utilizan acuerdos personalizados de cuotas.");
    }
    const [{ resolveSelectedInstallmentOption }, { getInstallmentOfferConfig }] = await Promise.all(
      [import("@/lib/checkout/installments"), import("@/lib/services/installment-config")]
    );
    let itemKey = doc._id;
    if (productType === "session") {
      itemKey = "single";
    } else if (productType === "pack") {
      itemKey = "pack";
    }
    installmentConfig = await getInstallmentOfferConfig(productType as PurchaseKind, itemKey);
    const selected = resolveSelectedInstallmentOption(
      installmentConfig,
      currency,
      baseAmount,
      input.installmentCount,
      productType === "event" ? seats : 1
    );
    if (selected) {
      amount = selected.installmentAmount;
      installmentPlan = {
        totalInstallments: selected.count,
        installmentNumber: 1,
        installmentAmount: selected.installmentAmount,
        installmentAmounts: selected.installmentAmounts,
        totalAmount: selected.totalAmount,
        baseAmount: selected.baseAmount,
        intervalDays: selected.intervalDays,
        graceDays: selected.graceDays,
      };
    }
  }
  // Load the private delivery service only for Drive products (never for service modalities without Drive).
  const isServiceWithoutDrive =
    ["annual_accompaniment", "session_package", "custom_audio"].includes(
      String(doc.offerModality || "")
    ) && doc.offerDetails?.includesDriveAccess !== true;
  const driveDelivery =
    productType === "product" && doc.digitalDeliveryVersion === 2 && !isServiceWithoutDrive
      ? await (
          await import("@/lib/digital-products/drive-delivery")
        ).driveCheckoutSnapshot(
          doc._id,
          (doc.privateDigitalFiles || []).map((file) => file.internalFileRef || "")
        )
      : undefined;
  return {
    driveDelivery,
    legacyFiles:
      input.snapshotProductFiles && !driveDelivery
        ? {
            privateDigitalFiles: (doc.privateDigitalFiles ?? []).map(
              ({ _key, title, description, pathname, originalFilename }) => ({
                _key,
                title: title ?? null,
                description: description ?? null,
                pathname: pathname ?? null,
                originalFilename: originalFilename ?? null,
              })
            ),
            digitalFiles: doc.digitalFiles ?? [],
          }
        : undefined,
    amount,
    baseAmount,
    ...(installmentConfig ? { installmentConfig } : {}),
    capacity: doc.capacity,
    productId: doc._id,
    productName: productType === "pack" ? "Pack de 8 Sesiones" : doc.title,
    orderType: (productType === "pack" || productType === "session"
      ? "SESSION"
      : productType.toUpperCase()) as "SESSION" | "EVENT" | "PRODUCT" | "COURSE",
    metadata: {
      ...(driveDelivery ? { deliveryProvider: "GOOGLE_DRIVE" } : {}),
      ...(installmentPlan ? { installmentPlan } : {}),
      productType,
      scheduledAt,
      seats,
      scheduleAfterPayment: productType === "session" && !scheduledAt,
      ...(productType === "course"
        ? { courseIds: [doc._id], items: [{ id: doc._id, name: doc.title, price: amount }] }
        : {}),
    },
  };
}
