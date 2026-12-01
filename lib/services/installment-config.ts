import { revalidatePath } from "next/cache";

import {
  computeInstallmentPriceWarning,
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  normalizeGraceDays,
  normalizeIntervalDays,
  validateInstallmentConfigInput,
  type InstallmentItemType,
  type NormalizedInstallmentOptionInput,
  type SanityInstallmentOption,
  type SanityInstallmentsConfig,
} from "@/lib/checkout/installments";
import { prisma } from "@/lib/prisma";
import { client as sanityClient } from "@/sanity/lib/client";

import type { Prisma } from "@prisma/client";

const SESSION_PACK_PRICES = { COP: 1850000, USD: 450 } as const;

export interface ConfigurableCatalogItem {
  itemType: InstallmentItemType;
  itemKey: string;
  title: string;
  subtitle: string | null;
  slug: string | null;
  visibility?: "public" | "private";
  priceCOP: number;
  priceUSD: number;
  config: {
    enabled: boolean;
    intervalDays: number;
    graceDays: number;
    options: NormalizedInstallmentOptionInput[];
  };
  priceWarning: string | null;
  updatedAt: string | null;
}

function parseStoredAmounts(raw: unknown, count: number): number[] | undefined {
  if (!Array.isArray(raw) || raw.length !== count) {
    return undefined;
  }
  const parsed = raw.map((entry) => (typeof entry === "number" ? entry : Number(entry)));
  if (parsed.some((value) => !Number.isFinite(value) || value <= 0)) {
    return undefined;
  }
  return parsed;
}

function parseOptionsJson(raw: unknown): NormalizedInstallmentOptionInput[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const result: NormalizedInstallmentOptionInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const count = typeof rec.count === "number" ? rec.count : Number(rec.count);
    const amountCOP =
      typeof rec.amountCOP === "number" ? rec.amountCOP : Number(rec.amountCOP ?? 0);
    const amountUSD =
      typeof rec.amountUSD === "number" ? rec.amountUSD : Number(rec.amountUSD ?? 0);
    const surchargePercent = rec.surchargePercent;
    const label = typeof rec.label === "string" && rec.label.trim() ? rec.label.trim() : undefined;
    if (!Number.isInteger(count) || count < MIN_INSTALLMENTS || count > MAX_INSTALLMENTS) {
      continue;
    }
    const amountsCOP = parseStoredAmounts(rec.amountsCOP, count);
    const amountsUSD = parseStoredAmounts(rec.amountsUSD, count);
    const fallbackCOP = Number.isFinite(amountCOP) && amountCOP > 0 ? amountCOP : 0;
    const fallbackUSD = Number.isFinite(amountUSD) && amountUSD > 0 ? amountUSD : 0;
    result.push({
      count,
      amountCOP: amountsCOP ? amountsCOP[0] : fallbackCOP,
      amountUSD: amountsUSD ? amountsUSD[0] : fallbackUSD,
      ...(amountsCOP ? { amountsCOP } : {}),
      ...(amountsUSD ? { amountsUSD } : {}),
      ...(typeof surchargePercent === "number" &&
      Number.isFinite(surchargePercent) &&
      surchargePercent >= 0
        ? { surchargePercent }
        : {}),
      ...(label ? { label } : {}),
    });
  }
  return result.sort((a, b) => a.count - b.count);
}

export function rowToInstallmentsConfig(row: {
  enabled: boolean;
  intervalDays: number;
  graceDays: number;
  optionsJson: unknown;
}): SanityInstallmentsConfig {
  const options: SanityInstallmentOption[] = parseOptionsJson(row.optionsJson).map((opt) => ({
    count: opt.count,
    amountCOP: opt.amountCOP > 0 ? opt.amountCOP : null,
    amountUSD: opt.amountUSD > 0 ? opt.amountUSD : null,
    ...(opt.amountsCOP ? { amountsCOP: opt.amountsCOP } : {}),
    ...(opt.amountsUSD ? { amountsUSD: opt.amountsUSD } : {}),
    label: opt.label ?? null,
  }));

  return {
    enabled: row.enabled,
    intervalDays: normalizeIntervalDays(row.intervalDays),
    graceDays: normalizeGraceDays(row.graceDays),
    options,
  };
}

export async function getInstallmentOfferConfig(
  itemType: InstallmentItemType,
  itemKey: string
): Promise<SanityInstallmentsConfig | null> {
  const row = await prisma.installmentOfferConfig.findUnique({
    where: {
      itemType_itemKey: {
        itemType,
        itemKey,
      },
    },
  });

  if (!row) {
    return null;
  }

  return rowToInstallmentsConfig(row);
}

