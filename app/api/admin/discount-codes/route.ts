import { NextResponse } from "next/server";
import { createClient } from "next-sanity";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { assertIsolatedSanityWrites } from "@/lib/preview-safety";
import { prisma } from "@/lib/prisma";

function getWriteClient() {
  assertIsolatedSanityWrites();
  return createClient({
    projectId: process.env.NEXT_PUBLIC_SANITY_PROJECT_ID!,
    dataset: process.env.NEXT_PUBLIC_SANITY_DATASET!,
    apiVersion: process.env.NEXT_PUBLIC_SANITY_API_VERSION || "2024-01-01",
    useCdn: false,
    token: process.env.SANITY_API_TOKEN,
  });
}

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.id) {
    return null;
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, deletedAt: true },
  });
  return user?.role === "ADMIN" && !user.deletedAt ? session : null;
}

export async function GET() {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const writeClient = getWriteClient();
  const codes = await writeClient.fetch(
    `*[_type == "discountCode" && !(_id in path("drafts.**"))] | order(_createdAt desc) {
      _id,
      code,
      description,
      active,
      discountType,
      discountValue,
      currency,
      usageType,
      maxUses,
      validFrom,
      validUntil,
      minPurchaseAmount,
      minPurchaseAmountUSD,
      applicableCategories,
      "restrictedCourses": count(appliesToCourses) > 0,
      _createdAt
    }`
  );

  // Enrich with usage counts from Prisma
  const enriched = await Promise.all(
    codes.map(async (code: { _id: string; [key: string]: unknown }) => {
      const usageCount = await prisma.discountUsage.count({
        where: { discountCodeId: code._id },
      });
      return { ...code, usageCount };
    })
  );

  return NextResponse.json({ codes: enriched });
}

const newCode = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/),
  description: z.string().max(1000).optional(),
  discountType: z.enum(["percentage", "fixed_amount"]),
  discountValue: z.number().positive().finite().max(99999999.99),
  currency: z.enum(["COP", "USD"]).optional(),
  applicableCategories: z.array(z.enum(["session","product","course"])).min(1).max(3).optional(),
  usageType: z.enum(["single_use", "multi_use"]),
  maxUses: z.number().int().positive().optional(),
  validFrom: z.string().datetime().optional(),
  validUntil: z.string().datetime().optional(),
  minPurchaseAmount: z.number().int().nonnegative().optional(),
  minPurchaseAmountUSD: z.number().nonnegative().finite().optional(),
}).refine(value => value.discountType === "percentage"
    ? value.discountValue <= 100
    : !!value.currency && (value.currency === "COP" ? Number.isInteger(value.discountValue)
      : Number(value.discountValue.toFixed(2)) === value.discountValue),
    "Revisa el importe, la moneda o el porcentaje del descuento."
).refine(value => !value.validUntil || !value.validFrom || Date.parse(value.validUntil) > Date.parse(value.validFrom),
    "La fecha de fin debe ser posterior al inicio.");

export async function POST(request: Request) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const parsed = newCode.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({error: issue.code === "custom" ? issue.message :
      "Revisa los datos. El código debe tener entre 3 y 30 letras, números, guiones o guiones bajos."}, {status: 400});
  }
  const {code: upperCode, discountType, currency, maxUses, usageType, ...values} = parsed.data;

  const writeClient = getWriteClient();

  // Check for duplicate
  const existing = await writeClient.fetch(`*[_type == "discountCode" && upper(code) == $code][0]._id`, {
    code: upperCode,
  });
  if (existing) {
    return NextResponse.json({ error: "Ya existe un código con ese nombre" }, { status: 409 });
  }

  const doc = {
    _type: "discountCode",
    code: upperCode,
    active: true,
    discountType,
    usageType,
    ...values,
    ...(discountType === "fixed_amount" ? {currency} : {}),
    ...(usageType === "multi_use" && maxUses ? {maxUses} : {}),
  };

  const created = await writeClient.create(doc);
  return NextResponse.json({ code: created }, { status: 201 });
}

export async function DELETE(request: Request) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "ID requerido" }, { status: 400 });
  }

  const writeClient = getWriteClient();
  if (!(await writeClient.fetch(`*[_type == "discountCode" && _id == $id][0]._id`, { id }))) {
    return NextResponse.json({error: "Código no encontrado"}, {status: 404});
  }
  await writeClient.delete(id);
  return NextResponse.json({ success: true });
}
