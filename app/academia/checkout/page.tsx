import { Metadata } from "next";

import { getInstallmentOfferConfigsByType } from "@/lib/services/installment-config";

import { AcademiaCheckoutClient } from "./AcademiaCheckoutClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Checkout | Academia",
  description: "Completa tu compra de cursos en Academia Energía y Divinidad",
};

export default async function AcademiaCheckoutPage() {
  const courseInstallmentConfigs = await getInstallmentOfferConfigsByType("course");
  return <AcademiaCheckoutClient courseInstallmentConfigs={courseInstallmentConfigs} />;
}
