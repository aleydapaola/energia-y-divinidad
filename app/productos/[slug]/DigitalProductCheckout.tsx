"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useRef, useState } from "react";

import { CheckoutDiscountField, type CheckoutDiscount } from "@/components/checkout/CheckoutDiscountField";
import { InstallmentSelector } from "@/components/checkout/InstallmentSelector";
import { PurchasePolicy } from "@/components/checkout/PurchasePolicy";
import {
  getAvailableInstallmentOptions,
  type SanityInstallmentsConfig,
} from "@/lib/checkout/installments";
import { digitalCartPaymentMethods, productPaymentMethods } from "@/lib/digital-products/prices";
import { checkoutEndpoint, purchaseMethods } from "@/lib/purchase-methods";
type Product = {
  id: string;
  title: string;
  price?: number;
  priceUSD?: number;
  installments?: SanityInstallmentsConfig | null;
  driveDelivery?: boolean;
  offerModality?: string | null;
  deliveryKind?: "service" | "drive" | "account_files" | "free_online";
  checkoutInstruction?: string;
};

function resolveItemDeliveryKind(
  product: Product,
  fallbackDriveDelivery: boolean
): "service" | "drive" | "account_files" | "free_online" {
  if (product.deliveryKind) {
    return product.deliveryKind;
  }
  if (typeof product.driveDelivery === "boolean") {
    return product.driveDelivery ? "drive" : "account_files";
  }
  return fallbackDriveDelivery ? "drive" : "account_files";
}

function resolveItemInstruction(product: Product, fallbackDriveDelivery: boolean): string {
  if (product.checkoutInstruction?.trim()) {
    return product.checkoutInstruction.trim();
  }
  const kind = resolveItemDeliveryKind(product, fallbackDriveDelivery);
  if (kind === "drive") {
    return "Después de verificar el pago, el servidor concede permiso de lector solo al correo verificado de tu cuenta. El nombre del producto en Mis compras abrirá la carpeta cuando Drive confirme el acceso. Si falla la entrega, puedes reintentarla sin volver a pagar.";
  }
  if (kind === "service") {
    return "Después de verificar el pago, tu compra quedará registrada en Mis compras y recibirás las indicaciones para iniciar tu acompañamiento o servicio.";
  }
  return "Después de verificar el pago encontrarás los archivos y las instrucciones en Mis compras.";
}

