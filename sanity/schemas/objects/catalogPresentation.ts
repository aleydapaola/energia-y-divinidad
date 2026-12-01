import { defineArrayMember, defineField, defineType } from "sanity";

import { presentationLink } from "../../../lib/catalog-presentation";

const fieldName = "presentation";
const title = "Página de presentación";
export const presentationGroup = { name: fieldName, title };

export function presentationField({ name = fieldName, label = title, group }: {
  name?: string;
  label?: string;
  group?: string;
} = {}) {
  return defineField({ name, title: label, group, type: "catalogPresentation" });
}

const isPrivateCourse = ({ document }: { document?: { visibility?: unknown; _type?: string } }) =>
  document?._type === "course" && document.visibility === "private";

function hasImage(value: unknown, context: Parameters<typeof isPrivateCourse>[0]) {
  const selected = value as { image?: { asset?: { _ref?: string } }; protectedImage?: { fileId?: string } } | undefined;
  return (isPrivateCourse(context) ? !!selected?.protectedImage?.fileId : !!selected?.image?.asset?._ref) ||
    "Selecciona una imagen.";
}

const photo = defineField({
  name: "photo",
  title: "Foto",
  type: "object",
  fields: [
    defineField({
      name: "image", title: "Imagen", type: "image", options: { hotspot: true },
      hidden: isPrivateCourse,
    }),
    defineField({
      name: "protectedImage", title: "Imagen protegida", type: "coursePrivateFile",
      hidden: (context) => !isPrivateCourse(context),
      validation: (Rule) => Rule.custom((value) => {
        const mime = (value as { contentType?: string } | undefined)?.contentType;
        return !value || /^image\/(jpeg|png|webp)$/.test(mime ?? "") || "Sube una imagen JPG, PNG o WebP.";
      }),
    }),
    defineField({
      name: "alt", title: "Texto alternativo", type: "string",
      description: "Describe brevemente lo que se ve en la imagen.",
      validation: (Rule) => Rule.required().custom((value) => !!value?.trim() || "Describe la imagen."),
    }),
    defineField({ name: "caption", title: "Pie de foto", type: "string" }),
  ],
  validation: (Rule) => Rule.custom((value, context) => !value || hasImage(value, context)),
});

export default defineType({
  name: "catalogPresentation",
  title,
  type: "object",
  fields: [
    defineField({
      name: "enabled",
      title: "Mostrar presentación",
      description: "Puedes desactivarla sin borrar las secciones ni las fotos.",
      type: "boolean",
      initialValue: false,
    }),
    defineField({
      name: "blocks",
      title: "Secciones y fotos",
      description: "Arrastra los bloques para cambiar su orden.",
      type: "array",
      validation: (Rule) => Rule.custom((value, context) =>
        (context.parent as { enabled?: boolean } | undefined)?.enabled !== true ||
        Boolean(value?.length) || "Añade al menos una sección o foto antes de activar la presentación."
      ),
      of: [
        defineArrayMember({
          name: "presentationSection",
          title: "Sección",
          type: "object",
          fields: [
            defineField({
              name: "title", title: "Título", type: "string",
              validation: (Rule) => Rule.required().custom((value) => !!value?.trim() || "Escribe un título."),
            }),
            defineField({
              name: "body",
              title: "Texto",
              type: "array",
              validation: (Rule) => Rule.required().custom((value) =>
                value?.some((block) =>
                  (block as { children?: { text?: string }[] }).children?.some((child) => child.text?.trim())
                ) || "Escribe el texto de la sección."
              ),
              of: [
                defineArrayMember({
                  type: "block",
                  styles: [{ title: "Normal", value: "normal" }, { title: "Subtítulo", value: "h3" }],
                  marks: {
                    decorators: [{ title: "Negrita", value: "strong" }, { title: "Cursiva", value: "em" }],
                    annotations: [{
                      name: "link", title: "Enlace", type: "object",
                      fields: [defineField({
                        name: "href", title: "URL", type: "string",
                        validation: (Rule) => Rule.required().custom((value) =>
                          !!presentationLink(value) || "Introduce un enlace web o una ruta de este sitio."
                        ),
                      })],
                    }],
                  },
                }),
              ],
            }),
            photo,
          ],
          preview: { select: { title: "title", media: "photo.image" } },
        }),
        defineArrayMember({
          name: "presentationPhoto",
          title: "Foto",
          type: "object",
          fields: [{ ...photo, validation: (Rule) => Rule.required().custom(hasImage) }],
          preview: { select: { title: "photo.alt", media: "photo.image" } },
        }),
      ],
    }),
  ],
});
