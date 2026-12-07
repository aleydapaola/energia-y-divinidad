import { NextRequest, NextResponse } from "next/server";

import {
  getTestimonialsByOfferType,
  getTestimonialsForOffer,
} from "@/lib/sanity/queries/testimonials";
import { loadTestimonialsSafely } from "@/lib/testimonials";

const OFFER_ID_PATTERN = /^[a-zA-Z0-9._-]{1,128}$/;

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const offerType = searchParams.get("offerType");
  const offerId = searchParams.get("offerId");

  if (offerType === "membershipTier" || offerType === "sessionConfig") {
    const result = await loadTestimonialsSafely(() => getTestimonialsByOfferType(offerType), {
      surface: "offer_detail",
    });
    return NextResponse.json({ testimonials: result.items });
  }

  if (offerId && OFFER_ID_PATTERN.test(offerId)) {
    const result = await loadTestimonialsSafely(() => getTestimonialsForOffer(offerId), {
      surface: "offer_detail",
    });
    return NextResponse.json({ testimonials: result.items });
  }

  return NextResponse.json({ testimonials: [] });
}
