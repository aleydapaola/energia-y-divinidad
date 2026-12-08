import Link from "next/link";

import {
  COURSE_REFUND_POLICY,
  DIGITAL_REFUND_POLICY,
  EVENT_REFUND_POLICY,
  MEMBERSHIP_CANCELLATION_POLICY,
  refundPolicyForProductModality,
} from "@/lib/commercial-policy";

export function PurchasePolicy({
  kind,
  modalities,
}: {
  kind: "course" | "product" | "event" | "membership";
  modalities?: ReadonlyArray<string | null | undefined>;
}) {
  const paragraphs =
    kind === "product" && modalities && modalities.length > 0
      ? [...new Set(modalities.map((modality) => refundPolicyForProductModality(modality)))]
      : [
          {
            course: COURSE_REFUND_POLICY,
            product: DIGITAL_REFUND_POLICY,
            event: EVENT_REFUND_POLICY,
            membership: MEMBERSHIP_CANCELLATION_POLICY,
          }[kind],
        ];
  return (
    <div className="rounded-xl border border-[#8A4BAF]/15 bg-[#F8F0F5]/60 p-4 text-sm text-[#654177]">
      <p className="font-semibold mb-2">Cambios y devoluciones</p>
      <div className="space-y-2">
        {paragraphs.map((text) => (
          <p key={text}>{text}</p>
        ))}
      </div>
      <p className="mt-2">
        Se respetan los derechos legales aplicables.{" "}
        <Link href="/terminos" className="underline">
          Consulta las condiciones completas
        </Link>
        .
      </p>
    </div>
  );
}
