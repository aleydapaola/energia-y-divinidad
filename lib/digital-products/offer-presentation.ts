export type ProductOfferModality =
  | "annual_accompaniment"
  | "session_package"
  | "custom_audio"
  | "downloadable_files"
  | "online_resource";

export type ProductDeliveryKind = "service" | "drive" | "account_files" | "free_online";

export interface ProductOfferDetails {
  deliverySummary?: string | null;
  startInstructions?: string | null;
  accountPurpose?: string | null;
  includesDriveAccess?: boolean | null;
}

export interface ProductPresentationInput {
  productType?: string | null;
  offerModality?: ProductOfferModality | string | null;
  offerDetails?: ProductOfferDetails | null;
  digitalDeliveryVersion?: number | null;
  hasPrivateFiles?: boolean | null;
  fileContentTypes?: string[] | null;
  isFree?: boolean | null;
}

export interface ProductPresentation {
  modality: ProductOfferModality | null;
  badge: string | null;
  deliveryKind: ProductDeliveryKind;
  deliveryLabel: string | null;
  firstStep: string | null;
  accountNote: string | null;
  checkoutInstruction: string;
}

const SERVICE_MODALITIES = new Set<ProductOfferModality>([
  "annual_accompaniment",
  "session_package",
  "custom_audio",
]);

const KNOWN_MODALITIES = new Set<ProductOfferModality>([
  "annual_accompaniment",
  "session_package",
  "custom_audio",
  "downloadable_files",
  "online_resource",
]);

