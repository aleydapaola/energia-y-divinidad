export const checkoutMethods = {
  breb: { paymentMethod: "BREB_MANUAL", prefix: "BREB", currency: "COP" },
  paypal: { paymentMethod: "PAYPAL_DIRECT", prefix: "PP", currency: "USD" },
  other: { paymentMethod: "OTHER_MANUAL", prefix: "OTRO", currency: null },
} as const;

export type CheckoutMethod = keyof typeof checkoutMethods;

export function manualCheckoutResult(method: "breb" | "other", reference: string) {
  const page = method === "other" ? "otro-medio" : "breb-pending";
  return { reference, redirectUrl: `/pago/${page}?ref=${encodeURIComponent(reference)}` };
}
