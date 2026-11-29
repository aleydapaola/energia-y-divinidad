import { defineArrayMember, defineField, defineType } from "sanity";

export default defineType({
  name: "installmentConfig",
  title: "Pago en Cuotas",
  type: "object",
  fields: [
    defineField({
      name: "enabled",
      title: "Habilitar pago en cuotas",
      type: "boolean",
      description:
        "Permite al cliente elegir entre pago único o el número de cuotas e importe que configures abajo.",
      initialValue: false,
    }),
    defineField({
      name: "intervalDays",
      title: "Días entre cuotas",
      type: "number",
      description: "Periodicidad de cada cuota (por defecto cada 30 días).",
      initialValue: 30,
      validation: (Rule) => Rule.integer().min(7).max(90),
      hidden: ({ parent }) => !parent?.enabled,
    }),
    defineField({
      name: "graceDays",
      title: "Días de gracia tras vencimiento",
      type: "number",
      description: "Días adicionales antes de marcar una cuota en mora (por defecto 5).",
      initialValue: 5,
      validation: (Rule) => Rule.integer().min(0).max(30),
      hidden: ({ parent }) => !parent?.enabled,
    }),
    defineField({
      name: "options",
      title: "Opciones de cuotas configurables",
      type: "array",
      description:
        "Define el número de cuotas y el importe de cada pago (COP y/o USD). Normalmente el total financiado es superior al pago único para incentivar el pago de contado.",
      hidden: ({ parent }) => !parent?.enabled,
      of: [
        defineArrayMember({
          type: "object",
          name: "installmentOption",
          title: "Plan de cuotas",
          fields: [
            defineField({
              name: "count",
              title: "Número de cuotas",
              type: "number",
              validation: (Rule) => Rule.required().integer().min(2).max(24),
            }),
            defineField({
              name: "amountCOP",
              title: "Importe por cuota (COP)",
              type: "number",
              description: "Valor de cada cuota en pesos colombianos (Bre-B).",
              validation: (Rule) => Rule.min(1),
            }),
            defineField({
              name: "amountUSD",
              title: "Importe por cuota (USD)",
              type: "number",
              description: "Valor de cada cuota en dólares (PayPal).",
              validation: (Rule) => Rule.min(1),
            }),
            defineField({
              name: "label",
              title: "Etiqueta opcional",
              type: "string",
              description: 'Ej. "3 cuotas mensuales"',
            }),
          ],
          preview: {
            select: {
              count: "count",
              amountCOP: "amountCOP",
              amountUSD: "amountUSD",
              label: "label",
            },
            prepare({ count, amountCOP, amountUSD, label }) {
              const parts: string[] = [];
              if (amountCOP) {
                parts.push(`$${Number(amountCOP).toLocaleString("es-CO")} COP/cuota`);
              }
              if (amountUSD) {
                parts.push(`$${Number(amountUSD)} USD/cuota`);
              }
              return {
                title: label || `${count ?? "?"} cuotas`,
                subtitle: parts.join(" · ") || "Configura el importe por cuota",
              };
            },
          },
        }),
      ],
    }),
  ],
  options: {
    collapsible: true,
    collapsed: true,
  },
});