function cleanText(value?: string | null): string | null {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeOfferModality(
  value?: ProductOfferModality | string | null
): ProductOfferModality | null {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim() as ProductOfferModality;
  return KNOWN_MODALITIES.has(normalized) ? normalized : null;
}

export function isServiceProductWithoutDrive(product: {
  offerModality?: ProductOfferModality | string | null;
  offerDetails?: ProductOfferDetails | null;
}): boolean {
  const modality = normalizeOfferModality(product.offerModality);
  if (!modality || !SERVICE_MODALITIES.has(modality)) {
    return false;
  }
  return product.offerDetails?.includesDriveAccess !== true;
}

export function productUsesDriveDelivery(product: {
  isFree?: boolean | null;
  digitalDeliveryVersion?: number | null;
  offerModality?: ProductOfferModality | string | null;
  offerDetails?: ProductOfferDetails | null;
}): boolean {
  if (product.isFree) {
    return false;
  }
  if (isServiceProductWithoutDrive(product)) {
    return false;
  }
  return product.digitalDeliveryVersion === 2;
}

export function resolvePureFileFormat(product: {
  productType?: string | null;
  offerModality?: ProductOfferModality | string | null;
  fileContentTypes?: string[] | null;
}): string | null {
  const modality = normalizeOfferModality(product.offerModality);
  const allowImageLabel = modality === "downloadable_files";
  const formats = (product.fileContentTypes || [])
    .filter((type): type is string => typeof type === "string")
    .map((type) => {
      if (type === "application/pdf") {
        return "PDF";
      }
      if (type.startsWith("audio/")) {
        return "Audio";
      }
      if (type.startsWith("video/")) {
        return "Vídeo";
      }
      if (type.startsWith("image/")) {
        return allowImageLabel ? "Imagen" : null;
      }
      if (["application/zip", "application/x-zip-compressed"].includes(type)) {
        return "ZIP";
      }
      if (type === "application/epub+zip") {
        return "eBook";
      }
      return null;
    })
    .filter((label): label is Exclude<typeof label, null> => label !== null);

  if (formats.length > 0) {
    return [...new Set(formats)].join(" + ");
  }

  const fallbackByType: Record<string, string> = {
    ebook: "Guía o eBook",
    audio: "Audio",
    course: "Curso",
  };

  if (product.productType && fallbackByType[product.productType]) {
    return fallbackByType[product.productType];
  }

  if (modality === "downloadable_files") {
    return "Archivo descargable";
  }

  if (modality === "online_resource") {
    return "Recurso en línea";
  }

  return null;
}

export function resolveProductPresentation(product: ProductPresentationInput): ProductPresentation {
  const modality = normalizeOfferModality(product.offerModality);
  const customDelivery = cleanText(product.offerDetails?.deliverySummary);
  const customStart = cleanText(product.offerDetails?.startInstructions);
  const customAccount = cleanText(product.offerDetails?.accountPurpose);

  if (product.isFree) {
    return {
      modality,
      badge: resolvePureFileFormat(product) || "Recurso gratuito en línea",
      deliveryKind: "free_online",
      deliveryLabel: customDelivery || "Consulta gratuita en línea, sin descarga.",
      firstStep:
        customStart || "Accede directamente desde esta ficha para consultar el contenido en línea.",
      accountNote: customAccount,
      checkoutInstruction:
        customStart || "Consulta gratuita en línea desde la ficha del producto, sin descarga.",
    };
  }

  if (modality === "annual_accompaniment" && !productUsesDriveDelivery(product)) {
    return {
      modality,
      badge: "Programa anual de acompañamiento",
      deliveryKind: "service",
      deliveryLabel:
        customDelivery ||
        "Programa de acompañamiento con consultas individuales. No incluye acceso a Google Drive ni archivos descargables.",
      firstStep:
        customStart ||
        "El acompañamiento comienza al confirmarse el pago único o la primera cuota. Recibirás un correo de bienvenida para coordinar tu primer encuentro.",
      accountNote:
        customAccount ||
        "Tu cuenta en la web te permite realizar la compra y consultar el registro de tu pedido en Mis compras.",
      checkoutInstruction:
        customStart ||
        "Servicio de acompañamiento: al confirmarse el pago recibirás un correo de bienvenida para coordinar tu primer encuentro (sin acceso a Google Drive).",
    };
  }

  if (modality === "session_package" && !productUsesDriveDelivery(product)) {
    return {
      modality,
      badge: "Paquete de consultas individuales",
      deliveryKind: "service",
      deliveryLabel:
        customDelivery ||
        "Paquete de consultas individuales virtuales. No incluye formación académica ni acceso a Google Drive.",
      firstStep:
        customStart ||
        "Al confirmarse el pago único o la primera cuota, recibirás un correo de bienvenida con las indicaciones para coordinar tu primera consulta.",
      accountNote:
        customAccount ||
        "Necesitas una cuenta en la web para adquirir el paquete y consultar la información de tu compra.",
      checkoutInstruction:
        customStart ||
        "Paquete de consultas: al confirmarse el pago recibirás un correo de bienvenida para agendar tu primera sesión (sin acceso a Google Drive).",
    };
  }

  if (modality === "custom_audio" && !productUsesDriveDelivery(product)) {
    return {
      modality,
      badge: "Audio personalizado",
      deliveryKind: "service",
      deliveryLabel:
        customDelivery ||
        "Audio personalizado enviado por correo electrónico y WhatsApp en máximo 24 horas tras recibir tus preguntas. Descargable para uso personal.",
      firstStep:
        customStart ||
        "Tras realizar la compra, escribe al WhatsApp oficial de Energía y Divinidad para verificar tu pedido y enviar hasta dos preguntas.",
      accountNote:
        customAccount ||
        "La cuenta en la web te permite realizar la compra, consultar el registro del servicio adquirido y ver los detalles de tu pedido.",
      checkoutInstruction:
        customStart ||
        "Audio personalizado: tras la compra, escribe al WhatsApp oficial para enviar hasta dos preguntas; recibirás tu audio por correo y WhatsApp en máximo 24 horas.",
    };
  }

  if (productUsesDriveDelivery(product)) {
    const fileBadge = resolvePureFileFormat(product);
    return {
      modality,
      badge: fileBadge,
      deliveryKind: "drive",
      deliveryLabel:
        customDelivery ||
        (product.hasPrivateFiles
          ? "Archivos descargables desde Mis compras tras confirmar el pago."
          : null),
      firstStep:
        customStart ||
        "Inicia sesión con un correo verificado; al confirmarse el pago, habilitaremos el acceso lector en Google Drive desde Mis compras.",
      accountNote:
        customAccount ||
        "El acceso a Google Drive se concede exclusivamente al correo verificado de tu cuenta.",
      checkoutInstruction:
        "Acceso por Google Drive: al verificar el pago se concede permiso de lector al correo verificado de tu cuenta y podrás abrir la carpeta desde Mis compras (con reintento sin volver a pagar si falla).",
    };
  }

  return {
    modality,
    badge: resolvePureFileFormat(product),
    deliveryKind: "account_files",
    deliveryLabel: customDelivery,
    firstStep:
      customStart ||
      "Tras verificar el pago, encontrarás los archivos e instrucciones en Mis compras.",
    accountNote: customAccount,
    checkoutInstruction:
      customStart ||
      "Acceso en Mis compras: después de verificar el pago encontrarás los archivos y las instrucciones en tu cuenta.",
  };
}
