import { oneTimeCheckout } from "@/lib/checkout/one-time-checkout";

import type { NextRequest } from "next/server";

export function POST(request: NextRequest) {
  return oneTimeCheckout(request, "other");
}