export async function getInstallmentOfferConfigsByType(
  itemType: InstallmentItemType
): Promise<Record<string, SanityInstallmentsConfig>> {
  const rows = await prisma.installmentOfferConfig.findMany({
    where: { itemType },
  });

  const map: Record<string, SanityInstallmentsConfig> = {};
  for (const row of rows) {
    map[row.itemKey] = rowToInstallmentsConfig(row);
  }
  return map;
}

/**
 * Public-safe installment configs for Academy checkout RSC.
 * Filters strictly to active public courses so private course IDs (academy.<UUID>)
 * or pricing can never leak into unauthenticated payloads.
 */
export async function getPublicCourseInstallmentOfferConfigs(): Promise<
  Record<string, SanityInstallmentsConfig>
> {
  const liveSanity = sanityClient.withConfig({ useCdn: false });
  const [publicCourses, allCourseConfigs] = await Promise.all([
    liveSanity.fetch<Array<{ _id: string }>>(
      `*[_type == "course" && published == true && coalesce(status, "active") == "active" && coalesce(visibility, "public") != "private" && !(_id in path("drafts.**"))]{ _id }`
    ),
    getInstallmentOfferConfigsByType("course"),
  ]);

  const publicIds = new Set((publicCourses || []).map((course) => course._id));
  const filtered: Record<string, SanityInstallmentsConfig> = {};
  for (const [key, config] of Object.entries(allCourseConfigs)) {
    if (publicIds.has(key)) {
      filtered[key] = config;
    }
  }
  return filtered;
}

