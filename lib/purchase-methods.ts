import type { PaymentMethodType as GatewayMethod } from "@/lib/membership-access";

export type PaymentMethodType = GatewayMethod | "other_manual";

export function purchaseMethods(
  region: string
): { method: PaymentMethodType; label: string; description: string }[] {
  return [
    {
      method: "paypal_direct",
      label: "PayPal",
      description: "Pago en USD · confirmación automática tras verificar el pago",
    },
    ...(region === "colombia"
      ? [
          {
            method: "breb_manual" as PaymentMethodType,
            label: "Bre-B · Global66",
            description: "Pago en COP con llave o QR disponible · verificación del ingreso",
          },
        ]
      : []),
    {
      method: "other_manual",
      label: "Otro medio de pago",
      description: `Solicita el pago en ${region === "colombia" ? "COP" : "USD"} y acuerda el medio con Aleyda por WhatsApp o correo. La compra se activa cuando verifique el ingreso.`,
    },
  ];
}

export function purchaseCurrency(method: string | null, region: string | null): "COP" | "USD" {
  return method === "breb_manual" || (method === "other_manual" && region === "colombia")
    ? "COP"
    : "USD";
}

export function checkoutEndpoint(method: string) {
  switch (method) {
    case "other_manual":
      return "/api/checkout/other";
    case "breb_manual":
      return "/api/checkout/breb";
    case "paypal_direct":
    case "paypal_card":
      return "/api/checkout/paypal";
    default:
      throw new Error("Selecciona un medio de pago.");
  }
}
