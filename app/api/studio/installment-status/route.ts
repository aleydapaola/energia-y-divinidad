import { createClient } from "@sanity/client";
import { NextRequest, NextResponse } from "next/server";

import { INSTALLMENT_ITEM_TYPES, type InstallmentItemType } from "@/lib/checkout/installments";
import { applyRateLimit } from "@/lib/rate-limit";
import { getInstallmentOfferConfig } from "@/lib/services/installment-config";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function isAllowedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    // Same-origin GET requests from browsers may omit Origin; check Sec-Fetch-Site when present.
    const fetchSite = request.headers.get("sec-fetch-site");
    return !fetchSite || fetchSite === "same-origin";
  }
  try {
    const parsed = new URL(origin);
    if (parsed.origin === request.nextUrl.origin) {
      return true;
    }
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (appUrl && parsed.origin === new URL(appUrl).origin) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const limited = applyRateLimit(request, { maxRequests: 120, windowMs: 60_000 });
  if (limited) {
    return limited;
  }

  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Origen no autorizado." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const authorization = request.headers.get("authorization") || "";
  if (!authorization.startsWith("Bearer ")) {
    return NextResponse.json(
      { error: "Sesión de Studio requerida." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const itemType = request.nextUrl.searchParams.get("itemType") || "";
  const rawItemKey = request.nextUrl.searchParams.get("itemKey") || "";
  if (
    !INSTALLMENT_ITEM_TYPES.includes(itemType as InstallmentItemType) ||
    !rawItemKey ||
    rawItemKey.length > 160
  ) {
    return NextResponse.json(
      { error: "Parámetros inválidos." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const itemKey = rawItemKey.replace(/^drafts\./, "");
  const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID || "";
  const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET || "production";

  try {
    const token = authorization.slice(7);
    const sanity = createClient({
      projectId,
      dataset,
      apiVersion: "2024-01-01",
      useCdn: false,
      token,
      perspective: "raw",
    });

    // Verify caller holds a valid Sanity token for this project/dataset.
    if (itemType !== "pack" && itemType !== "session") {
      const [draft, published] = await Promise.all([
        sanity.getDocument<{ _id: string }>(`drafts.${itemKey}`),
        sanity.getDocument<{ _id: string }>(itemKey),
      ]);
      if (!draft && !published) {
        return NextResponse.json(
          { error: "Documento no encontrado." },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }
    } else {
      await sanity.fetch(`count(*[_type == "sessionConfig"])`);
    }

    const config = await getInstallmentOfferConfig(itemType as InstallmentItemType, itemKey);
    return NextResponse.json(
      {
        configured: Boolean(config),
        config: config ?? {
          enabled: false,
          intervalDays: 30,
          graceDays: 5,
          options: [],
        },
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: "No se pudo consultar el estado de cuotas." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }
}