export async function listConfigurableCatalogItems(options?: {
  includePrivateCourses?: boolean;
}): Promise<ConfigurableCatalogItem[]> {
  const includePrivateCourses = Boolean(options?.includePrivateCourses);
  const liveSanity = sanityClient.withConfig({ useCdn: false });
  const courseVisibilityFilter = includePrivateCourses
    ? ""
    : ' && coalesce(visibility, "public") != "private"';

  const [sessionDoc, courses, events, products, dbConfigs] = await Promise.all([
    liveSanity.fetch<{
      _id: string;
      title?: string;
      price?: number;
      priceUSD?: number;
    } | null>(
      `*[_type == "sessionConfig" && published == true && !(_id in path("drafts.**"))][0]{
        _id,
        title,
        price,
        priceUSD
      }`
    ),
    liveSanity.fetch<
      Array<{
        _id: string;
        title: string;
        slug?: string;
        visibility?: string;
        price?: number;
        priceUSD?: number;
        isFree?: boolean;
      }>
    >(
      `*[_type == "course" && published == true && coalesce(status, "active") == "active"${courseVisibilityFilter} && !(_id in path("drafts.**"))] | order(title asc) {
        _id,
        title,
        "slug": slug.current,
        "visibility": coalesce(visibility, "public"),
        "price": coalesce(pricing.price, price, 0),
        "priceUSD": coalesce(pricing.priceUSD, priceUSD, 0),
        "isFree": coalesce(pricing.isFree, isFree, false)
      }`
    ),
    liveSanity.fetch<
      Array<{
        _id: string;
        title: string;
        slug?: string;
        eventDate?: string;
        price?: number;
        priceUSD?: number;
        isFree?: boolean;
      }>
    >(
      `*[_type == "event" && published == true && coalesce(pricing.isFree, isFree, false) != true && !(status in ["cancelled", "completed"]) && !(_id in path("drafts.**"))] | order(eventDate desc) {
        _id,
        title,
        "slug": slug.current,
        eventDate,
        "price": coalesce(pricing.price, price, 0),
        "priceUSD": coalesce(pricing.priceUSD, priceUSD, 0),
        "isFree": coalesce(pricing.isFree, isFree, false)
      }`
    ),
    liveSanity.fetch<
      Array<{
        _id: string;
        title: string;
        slug?: string;
        productType?: string;
        price?: number;
        priceUSD?: number;
        isFree?: boolean;
      }>
    >(
      `*[_type == "product" && published == true && status == "active" && coalesce(pricing.isFree, isFree, false) != true && productType in ["digital","ebook","audio","course"] && !(_id in path("drafts.**"))] | order(title asc) {
        _id,
        title,
        "slug": slug.current,
        productType,
        "price": coalesce(pricing.price, price, 0),
        "priceUSD": coalesce(pricing.priceUSD, priceUSD, 0),
        "isFree": coalesce(pricing.isFree, isFree, false)
      }`
    ),
    prisma.installmentOfferConfig.findMany(),
  ]);

  const configMap = new Map(dbConfigs.map((row) => [`${row.itemType}:${row.itemKey}`, row]));

  const buildItem = (params: {
    itemType: InstallmentItemType;
    itemKey: string;
    title: string;
    subtitle: string | null;
    slug: string | null;
    visibility?: "public" | "private";
    priceCOP: number;
    priceUSD: number;
  }): ConfigurableCatalogItem => {
    const row = configMap.get(`${params.itemType}:${params.itemKey}`);
    const parsedOptions = row ? parseOptionsJson(row.optionsJson) : [];
    const config = {
      enabled: row ? row.enabled : false,
      intervalDays: row ? normalizeIntervalDays(row.intervalDays) : 30,
      graceDays: row ? normalizeGraceDays(row.graceDays) : 5,
      options: parsedOptions,
    };

    const sanityShape: SanityInstallmentsConfig = {
      enabled: config.enabled,
      intervalDays: config.intervalDays,
      graceDays: config.graceDays,
      options: config.options,
    };

    return {
      ...params,
      config,
      priceWarning: computeInstallmentPriceWarning(sanityShape, params.priceCOP, params.priceUSD),
      updatedAt: row ? row.updatedAt.toISOString() : null,
    };
  };

  const items: ConfigurableCatalogItem[] = [];

  for (const course of courses || []) {
    const priceCOP = Number(course.price || 0);
    const priceUSD = Number(course.priceUSD || 0);
    const isPrivate = course.visibility === "private";
    if (!isPrivate && (course.isFree || (priceCOP <= 0 && priceUSD <= 0))) {
      continue;
    }
    if (isPrivate && !includePrivateCourses) {
      continue;
    }
    items.push(
      buildItem({
        itemType: "course",
        itemKey: course._id,
        title: course.title,
        subtitle: isPrivate ? "Formación privada" : "Curso / Formación",
        slug: course.slug ?? null,
        visibility: isPrivate ? "private" : "public",
        priceCOP,
        priceUSD,
      })
    );
  }

  if (sessionDoc) {
    items.push(
      buildItem({
        itemType: "session",
        itemKey: "single",
        title: sessionDoc.title || "Sesión Individual de Canalización",
        subtitle: "Sesión individual",
        slug: null,
        priceCOP: Number(sessionDoc.price || 0),
        priceUSD: Number(sessionDoc.priceUSD || 0),
      })
    );
    items.push(
      buildItem({
        itemType: "pack",
        itemKey: "pack",
        title: "Pack de 8 Sesiones",
        subtitle: "Paquete de sesiones",
        slug: null,
        priceCOP: SESSION_PACK_PRICES.COP,
        priceUSD: SESSION_PACK_PRICES.USD,
      })
    );
  }

  for (const event of events || []) {
    const priceCOP = Number(event.price || 0);
    const priceUSD = Number(event.priceUSD || 0);
    if (event.isFree || (priceCOP <= 0 && priceUSD <= 0)) {
      continue;
    }
    items.push(
      buildItem({
        itemType: "event",
        itemKey: event._id,
        title: event.title,
        subtitle: event.eventDate
          ? `Evento · ${new Date(event.eventDate).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" })}`
          : "Evento",
        slug: event.slug ?? null,
        priceCOP,
        priceUSD,
      })
    );
  }

  for (const product of products || []) {
    const priceCOP = Number(product.price || 0);
    const priceUSD = Number(product.priceUSD || 0);
    if (product.isFree || (priceCOP <= 0 && priceUSD <= 0)) {
      continue;
    }
    items.push(
      buildItem({
        itemType: "product",
        itemKey: product._id,
        title: product.title,
        subtitle: "Producto digital",
        slug: product.slug ?? null,
        priceCOP,
        priceUSD,
      })
    );
  }

  return items;
}

export function listCustomPlanCatalogItems(): Promise<ConfigurableCatalogItem[]> {
  return listConfigurableCatalogItems({ includePrivateCourses: true });
}

export async function resolveAuthoritativeCatalogItem(
  itemType: InstallmentItemType,
  itemKey: string
): Promise<{
  title: string;
  priceCOP: number;
  priceUSD: number;
  visibility?: "public" | "private";
} | null> {
  if (itemType === "pack") {
    return {
      title: "Pack de 8 Sesiones",
      priceCOP: SESSION_PACK_PRICES.COP,
      priceUSD: SESSION_PACK_PRICES.USD,
    };
  }

  const liveSanity = sanityClient.withConfig({ useCdn: false });

  if (itemType === "session") {
    const doc = await liveSanity.fetch<{
      title?: string;
      price?: number;
      priceUSD?: number;
    } | null>(
      `*[_type == "sessionConfig" && published == true && !(_id in path("drafts.**"))][0]{ title, price, priceUSD }`
    );
    return doc
      ? {
          title: doc.title || "Sesión Individual de Canalización",
          priceCOP: Number(doc.price || 0),
          priceUSD: Number(doc.priceUSD || 0),
        }
      : null;
  }

  const doc = await liveSanity.fetch<{
    title?: string;
    visibility?: string;
    price?: number;
    priceUSD?: number;
  } | null>(
    `*[_type == $type && _id == $id && !(_id in path("drafts.**"))][0]{
      title,
      "visibility": coalesce(visibility, "public"),
      "price": coalesce(pricing.price, price, 0),
      "priceUSD": coalesce(pricing.priceUSD, priceUSD, 0)
    }`,
    { type: itemType, id: itemKey }
  );
  return doc
    ? {
        title: doc.title || itemKey,
        priceCOP: Number(doc.price || 0),
        priceUSD: Number(doc.priceUSD || 0),
        ...(itemType === "course"
          ? { visibility: doc.visibility === "private" ? "private" : "public" }
          : {}),
      }
    : null;
}