export function DigitalProductCheckout({
  products,
  removeItem,
  driveDelivery = false,
}: {
  products: Product[];
  removeItem?: (id: string) => void;
  driveDelivery?: boolean;
}) {
  const { data: session } = useSession();
  const cart = !!removeItem;
  const hasDriveDelivery = products.some(
    (product) => resolveItemDeliveryKind(product, driveDelivery) === "drive"
  );
  const needsSignIn = hasDriveDelivery && !session?.user?.id;
  const router = useRouter();
  const available = digitalCartPaymentMethods(products);
  const [selectedMethod, setMethod] = useState<string>(available[0] || "");
  const method =
    selectedMethod === "other_manual" && available.length
      ? "other_manual"
      : available.find((value) => value === selectedMethod) || available[0] || "";
  const [otherCurrency, setOtherCurrency] = useState<"COP" | "USD">("USD");
  const [installmentCount, setInstallmentCount] = useState(1);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [applied, setApplied] = useState<(CheckoutDiscount & {selection: string}) | null>(null);
  const [discountPending, setDiscountPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selectedCurrency = method === "breb_manual" ? "COP" : "USD";
  const requestCurrency = available.length === 1 && available[0] === "breb_manual" ? "COP" : "USD";
  const manualCurrency = available.length > 1 ? otherCurrency : requestCurrency;
  const currency = method === "other_manual" ? manualCurrency : selectedCurrency;
  const price = (product: Product) => (currency === "COP" ? product.price : product.priceUSD);
  const baseAmount =
    products.reduce((total, product) => total + Math.round((price(product) ?? 0) * 100), 0) / 100;
  const selection = JSON.stringify([currency, ...products.map((item) => [item.id, price(item)])]);
  const discount = applied?.selection === selection ? applied : null;
  const discountedBaseAmount = discount ? discount.finalAmount : baseAmount;
  const singleProductInstallments =
    !cart && products.length === 1 ? products[0].installments : null;
  const undiscountedInstallments = getAvailableInstallmentOptions(
    singleProductInstallments,
    currency,
    baseAmount
  );
  const availableInstallments = getAvailableInstallmentOptions(
    singleProductInstallments,
    currency,
    baseAmount,
    1,
    discount ? discountedBaseAmount : undefined
  );
  const activeInstallment =
    availableInstallments.find((opt) => opt.count === installmentCount) ?? null;
  const undiscountedActiveInstallment = activeInstallment
    ? (undiscountedInstallments.find((opt) => opt.count === activeInstallment.count) ?? null)
    : null;
  const effectiveInstallmentCount = activeInstallment ? activeInstallment.count : 1;
  const amount = activeInstallment?.installmentAmount ?? discountedBaseAmount;
  const free = !!discount && discountedBaseAmount === 0;
  const validPrice = !!method && baseAmount > 0;
  const submitting = useRef(false);
  const guestCheckoutKey = useRef("");
  const formatAmount = (value: number, code = currency) =>
    new Intl.NumberFormat("es-CO", {
      style: "currency",
      currency: code,
      currencyDisplay: "code",
      maximumFractionDigits: code === "COP" ? 0 : 2,
    }).format(value);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!validPrice || needsSignIn || discountPending || submitting.current) {
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const customerEmail = (session?.user?.email || email).trim().toLowerCase();
      const storageKey = `digital-checkout:${method}:${products
        .map(({ id }) => id)
        .sort()
        .join(",")}`;
      try {
        guestCheckoutKey.current = localStorage.getItem(storageKey) || crypto.randomUUID();
        localStorage.setItem(storageKey, guestCheckoutKey.current);
      } catch {
        guestCheckoutKey.current ||= crypto.randomUUID();
      }
      const response = await fetch(checkoutEndpoint(method), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productType: "product",
          ...(cart
            ? {
                products: products.map((product) => ({ id: product.id, amount: price(product) })),
              }
            : { productId: products[0].id }),
          ...(effectiveInstallmentCount > 1 ? { installmentCount: effectiveInstallmentCount } : {}),
          checkoutKey: guestCheckoutKey.current,
          currency,
          amount: undiscountedActiveInstallment?.installmentAmount ?? baseAmount,
          ...(discount ? { discountCode: discount.code, expectedFinalAmount: amount } : {}),
          guestEmail: customerEmail,
          guestName: session?.user?.name || name,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error);
      }
      if (data.approvalUrl) {
        window.location.assign(data.approvalUrl);
      } else {
        router.push(data.redirectUrl);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo iniciar el pago.");
      submitting.current = false;
      setBusy(false);
    }
  }
  const continueLabel = method === "breb_manual" ? "Continuar con Bre-B" : "Continuar con PayPal";
  const paymentLabel =
    free ? "Obtener gratis" : method === "other_manual" ? `Solicitar pago de ${formatAmount(amount)}` : continueLabel;
  return (
    <form onSubmit={submit} className="bg-white p-6 rounded-2xl space-y-5 min-w-0 break-words">
      <h2 className="text-2xl">{cart ? "Completar pedido" : `Comprar ${products[0].title}`}</h2>
      <fieldset disabled={busy} className="space-y-3 min-w-0">
        <legend className="mb-2">Método de pago</legend>
        {purchaseMethods("colombia")
          .filter((option) =>
            option.method === "other_manual"
              ? available.length > 0
              : available.some((method) => method === option.method)
          )
          .map((option) => (
            <label
              key={option.method}
              className="flex items-start gap-3 p-4 rounded-xl border min-w-0"
            >
              <input
                className="shrink-0 mt-1"
                type="radio"
                name="payment"
                value={option.method}
                checked={method === option.method}
                onChange={() => setMethod(option.method)}
              />
              <span className="min-w-0 break-words">
                <strong>{option.label}</strong>
                <span className="block text-sm">
                  {option.method === "other_manual"
                    ? "Acuerda el medio con Aleyda por WhatsApp o correo. La compra se activa cuando verifique el ingreso."
                    : option.description}
                </span>
              </span>
            </label>
          ))}
      </fieldset>
      {method === "other_manual" && available.length > 1 && (
        <label className="block">
          Moneda del pedido
          <select
            className="mt-1 block w-full min-h-11 rounded-lg border px-3"
            disabled={busy}
            value={currency}
            onChange={(event) => setOtherCurrency(event.target.value === "COP" ? "COP" : "USD")}
          >
            <option value="USD">Dólares (USD)</option>
            <option value="COP">Pesos colombianos (COP)</option>
          </select>
        </label>
      )}
      {method && baseAmount > 0 && !cart && (
        <InstallmentSelector
          config={singleProductInstallments}
          currency={currency}
          basePrice={baseAmount}
          discountedBasePrice={discount ? discountedBaseAmount : undefined}
          selectedCount={effectiveInstallmentCount}
          onSelect={(count) => setInstallmentCount(count)}
        />
      )}
      {removeItem && (
        <ul className="divide-y">
          {products.map((product) => (
            <li
              key={product.id}
              className="flex flex-wrap items-center justify-between gap-x-3 py-2"
            >
              <div className="min-w-0 break-words">
                <p>{product.title}</p>
                <p className="text-xs text-[#654177]">
                  {resolveItemInstruction(product, driveDelivery)}
                </p>
                {method ? (
                  <p>{formatAmount(price(product) ?? 0)}</p>
                ) : (
                  productPaymentMethods(product).map((option) => (
                    <p key={option}>
                      {option === "breb_manual"
                        ? formatAmount(product.price ?? 0, "COP")
                        : formatAmount(product.priceUSD ?? 0, "USD")}
                    </p>
                  ))
                )}
              </div>
              <button
                type="button"
                className="min-h-11 px-2 underline"
                disabled={busy}
                aria-label={`Quitar ${product.title}`}
                onClick={() => removeItem(product.id)}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      {validPrice && (
        <CheckoutDiscountField
          key={selection}
          productType="product"
          currency={currency}
          amount={baseAmount}
          discount={discount}
          onChange={(next) => {
            setApplied(next ? { ...next, selection } : null);
            setError("");
          }}
          onPendingChange={setDiscountPending}
          disabled={busy}
        />
      )}
      {applied && !discount && (
        <p role="status" className="text-sm text-[#654177]">
          El pedido cambió. Vuelve a aplicar el código para esta selección.
        </p>
      )}
      {discount && (
        <dl className="space-y-2 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Subtotal</dt>
            <dd>{formatAmount(baseAmount)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2 text-green-800">
            <dt>Descuento ({discount.code})</dt>
            <dd>−{formatAmount(discount.discountAmount)}</dd>
          </div>
          {activeInstallment && (
            <div className="flex flex-wrap justify-between gap-2 text-gray-700">
              <dt>Total en {activeInstallment.count} cuotas</dt>
              <dd>{formatAmount(activeInstallment.totalAmount)}</dd>
            </div>
          )}
        </dl>
      )}
      <p aria-live="polite" className="text-2xl font-semibold">
        {validPrice
          ? `${activeInstallment ? "1.ª cuota hoy: " : cart || discount ? "Total: " : ""}${formatAmount(amount)}`
          : cart
            ? "Los productos del carrito no comparten una moneda de pago."
            : "Este producto todavía no tiene un precio de venta configurado."}
      </p>
      {needsSignIn && (
        <div className="space-y-2">
          <p>
            El acceso a Drive es exclusivo del titular. Inicia sesión con un correo verificado y usa
            esa misma cuenta en Google Drive.
          </p>
          <Link
            className="inline-block min-h-11 py-3 underline"
            href={`/auth/signin?callbackUrl=${encodeURIComponent(cart ? "/productos/carrito" : `/productos/${products[0].id}`)}`}
          >
            Iniciar sesión para comprar
          </Link>
        </div>
      )}
      {!needsSignIn && !session?.user?.email && (
        <>
          <label className="block">
            Nombre
            <input
              required
              maxLength={120}
              className="block w-full border p-3 rounded-lg"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
            />
          </label>
          <label className="block">
            Correo para recibir tu compra
            <input
              required
              type="email"
              autoCapitalize="none"
              autoCorrect="off"
              onBlur={(event) => setEmail(event.target.value.trim().toLowerCase())}
              className="block w-full border p-3 rounded-lg"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </label>
        </>
      )}
      {cart ? (
        <div className="space-y-2 rounded-xl border border-[#8A4BAF]/15 bg-[#f8f0f5]/60 p-4 text-sm text-[#654177]">
          <p className="font-semibold">Cómo recibirás cada artículo</p>
          <ul className="list-disc space-y-1 pl-5">
            {products.map((product) => (
              <li key={`delivery-${product.id}`}>
                <strong>{product.title}:</strong> {resolveItemInstruction(product, driveDelivery)}
              </li>
            ))}
          </ul>
          <p>Recibirás un correo con el resumen y el acceso a tu cuenta.</p>
        </div>
      ) : (
        <p>
          {resolveItemInstruction(products[0], driveDelivery)} Recibirás un correo con el acceso a
          tu cuenta.
        </p>
      )}
      <PurchasePolicy
        kind="product"
        modalities={products.map((product) => product.offerModality)}
      />
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {!needsSignIn && (
        <button
          disabled={busy || discountPending || !validPrice}
          className="w-full py-3 rounded-xl bg-[#4944a4] text-white disabled:opacity-50"
        >
          {busy ? "Preparando pedido…" : paymentLabel}
        </button>
      )}
    </form>
  );
}
