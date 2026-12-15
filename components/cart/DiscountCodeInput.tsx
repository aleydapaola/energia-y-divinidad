"use client";

import { CheckoutDiscountField } from "@/components/checkout/CheckoutDiscountField";
import { useCartStore, useCartSummary } from "@/lib/stores/cart-store";

export function DiscountCodeInput({ onPendingChange, disabled }: {
  onPendingChange: (pending: boolean) => void;
  disabled?: boolean;
}) {
  const items = useCartStore((state) => state.items);
  const applyDiscount = useCartStore((state) => state.applyDiscount);
  const removeDiscount = useCartStore((state) => state.removeDiscount);
  const { discount, subtotal, currency } = useCartSummary();
  const prices = items.map((item) => ({
    id: item.id,
    price: currency === "COP" ? item.price : item.priceUSD,
  }));
  return (
    <CheckoutDiscountField
      key={currency + JSON.stringify(prices)}
      productType="course"
      amount={subtotal}
      coursePrices={prices}
      currency={currency}
      discount={discount}
      onChange={(next) => next ? applyDiscount(next) : removeDiscount()}
      onPendingChange={onPendingChange}
      disabled={disabled}
    />
  );
}
