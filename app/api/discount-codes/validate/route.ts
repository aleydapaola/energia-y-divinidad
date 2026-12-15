import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { validateDiscountCode, formatDiscount } from "@/lib/discount-codes";
import { applyRateLimit } from "@/lib/rate-limit";

const input = z.object({
  code: z.string().trim().min(1).max(100),
  productType: z.enum(["session", "pack", "course", "product"]),
  currency: z.enum(["COP","USD"]),
  amount: z.number().finite().positive(),
  courseIds: z.array(z.string().min(1)).optional(),
  coursePrices: z.array(z.object({id: z.string().min(1), price: z.number().finite().nonnegative()})).optional(),
});

export async function POST(request: NextRequest) {
  const limited = applyRateLimit(request, { maxRequests: 30, windowMs: 60000 });
  if (limited) {return limited;}
  try {
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ valid: false, error: "Revisa el código y los datos de la compra." }, { status: 400 });
    }
    const session = await auth();
    // Display estimate only. Checkout revalidates the code against the catalog.
    const result = await validateDiscountCode({ ...parsed.data, userId: session?.user?.id || "anonymous" });

    if (!result.valid) {
      return NextResponse.json({
        valid: false,
        error: result.error,
      });
    }

    return NextResponse.json({
      valid: true,
      discountCode: result.discountCode!.code,
      discountCodeId: result.discountCode!._id,
      discountType: result.discountCode!.discountType,
      discountValue: result.discountCode!.discountValue,
      discountAmount: result.discountAmount,
      finalAmount: result.finalAmount,
      formattedDiscount: formatDiscount(result.discountCode!),
    });
  } catch (error) {
    console.error("Error validating discount code:", error);
    return NextResponse.json(
      { valid: false, error: "Error al validar el código" },
      { status: 500 }
    );
  }
}