async function resolveAuthoritativeBasePrices(
  itemType: InstallmentItemType,
  itemKey: string
): Promise<{ priceCOP: number; priceUSD: number; visibility?: "public" | "private" } | null> {
  const item = await resolveAuthoritativeCatalogItem(itemType, itemKey);
  return item
    ? {
        priceCOP: item.priceCOP,
        priceUSD: item.priceUSD,
        ...(item.visibility ? { visibility: item.visibility } : {}),
      }
    : null;
}

export async function saveInstallmentOfferConfig(params: {
  itemType: unknown;
  itemKey: unknown;
  enabled: unknown;
  intervalDays: unknown;
  graceDays: unknown;
  options: unknown;
  actorId: string;
  actorEmail: string;
  itemTitle?: string;
}) {
  const preValidated = validateInstallmentConfigInput(params);
  let basePriceCOP = 0;
  let basePriceUSD = 0;

  if (
    preValidated.itemType === "course" ||
    preValidated.enabled ||
    preValidated.options.some((option) => option.surchargePercent !== undefined)
  ) {
    const authoritativePrices = await resolveAuthoritativeBasePrices(
      preValidated.itemType,
      preValidated.itemKey
    );
    if (!authoritativePrices) {
      throw new Error("No se encontró el producto o servicio en el catálogo.");
    }
    if (preValidated.itemType === "course" && authoritativePrices.visibility === "private") {
      throw new Error(
        "Las formaciones privadas no usan cuotas generales de catálogo público. Crea un plan personalizado por alumno."
      );
    }
    basePriceCOP = authoritativePrices.priceCOP;
    basePriceUSD = authoritativePrices.priceUSD;
  }

  const validated = validateInstallmentConfigInput({
    ...params,
    basePriceCOP,
    basePriceUSD,
  });

  const existing = await prisma.installmentOfferConfig.findUnique({
    where: {
      itemType_itemKey: {
        itemType: validated.itemType,
        itemKey: validated.itemKey,
      },
    },
  });

  const saved = await prisma.installmentOfferConfig.upsert({
    where: {
      itemType_itemKey: {
        itemType: validated.itemType,
        itemKey: validated.itemKey,
      },
    },
    create: {
      itemType: validated.itemType,
      itemKey: validated.itemKey,
      enabled: validated.enabled,
      intervalDays: validated.intervalDays,
      graceDays: validated.graceDays,
      optionsJson: validated.options as unknown as Prisma.InputJsonValue,
      updatedBy: params.actorId,
    },
    update: {
      enabled: validated.enabled,
      intervalDays: validated.intervalDays,
      graceDays: validated.graceDays,
      optionsJson: validated.options as unknown as Prisma.InputJsonValue,
      updatedBy: params.actorId,
    },
  });

  await prisma.auditLog.create({
    data: {
      entityType: "installment_offer_config",
      entityId: `${validated.itemType}:${validated.itemKey}`,
      action: "installment_config_update",
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      before: existing
        ? ({
            enabled: existing.enabled,
            intervalDays: existing.intervalDays,
            graceDays: existing.graceDays,
            options: parseOptionsJson(existing.optionsJson),
          } as unknown as Prisma.InputJsonValue)
        : undefined,
      after: {
        enabled: saved.enabled,
        intervalDays: saved.intervalDays,
        graceDays: saved.graceDays,
        options: validated.options,
      } as unknown as Prisma.InputJsonValue,
      metadata: params.itemTitle ? { itemTitle: params.itemTitle } : undefined,
    },
  });

  try {
    revalidatePath("/academia");
    revalidatePath("/academia/checkout");
    revalidatePath("/productos");
    revalidatePath("/checkout/sesion");
    revalidatePath("/admin/installments");
  } catch {
    // Ignorar fuera del ciclo de request de Next.js (tests unitarios)
  }

  return {
    id: saved.id,
    itemType: validated.itemType,
    itemKey: validated.itemKey,
    config: {
      enabled: saved.enabled,
      intervalDays: saved.intervalDays,
      graceDays: saved.graceDays,
      options: validated.options,
    },
    updatedAt: saved.updatedAt.toISOString(),
  };
}
