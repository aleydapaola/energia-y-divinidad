"use client";

import {
  Clock,
  Video,
  Calendar,
  CreditCard,
  Globe,
  Loader2,
  ArrowLeft,
  Shield,
  Tag,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { useSearchParams, useRouter } from "next/navigation";
import { useState, useEffect, Suspense } from "react";

import { CheckoutHeader } from "@/components/checkout/CheckoutHeader";
import { InstallmentSelector } from "@/components/checkout/InstallmentSelector";
import { BOOKING_TIME_ZONE, colombiaBookingInstant } from "@/lib/booking-time";
import {
  getAvailableInstallmentOptions,
  type SanityInstallmentsConfig,
} from "@/lib/checkout/installments";
import { purchaseMethods } from "@/lib/purchase-methods";

import type { PaymentMethodType } from "@/lib/membership-access";

type PaymentRegion = "colombia" | "international";

interface PaymentOption {
  method: PaymentMethodType;
  label: string;
  description: string;
  icon: React.ReactNode;
}

function SessionCheckoutContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  // Get booking data from URL params
  const type = (searchParams?.get("type") as "single" | "pack") || "single";
  const dateParam = searchParams?.get("date") || "";
  const time = searchParams?.get("time") || "";
  // Parse date
  const selectedDate = colombiaBookingInstant(dateParam, time);

  // State
  const [selectedRegion, setSelectedRegion] = useState<PaymentRegion | null>(null);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodType | null>(null);
  const [installmentCount, setInstallmentCount] = useState(1);
  const [guestEmail, setGuestEmail] = useState("");
  const [guestName, setGuestName] = useState("");
  const [emailError, setEmailError] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Discount code state
  const [discountInput, setDiscountInput] = useState("");
  const [isValidatingDiscount, setIsValidatingDiscount] = useState(false);
  const [appliedDiscount, setAppliedDiscount] = useState<{
    code: string;
    codeId: string;
    discountAmount: number;
    finalAmount: number;
    formattedDiscount: string;
  } | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);

  // Prices
  const [priceStatus, setPriceStatus] = useState<"loading" | "ready" | "error">("loading");
  const [PRICES, setPrices] = useState<{
    single: { COP: number; USD: number };
    pack: { COP: number; USD: number };
    installments?: {
      single: SanityInstallmentsConfig | null;
      pack: SanityInstallmentsConfig | null;
    };
  }>({ single: { COP: 0, USD: 0 }, pack: { COP: 0, USD: 0 } });
  useEffect(() => {
    fetch("/api/checkout/session-prices")
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("No se pudieron consultar los precios.");
        }
        setPrices(await response.json());
        setPriceStatus("ready");
      })
      .catch(() => {
        setPriceStatus("error");
        setError("No se pudieron consultar los precios. Recarga la página.");
      });
  }, []);

  const activeCurrency: "COP" | "USD" = selectedMethod === "breb_manual" ? "COP" : "USD";
  const activeBasePrice = PRICES[type][activeCurrency];
  const activeInstallmentConfig = PRICES.installments?.[type] ?? null;
  const availableInstallments = getAvailableInstallmentOptions(
    activeInstallmentConfig,
    activeCurrency,
    activeBasePrice
  );
  const activeInstallment =
    availableInstallments.find((opt) => opt.count === installmentCount) ?? null;
  const effectiveInstallmentCount = activeInstallment ? activeInstallment.count : 1;

  // Auto-detect region based on timezone
  useEffect(() => {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz.includes("Bogota") || tz.includes("Colombia")) {
        setSelectedRegion("colombia");
        setSelectedMethod("paypal_direct");
      }
    } catch {
      // Fallback: don't auto-select
    }
  }, []);

  // Validate that we have required data for single session
  useEffect(() => {
    if (type === "single" && !!dateParam && !colombiaBookingInstant(dateParam, time)) {
      router.push("/sesiones");
    }
  }, [type, dateParam, time, router]);

  // Payment method options
  const colombiaOptions: PaymentOption[] = purchaseMethods("colombia").map((option) => ({
    ...option,
    icon: <CreditCard className="w-5 h-5" />,
  }));
  const internationalOptions: PaymentOption[] = purchaseMethods("international").map((option) => ({
    ...option,
    icon: <CreditCard className="w-5 h-5" />,
  }));

  const currentOptions = selectedRegion === "colombia" ? colombiaOptions : internationalOptions;

  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setEmailError("Ingresa un email válido");
      return false;
    }
    setEmailError("");
    return true;
  };

  const formatPrice = (amount: number, currency: "COP" | "USD") => {
    if (currency === "COP") {
      return new Intl.NumberFormat("es-CO", {
        style: "currency",
        currency: "COP",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(amount);
    }
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  const handleRegionSelect = (region: PaymentRegion) => {
    setSelectedRegion(region);
    // PayPal es el método inicial para ambas regiones
    setSelectedMethod("paypal_direct");
    setAppliedDiscount(null);
    setDiscountInput("");
    setDiscountError(null);
  };

  const handleMethodSelect = (method: PaymentMethodType) => {
    setSelectedMethod(method);
    setAppliedDiscount(null);
    setDiscountInput("");
    setDiscountError(null);
  };

  const handleSubmit = async () => {
    if (!selectedMethod || !selectedRegion) {
      return;
    }

    // Validate email
    if (!guestEmail.trim()) {
      setEmailError("El email es requerido");
      return;
    }
    if (!validateEmail(guestEmail)) {
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      if (type === "single" && !!dateParam && !selectedDate) {
        throw new Error("Selecciona de nuevo la fecha y hora de tu sesión.");
      }
      // The selected instant is already in Colombia time, independent of the browser.
      let scheduledAt: string | undefined;
      if (type === "single" && selectedDate && time) {
        scheduledAt = selectedDate.toISOString();
      }

      // Determine endpoint and body
      let endpoint: string;
      let body: Record<string, unknown>;

      if (selectedMethod === "breb_manual") {
        endpoint = "/api/checkout/breb";
        body = {
          productType: type === "pack" ? "pack" : "session",
          productId: "session-canalizacion",
          productName: type === "pack" ? "Pack de 8 Sesiones" : "Sesión de Canalización",
          amount: activeInstallment ? activeInstallment.installmentAmount : PRICES[type].COP,
          discountCode: effectiveInstallmentCount > 1 ? undefined : appliedDiscount?.code,
          ...(effectiveInstallmentCount > 1 ? { installmentCount: effectiveInstallmentCount } : {}),
          guestEmail,
          guestName: guestName || undefined,
          scheduledAt,
        };
      } else {
        // PayPal - always USD
        endpoint = "/api/checkout/paypal";
        body = {
          productType: type === "pack" ? "pack" : "session",
          productId: "session-canalizacion",
          productName: type === "pack" ? "Pack de 8 Sesiones" : "Sesión de Canalización",
          amount: activeInstallment ? activeInstallment.installmentAmount : PRICES[type].USD,
          currency: "USD",
          discountCode: effectiveInstallmentCount > 1 ? undefined : appliedDiscount?.code,
          ...(effectiveInstallmentCount > 1 ? { installmentCount: effectiveInstallmentCount } : {}),
          guestEmail,
          guestName: guestName || undefined,
          sessionSlug: type === "single" ? "sesion-canalizacion" : undefined,
          scheduledAt,
        };
      }

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Error al procesar el pago");
      }

      // Redirect based on response
      if (data.approvalUrl) {
        // PayPal approval URL
        window.location.href = data.approvalUrl;
      } else if (data.checkoutUrl) {
        // Provider checkout URL
        window.location.href = data.checkoutUrl;
      } else if (data.redirectUrl) {
        // Internal redirect (e.g., Bre-B pending page)
        router.push(data.redirectUrl);
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Error al procesar el pago";
      setError(errorMessage);
      setIsProcessing(false);
    }
  };

  const currentPrice = PRICES[type] || PRICES.single;
  const useUSD = selectedMethod === "paypal_direct";
  const basePrice = useUSD ? currentPrice.USD : currentPrice.COP;
  const displayCurrency: "COP" | "USD" = useUSD ? "USD" : "COP";
  const displayPrice = appliedDiscount ? appliedDiscount.finalAmount : basePrice;
  const amountDueNow = activeInstallment ? activeInstallment.installmentAmount : displayPrice;
  const hasPrice = priceStatus === "ready" && !!selectedMethod && basePrice > 0;
  const formattedAmountDue = `${formatPrice(amountDueNow, displayCurrency)} ${displayCurrency}`;
  const payLabel = activeInstallment
    ? `Pagar 1.ª cuota (${formattedAmountDue})`
    : `Pagar ${formattedAmountDue}`;
  const submitLabel = hasPrice ? payLabel : "Continuar al pago";

  const handleApplyDiscount = async () => {
    if (!discountInput.trim()) {
      return;
    }
    setIsValidatingDiscount(true);
    setDiscountError(null);
    setAppliedDiscount(null);

    try {
      const res = await fetch("/api/discount-codes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: discountInput.trim(),
          productType: type === "pack" ? "pack" : "session",
          amount: basePrice,
          currency: displayCurrency,
        }),
      });
      const data = await res.json();
      if (data.valid) {
        setAppliedDiscount({
          code: data.discountCode,
          codeId: data.discountCodeId,
          discountAmount: data.discountAmount,
          finalAmount: data.finalAmount,
          formattedDiscount: data.formattedDiscount,
        });
      } else {
        setDiscountError(data.error || "Código inválido");
      }
    } catch {
      setDiscountError("Error al validar el código");
    } finally {
      setIsValidatingDiscount(false);
    }
  };

  const handleRemoveDiscount = () => {
    setAppliedDiscount(null);
    setDiscountInput("");
    setDiscountError(null);
  };

  return (
    <div className="min-h-screen bg-[#f8f0f5]">
      <CheckoutHeader />

      <main className="py-8 px-4">
        <div className="max-w-5xl mx-auto">
          {/* Back link */}
          <button
            onClick={() => router.push("/sesiones")}
            className="inline-flex items-center gap-2 text-[#8A4BAF] hover:text-[#654177] font-dm-sans text-sm mb-6 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver a sesiones
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
            {/* Left Column - Session Summary */}
            <div className="lg:col-span-2">
              <div className="bg-white rounded-2xl shadow-lg p-6 lg:sticky lg:top-8">
                <h2 className="font-gazeta text-2xl text-[#8A4BAF] mb-6">Resumen de tu compra</h2>

                <div className="space-y-4">
                  {/* Product Name */}
                  <div className="pb-4 border-b border-gray-100">
                    <h3 className="font-gazeta text-xl text-[#654177]">
                      {type === "pack" ? "Pack de 8 Sesiones" : "Sesión Individual"}
                    </h3>
                    <p className="font-dm-sans text-sm text-gray-600 mt-1">
                      {type === "pack"
                        ? "Proceso de acompañamiento profundo (7+1 gratis)"
                        : "Sesión de Canalización y Sanación"}
                    </p>
                  </div>

                  {/* Session Details */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <Clock className="w-5 h-5 text-[#8A4BAF]" />
                      <span className="font-dm-sans text-gray-700">Duración: 90 minutos</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <Video className="w-5 h-5 text-[#8A4BAF]" />
                      <span className="font-dm-sans text-gray-700">Modalidad: Videollamada</span>
                    </div>

                    {type === "single" && selectedDate && time && (
                      <div className="flex items-center gap-3">
                        <Calendar className="w-5 h-5 text-[#8A4BAF]" />
                        <span className="font-dm-sans text-gray-700">
                          {selectedDate.toLocaleDateString("es-CO", {
                            timeZone: BOOKING_TIME_ZONE,
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                          })}{" "}
                          a las {time} (hora de Colombia)
                        </span>
                      </div>
                    )}

                    {type === "pack" && (
                      <div className="bg-[#8A4BAF]/5 rounded-lg p-3 mt-2">
                        <p className="font-dm-sans text-sm text-[#654177]">
                          Recibirás un código único para reservar tus 8 sesiones cuando quieras.
                          Validez: 1 año.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Price */}
                  <div className="pt-4 border-t border-gray-100">
                    {appliedDiscount && !activeInstallment && (
                      <div className="flex items-baseline justify-between mb-1">
                        <span className="font-dm-sans text-gray-400 text-sm line-through">
                          {formatPrice(basePrice, displayCurrency)}
                        </span>
                        <span className="font-dm-sans text-sm text-green-600">
                          -{appliedDiscount.formattedDiscount}
                        </span>
                      </div>
                    )}
                    {priceStatus === "loading" && (
                      <p role="status" className="text-sm text-gray-700">
                        Consultando precios…
                      </p>
                    )}
                    {priceStatus === "ready" && !selectedMethod && (
                      <p className="text-sm text-gray-700">
                        Elige el método de pago para ver el total.
                      </p>
                    )}
                    {priceStatus === "ready" && selectedMethod && !hasPrice && (
                      <p className="text-sm text-gray-700">
                        Precio no disponible para este método.
                      </p>
                    )}
                    {priceStatus === "error" && (
                      <p className="text-sm text-gray-700">Precio no disponible.</p>
                    )}
                    {hasPrice && (
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="font-dm-sans text-gray-600">
                          {activeInstallment ? "1.ª cuota hoy" : "Total a pagar"}
                        </span>
                        <span className="font-gazeta text-2xl text-[#654177]">
                          {formattedAmountDue}
                        </span>
                      </div>
                    )}
                    {hasPrice && activeInstallment && (
                      <p className="font-dm-sans text-xs text-gray-500 text-right mt-1">
                        Total en {activeInstallment.count} cuotas{" "}
                        {formatPrice(activeInstallment.totalAmount, displayCurrency)}{" "}
                        {displayCurrency}
                      </p>
                    )}
                  </div>
                </div>

                {/* Security Badge */}
                <div className="mt-6 pt-4 border-t border-gray-100">
                  <div className="flex items-center gap-2 text-gray-500">
                    <Shield className="w-4 h-4" />
                    <span className="font-dm-sans text-xs">Pago 100% seguro y protegido</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column - Payment Form */}
            <div className="lg:col-span-3">
              <div className="bg-white rounded-2xl shadow-lg p-6">
                <h2 className="font-gazeta text-2xl text-[#8A4BAF] mb-6">Información de pago</h2>

                {/* Region Selection */}
                <div className="mb-6">
                  <p className="font-dm-sans text-sm text-gray-600 mb-3">
                    ¿Desde dónde realizas el pago?
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => handleRegionSelect("colombia")}
                      className={`p-4 rounded-xl border-2 transition-all ${
                        selectedRegion === "colombia"
                          ? "border-[#8A4BAF] bg-[#8A4BAF]/5"
                          : "border-gray-200 hover:border-[#8A4BAF]/50"
                      }`}
                    >
                      <div className="flex flex-col items-center gap-2">
                        <span className="text-2xl">🇨🇴</span>
                        <span className="font-dm-sans font-medium text-gray-900">Colombia</span>
                        {priceStatus === "ready" && currentPrice.COP > 0 && (
                          <span className="font-dm-sans text-sm text-gray-600">
                            {formatPrice(currentPrice.COP, "COP")} COP
                          </span>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRegionSelect("international")}
                      className={`p-4 rounded-xl border-2 transition-all ${
                        selectedRegion === "international"
                          ? "border-[#8A4BAF] bg-[#8A4BAF]/5"
                          : "border-gray-200 hover:border-[#8A4BAF]/50"
                      }`}
                    >
                      <div className="flex flex-col items-center gap-2">
                        <Globe className="w-6 h-6 text-gray-600" />
                        <span className="font-dm-sans font-medium text-gray-900">
                          Internacional
                        </span>
                        {priceStatus === "ready" && currentPrice.USD > 0 && (
                          <span className="font-dm-sans text-sm text-gray-600">
                            {formatPrice(currentPrice.USD, "USD")} USD
                          </span>
                        )}
                      </div>
                    </button>
                  </div>
                </div>

                {/* Payment Method Selection */}
                {selectedRegion && (
                  <div className="mb-6">
                    <p className="font-dm-sans text-sm text-gray-600 mb-3">
                      Selecciona tu método de pago
                    </p>
                    <div className="space-y-3">
                      {currentOptions.map((option) => (
                        <button
                          key={option.method}
                          type="button"
                          onClick={() => handleMethodSelect(option.method)}
                          className={`w-full p-4 rounded-xl border-2 transition-all flex items-center gap-4 ${
                            selectedMethod === option.method
                              ? "border-[#8A4BAF] bg-[#8A4BAF]/5"
                              : "border-gray-200 hover:border-[#8A4BAF]/50"
                          }`}
                        >
                          <div
                            className={`w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 ${
                              selectedMethod === option.method
                                ? "bg-[#8A4BAF] text-white"
                                : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {option.icon}
                          </div>
                          <div className="text-left">
                            <p className="font-dm-sans font-semibold text-gray-900">
                              {option.label}
                            </p>
                            <p className="font-dm-sans text-sm text-gray-500">
                              {option.description}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Installment Selector */}
                {selectedMethod && activeBasePrice > 0 && (
                  <div className="mb-6">
                    <InstallmentSelector
                      config={activeInstallmentConfig}
                      currency={activeCurrency}
                      basePrice={activeBasePrice}
                      selectedCount={effectiveInstallmentCount}
                      onSelect={(count) => {
                        setInstallmentCount(count);
                        if (count > 1) {
                          setAppliedDiscount(null);
                          setDiscountInput("");
                          setDiscountError(null);
                        }
                      }}
                    />
                  </div>
                )}

                {/* Contact Info */}
                {selectedMethod && (
                  <div className="mb-6">
                    <p className="font-dm-sans text-sm text-gray-600 mb-3">
                      Datos para la confirmación
                    </p>
                    <div className="space-y-4">
                      <div>
                        <label className="block font-dm-sans text-sm text-gray-600 mb-2">
                          Email <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="email"
                          autoCapitalize="none"
                          autoCorrect="off"
                          onBlur={(event) => setGuestEmail(event.target.value.trim().toLowerCase())}
                          value={guestEmail}
                          onChange={(e) => {
                            setGuestEmail(e.target.value);
                            setEmailError("");
                          }}
                          placeholder="tu@email.com"
                          className={`w-full p-4 rounded-xl border-2 font-dm-sans transition-colors ${
                            emailError
                              ? "border-red-400 focus:border-red-500"
                              : "border-gray-200 focus:border-[#8A4BAF]"
                          } focus:outline-none`}
                        />
                        {emailError && (
                          <p className="mt-2 font-dm-sans text-sm text-red-500">{emailError}</p>
                        )}
                      </div>
                      <div>
                        <label className="block font-dm-sans text-sm text-gray-600 mb-2">
                          Nombre (opcional)
                        </label>
                        <input
                          type="text"
                          value={guestName}
                          onChange={(e) => setGuestName(e.target.value)}
                          placeholder="Tu nombre"
                          className="w-full p-4 rounded-xl border-2 border-gray-200 font-dm-sans transition-colors focus:border-[#8A4BAF] focus:outline-none"
                        />
                      </div>
                    </div>
                    <p className="mt-3 font-dm-sans text-xs text-gray-500">
                      Te enviaremos a este correo la confirmación y el enlace de Zoom cuando tu
                      reserva esté confirmada.
                    </p>
                  </div>
                )}

                {/* Discount Code */}
                {selectedMethod && !activeInstallment && (
                  <div className="mb-6">
                    <p className="font-dm-sans text-sm text-gray-600 mb-3">
                      ¿Tienes un código de descuento?
                    </p>
                    {appliedDiscount ? (
                      <div className="flex items-center justify-between p-3 bg-green-50 border border-green-200 rounded-xl">
                        <div className="flex items-center gap-2">
                          <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                          <span className="font-dm-sans text-sm font-semibold text-green-700">
                            {appliedDiscount.code}
                          </span>
                          <span className="font-dm-sans text-sm text-green-600">
                            -{appliedDiscount.formattedDiscount}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleRemoveDiscount}
                          className="text-gray-400 hover:text-gray-600 transition-colors"
                        >
                          <XCircle className="w-5 h-5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                          <input
                            type="text"
                            value={discountInput}
                            onChange={(e) => {
                              setDiscountInput(e.target.value.toUpperCase());
                              setDiscountError(null);
                            }}
                            onKeyDown={(e) => e.key === "Enter" && handleApplyDiscount()}
                            placeholder="CÓDIGO"
                            className="w-full pl-9 pr-4 py-3 rounded-xl border-2 border-gray-200 font-dm-sans text-sm focus:border-[#8A4BAF] focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleApplyDiscount}
                          disabled={!discountInput.trim() || isValidatingDiscount}
                          className="px-4 py-3 rounded-xl border-2 border-[#4944a4] text-[#4944a4] font-dm-sans text-sm font-semibold hover:bg-[#4944a4] hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isValidatingDiscount ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            "Aplicar"
                          )}
                        </button>
                      </div>
                    )}
                    {discountError && (
                      <p className="mt-2 font-dm-sans text-sm text-red-500">{discountError}</p>
                    )}
                  </div>
                )}

                {/* Error Message */}
                {error && (
                  <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl">
                    <p role="alert" className="font-dm-sans text-sm text-red-700">
                      {error}
                    </p>
                  </div>
                )}

                {/* Submit Button */}
                {type === "single" && selectedDate && (
                  <p className="mb-4 text-sm text-[#654177]">
                    Al continuar, guardamos esta hora durante 20 minutos para completar el pago. Si
                    pagas por Bre-B, comunica la transferencia dentro de ese plazo.
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!hasPrice || isProcessing}
                  className={`w-full py-4 rounded-xl font-dm-sans font-semibold text-lg transition-colors ${
                    hasPrice && !isProcessing
                      ? "bg-[#4944a4] text-white hover:bg-[#3d3a8a]"
                      : "bg-gray-200 text-gray-500 cursor-not-allowed"
                  }`}
                >
                  {isProcessing ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Procesando...
                    </span>
                  ) : hasPrice ? (
                    payLabel
                  ) : (
                    "Continuar al pago"
                  )}
                </button>

                {/* Gateway Info */}
                <p className="mt-4 font-dm-sans text-sm text-center text-gray-700">
                  {selectedMethod?.startsWith("paypal")
                    ? "Si completas el pago en PayPal, podrás comprobar el estado de tu reserva al volver."
                    : selectedMethod === "breb_manual"
                      ? "Tu reserva quedará pendiente hasta que verifiquemos la transferencia."
                      : "Selecciona una región y método de pago"}
                </p>
              </div>

              {/* Help Section */}
              <div className="mt-6 text-center">
                <p className="font-dm-sans text-sm text-gray-500">
                  ¿Tienes algún problema?{" "}
                  <a
                    href="https://wa.me/573151165921"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#8A4BAF] hover:underline"
                  >
                    Contáctanos por WhatsApp
                  </a>
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function SessionCheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#f8f0f5]">
          <Loader2 className="w-8 h-8 animate-spin text-[#8A4BAF]" />
        </div>
      }
    >
      <SessionCheckoutContent />
    </Suspense>
  );
}
