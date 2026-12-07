import { defineType, defineField } from 'sanity'

import { presentationField } from './objects/catalogPresentation'

export default defineType({
  name: 'product',
  title: 'Productos digitales',
  type: 'document',
  icon: () => '🛍️',
  initialValue: { productType: 'digital', status: 'active', published: true, digitalDeliveryVersion: 2 },
  validation: (Rule) => Rule.custom((doc) => {
    if (!doc || doc.status !== 'active' || !['digital', 'ebook', 'audio', 'course'].includes(String(doc.productType))) { return true }
    const pricing = doc.pricing as { price?: number; priceUSD?: number; isFree?: boolean } | undefined
    if (pricing?.isFree && doc.digitalDeliveryVersion !== 2) { return 'Publica el gratuito con una ficha nueva y archivos privados de Drive.' }
    const prices = [pricing?.price ?? doc.price, pricing?.priceUSD ?? doc.priceUSD]
    return pricing?.isFree || prices.some((value) => typeof value === 'number' && Number.isFinite(value) && value > 0)
      ? true : 'Configura al menos un precio mayor que cero en COP o USD.'
  }),
  fields: [
    presentationField(),
    defineField({ name: 'digitalDeliveryVersion', type: 'number', hidden: true, readOnly: true }),
    defineField({
      name: 'pricing', title: 'Acceso gratuito', type: 'object',
      description: 'Usa una ficha y archivos nuevos para publicar un gratuito. Se consulta en línea sin habilitar descargas; no conviertas una carpeta vendida en gratuita.',
      fields: [{ name: 'isFree', title: 'Gratuito · solo en línea', type: 'boolean', initialValue: false }],
    }),
    defineField({
      name: 'title',
      title: 'Nombre del Producto',
      type: 'string',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug (URL)',
      type: 'slug',
      options: {
        source: 'title',
        maxLength: 96,
      },
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'productType',
      title: 'Tipo de Producto',
      type: 'string',
      options: {
        list: [
          { title: 'Producto digital · cualquier formato', value: 'digital' },
          { title: 'Producto Físico', value: 'physical' },
          { title: 'Curso Online', value: 'course' },
          { title: 'Paquete de Sesiones', value: 'session_bundle' },
          { title: 'Guía o eBook', value: 'ebook' },
          { title: 'Audio/Meditación Guiada', value: 'audio' },
        ],
        layout: 'radio',
      },
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'offerModality',
      title: 'Modalidad comercial y de entrega',
      type: 'string',
      description:
        'Opcional. Define cómo se entrega realmente la oferta (programa anual, paquete de consultas, audio personalizado o archivos) sin deducirlo por título ni adjuntos.',
      options: {
        list: [
          { title: 'Programa anual de acompañamiento (consultas individuales)', value: 'annual_accompaniment' },
          { title: 'Paquete / bono de consultas individuales', value: 'session_package' },
          { title: 'Audio personalizado de canalización', value: 'custom_audio' },
          { title: 'Archivos descargables / recurso digital', value: 'downloadable_files' },
          { title: 'Recurso en línea (solo consulta)', value: 'online_resource' },
        ],
      },
    }),
    defineField({
      name: 'offerDetails',
      title: 'Cómo funciona y primer paso tras la compra',
      type: 'object',
      description:
        'Opcional. Personaliza qué incluye, cómo empieza y para qué sirve la cuenta web antes de comprar.',
      fields: [
        defineField({
          name: 'deliverySummary',
          title: 'Qué incluye y canal de entrega',
          type: 'text',
          rows: 2,
          description: 'Ej: 25 consultas individuales + 3 trabajos complementarios. No incluye Google Drive.',
        }),
        defineField({
          name: 'startInstructions',
          title: 'Primer paso tras confirmar el pago',
          type: 'text',
          rows: 3,
          description: 'Ej: Recibirás un correo de bienvenida para coordinar tu primer encuentro, o escribe al WhatsApp oficial.',
        }),
        defineField({
          name: 'accountPurpose',
          title: 'Para qué sirve la cuenta en la web',
          type: 'text',
          rows: 2,
          description: 'Ej: Realizar la compra y consultar el registro del pedido.',
        }),
        defineField({
          name: 'includesDriveAccess',
          title: '¿Incluye carpeta privada en Google Drive?',
          type: 'boolean',
          initialValue: false,
          hidden: ({ document }) =>
            !['annual_accompaniment', 'session_package', 'custom_audio'].includes(
              String(document?.offerModality || '')
            ),
          description: 'Déjalo desactivado para servicios o acompañamientos que no entregan archivos por Google Drive.',
        }),
      ],
    }),
    defineField({
      name: 'shortDescription',
      title: 'Descripción Corta',
      type: 'text',
      rows: 2,
      description: 'Aparece en listados de productos',
      validation: (Rule) => Rule.required().max(150),
    }),
    defineField({
      name: 'description',
      title: 'Descripción Completa',
      type: 'array',
      of: [
        {
          type: 'block',
          styles: [
            { title: 'Normal', value: 'normal' },
            { title: 'H2', value: 'h2' },
            { title: 'H3', value: 'h3' },
            { title: 'Quote', value: 'blockquote' },
          ],
        },
      ],
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'images',
      title: 'Imágenes del Producto',
      type: 'array',
      of: [
        {
          type: 'image',
          options: {
            hotspot: true,
          },
          fields: [
            {
              name: 'alt',
              type: 'string',
              title: 'Texto Alternativo',
            },
          ],
        },
      ],
      validation: (Rule) => Rule.required().min(1),
    }),
    defineField({
      name: 'price',
      title: 'Precio (COP)',
      description: 'Bre-B. Puedes configurar COP, USD o ambas monedas.',
      type: 'number',
      validation: (Rule) => Rule.min(0),
    }),
    defineField({
      name: 'priceUSD',
      title: 'Precio (USD)',
      description: 'PayPal. Puedes configurar COP, USD o ambas monedas.',
      type: 'number',
      validation: (Rule) => Rule.min(0),
    }),
    defineField({
      name: 'compareAtPrice',
      title: 'Precio de Comparación (COP)',
      description: 'Precio original (para mostrar descuento)',
      type: 'number',
      validation: (Rule) => Rule.min(0),
    }),
    defineField({
      name: 'compareAtPriceUSD',
      title: 'Precio de Comparación (USD)',
      type: 'number',
      validation: (Rule) => Rule.min(0),
    }),
    defineField({
      name: 'memberDiscount',
      title: 'Descuento para Miembros (%)',
      type: 'number',
      description: 'Porcentaje de descuento para miembros activos',
      validation: (Rule) => Rule.min(0).max(100),
      initialValue: 0,
    }),
    defineField({
      name: 'inventory',
      title: 'Inventario',
      type: 'object',
      fields: [
        {
          name: 'trackInventory',
          title: '¿Controlar Inventario?',
          type: 'boolean',
          description: 'Activar solo para productos físicos',
          initialValue: false,
        },
        {
          name: 'quantity',
          title: 'Cantidad Disponible',
          type: 'number',
          hidden: ({ parent }) => !parent?.trackInventory,
          validation: (Rule) => Rule.min(0),
        },
        {
          name: 'allowBackorder',
          title: '¿Permitir Pedidos sin Stock?',
          type: 'boolean',
          hidden: ({ parent }) => !parent?.trackInventory,
          initialValue: false,
        },
      ],
    }),
    defineField({
      name: 'privateDigitalFiles',
      title: 'Archivos para el comprador',
      type: 'array',
      of: [{ type: 'privateProductFile' }],
      hidden: ({ parent }) => !['digital', 'ebook', 'audio', 'course'].includes(parent?.productType),
      description: 'Añade uno o varios archivos, mezclando formatos si lo necesitas. No requiere módulos ni lecciones.',
      validation: (Rule) => Rule.custom((files, context) => {
        const doc = context.document as {
          digitalDeliveryVersion?: number;
          offerModality?: string;
          offerDetails?: { includesDriveAccess?: boolean };
        } | undefined;
        const isServiceWithoutDrive =
          ['annual_accompaniment', 'session_package', 'custom_audio'].includes(String(doc?.offerModality || '')) &&
          doc?.offerDetails?.includesDriveAccess !== true;
        if (isServiceWithoutDrive) {
          return true;
        }
        return [1, 2].includes(Number(doc?.digitalDeliveryVersion)) && (!Array.isArray(files) || files.length === 0)
          ? 'Sube al menos un archivo para publicar el producto.' : true;
      }),
    }),
    defineField({
      name: 'digitalFiles',
      title: 'Archivos históricos (públicos)',
      type: 'array',
      of: [
        {
          type: 'file',
          fields: [
            {
              name: 'title',
              type: 'string',
              title: 'Título del Archivo',
            },
            {
              name: 'description',
              type: 'text',
              title: 'Descripción',
            },
          ],
        },
      ],
      hidden: ({ parent }) =>
        [1, 2].includes(Number(parent?.digitalDeliveryVersion)) ||
        (parent?.productType !== 'digital' &&
        parent?.productType !== 'course' &&
        parent?.productType !== 'ebook' &&
        parent?.productType !== 'audio'),
      description: 'Accesos anteriores conservados. Usa Archivos para el comprador para las nuevas cargas privadas.',
      readOnly: true,
    }),
    defineField({
      name: 'courseContent',
      title: 'Contenido del Curso',
      type: 'array',
      of: [
        {
          type: 'object',
          name: 'module',
          title: 'Módulo',
          fields: [
            {
              name: 'moduleName',
              title: 'Nombre del Módulo',
              type: 'string',
            },
            {
              name: 'lessons',
              title: 'Lecciones',
              type: 'array',
              of: [
                {
                  type: 'object',
                  fields: [
                    { name: 'title', title: 'Título', type: 'string' },
                    { name: 'duration', title: 'Duración (min)', type: 'number' },
                    { name: 'description', title: 'Descripción', type: 'text' },
                  ],
                },
              ],
            },
          ],
        },
      ],
      hidden: ({ parent }) => parent?.productType !== 'course',
    }),
    defineField({
      name: 'sessionBundleDetails',
      title: 'Detalles del Paquete de Sesiones',
      type: 'object',
      fields: [
        {
          name: 'numberOfSessions',
          title: 'Número de Sesiones',
          type: 'number',
          validation: (Rule) => Rule.min(1),
        },
        {
          name: 'sessionType',
          title: 'Tipo de Sesión',
          type: 'reference',
          to: [{ type: 'sessionConfig' }],
        },
        {
          name: 'validityPeriod',
          title: 'Período de Validez (días)',
          type: 'number',
          description: 'Días para usar las sesiones desde la compra',
          validation: (Rule) => Rule.min(1),
        },
      ],
      hidden: ({ parent }) => parent?.productType !== 'session_bundle',
    }),
    defineField({
      name: 'whatYouGet',
      title: 'Qué Incluye',
      type: 'array',
      of: [{ type: 'string' }],
      description: 'Lista de lo que recibe el comprador',
    }),
    defineField({
      name: 'requirements',
      title: 'Requisitos',
      type: 'array',
      of: [{ type: 'string' }],
      description: 'Qué necesita el usuario antes de comprar',
    }),
    defineField({
      name: 'targetAudience',
      title: 'Para Quién Es',
      type: 'array',
      of: [{ type: 'string' }],
      description: 'Público objetivo del producto',
    }),
    defineField({
      name: 'categories',
      title: 'Categorías',
      type: 'array',
      of: [{ type: 'string' }],
      options: {
        list: [
          { title: 'Cursos', value: 'courses' },
          { title: 'Meditaciones', value: 'meditations' },
          { title: 'Guías y eBooks', value: 'guides' },
          { title: 'Paquetes', value: 'bundles' },
          { title: 'Productos Físicos', value: 'physical' },
          { title: 'Herramientas Espirituales', value: 'spiritual-tools' },
        ],
      },
      validation: (Rule) => Rule.min(1),
    }),
    defineField({
      name: 'tags',
      title: 'Etiquetas',
      type: 'array',
      of: [{ type: 'string' }],
      options: {
        layout: 'tags',
      },
    }),
    defineField({
      name: 'isPremium',
      title: '¿Es Exclusivo para Miembros?',
      type: 'boolean',
      description: 'Solo miembros pueden comprarlo',
      initialValue: false,
    }),
    defineField({
      name: 'membershipTiers',
      title: 'Niveles de Membresía Permitidos',
      type: 'array',
      of: [{ type: 'reference', to: [{ type: 'membershipTier' }] }],
      hidden: ({ parent }) => !parent?.isPremium,
    }),
    defineField({
      name: 'relatedProducts',
      title: 'Productos Relacionados',
      type: 'array',
      of: [{ type: 'reference', to: [{ type: 'product' }] }],
      validation: (Rule) => Rule.max(4),
    }),
    defineField({
      name: 'featured',
      title: 'Destacado',
      type: 'boolean',
      description: 'Mostrar en página principal',
      initialValue: false,
    }),
    defineField({
      name: 'displayOrder',
      title: 'Orden en portada',
      type: 'number',
      description: 'En portada se muestran hasta cuatro destacados activos y publicados. Los números menores van antes; sin número se ordenan por título.',
      validation: (Rule) => Rule.integer().min(0),
    }),
    defineField({
      name: 'status',
      title: 'Estado',
      type: 'string',
      options: {
        list: [
          { title: 'Activo - A la Venta', value: 'active' },
          { title: 'Agotado', value: 'sold_out' },
          { title: 'Descatalogado', value: 'discontinued' },
          { title: 'Próximamente', value: 'coming_soon' },
        ],
        layout: 'radio',
      },
      initialValue: 'active',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'seo',
      title: 'SEO',
      type: 'object',
      fields: [
        {
          name: 'metaTitle',
          title: 'Meta Título',
          type: 'string',
          validation: (Rule) => Rule.max(60),
        },
        {
          name: 'metaDescription',
          title: 'Meta Descripción',
          type: 'text',
          validation: (Rule) => Rule.max(160),
        },
      ],
    }),
    defineField({
      name: 'published',
      title: 'Publicado',
      type: 'boolean',
      description: 'Control de visibilidad. Los productos nuevos quedan activados al publicar; desactívalo para retirarlos del catálogo.',
    }),
  ],
  preview: {
    select: {
      title: 'title',
      price: 'price',
      priceUSD: 'priceUSD',
      productType: 'productType',
      media: 'images.0',
      status: 'status',
      featured: 'featured',
      isFree: 'pricing.isFree',
    },
    prepare(selection) {
      const { title, price, priceUSD, productType, status, featured, isFree } = selection
      const productTypeLabels: Record<string, string> = {
        digital: 'Digital',
        physical: 'Físico',
        course: 'Curso',
        session_bundle: 'Paquete',
        ebook: 'eBook',
        audio: 'Audio',
      }
      const statusEmoji: Record<string, string> = {
        active: '✅',
        sold_out: '🔴',
        discontinued: '❌',
        coming_soon: '🔜',
      }
      return {
        title: `${featured ? '⭐ ' : ''}${statusEmoji[status] || ''} ${title}`,
        subtitle: `${productTypeLabels[productType]} · ${isFree ? 'Gratis · solo en línea' : [typeof price === 'number' && price > 0 ? `${price.toLocaleString('es-CO')} COP` : '', typeof priceUSD === 'number' && priceUSD > 0 ? `${priceUSD} USD` : ''].filter(Boolean).join(' · ') || 'Precio pendiente'}`,
        media: selection.media,
      }
    },
  },
})
