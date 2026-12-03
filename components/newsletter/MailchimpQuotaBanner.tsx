import type { MailchimpQuotaSummary } from "@/lib/mailchimp-quota";

const styles = {
  ok: {
    box: "border-purple-100 bg-white text-gray-700",
    badge: "bg-green-50 text-green-700 border-green-200",
    bar: "bg-[#654177]",
    label: "Dentro del plan gratuito",
  },
  warning: {
    box: "border-amber-300 bg-amber-50 text-amber-900",
    badge: "bg-amber-100 text-amber-900 border-amber-300",
    bar: "bg-amber-500",
    label: "Acercándose al límite gratuito",
  },
  critical: {
    box: "border-red-300 bg-red-50 text-red-900",
    badge: "bg-red-100 text-red-900 border-red-300",
    bar: "bg-red-600",
    label: "Casi en el límite gratuito",
  },
  exceeded: {
    box: "border-red-400 bg-red-50 text-red-950",
    badge: "bg-red-600 text-white border-red-600",
    bar: "bg-red-700",
    label: "Límite gratuito alcanzado",
  },
} as const;

export function MailchimpQuotaBanner({ quota }: { quota: MailchimpQuotaSummary | null }) {
  if (!quota) {
    return (
      <section className="mb-4 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-[#654177]">Cupo de Mailchimp Free (250 contactos)</h2>
          <span className="text-xs text-gray-500">Sin lectura disponible en este entorno</span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-gray-600">
          No se pudo leer el recuento de la audiencia en Mailchimp en este momento. Puedes
          consultarlo directamente en{" "}
          <a
            href="https://admin.mailchimp.com/lists/"
            target="_blank"
            rel="noreferrer"
            className="font-medium underline"
          >
            Audience → All contacts
          </a>
          .
        </p>
      </section>
    );
  }

  const tone = styles[quota.level];
  const needsAction = quota.level !== "ok";

  return (
    <section
      aria-live={needsAction ? "polite" : undefined}
      className={`mb-4 rounded-xl border p-4 text-sm ${tone.box}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-[#654177]">
          Cupo de Mailchimp Free: {quota.totalContacts} / {quota.limit} contactos
        </h2>
        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone.badge}`}>
          {tone.label}
        </span>
      </div>

      <div
        className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-gray-200"
        role="progressbar"
        aria-label="Uso de contactos del plan gratuito de Mailchimp"
        aria-valuenow={quota.totalContacts}
        aria-valuemin={0}
        aria-valuemax={quota.limit}
      >
        <div
          className={`h-full rounded-full transition-all ${tone.bar}`}
          style={{ width: `${quota.percentUsed}%` }}
        />
      </div>

      <p className="mt-2 text-xs leading-relaxed">
        <strong>{quota.subscribed}</strong> suscritos · <strong>{quota.unsubscribed}</strong> dados
        de baja (también cuentan en el límite de {quota.limit}) · <strong>{quota.remaining}</strong>{" "}
        libres.
      </p>

      {needsAction && (
        <p className="mt-2 text-xs font-medium leading-relaxed">
          {quota.level === "exceeded"
            ? "Se alcanzó el tope de 250 contactos gratuitos de Mailchimp: las nuevas suscripciones o envíos pueden quedar bloqueados. Archiva contactos dados de baja/inactivos en Mailchimp o migra la newsletter a Neon + Resend."
            : "Te estás acercando al límite de 250 contactos gratuitos de Mailchimp. Puedes archivar contactos dados de baja en Mailchimp para liberar espacio sin pagar."}
        </p>
      )}
    </section>
  );
}
