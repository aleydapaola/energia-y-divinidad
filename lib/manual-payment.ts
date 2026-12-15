/** Use the verified method only after the purchase has been accepted. */
export function otherPaymentLabel(order: {
  paymentMethod: string;
  paymentStatus: string;
  metadata: unknown;
}) {
  if (order.paymentMethod !== "OTHER_MANUAL") {
    return null;
  }
  const name = (order.metadata as { paymentMethodName?: unknown } | null)?.paymentMethodName;
  return order.paymentStatus === "COMPLETED" && typeof name === "string" && name.trim()
    ? `Otro medio · ${name}`
    : "Otro medio de pago";
}
