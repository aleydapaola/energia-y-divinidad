# T1.1 · Inventario técnico de referencias de testimonios (sin PII) · 06/12/2026

> Registro técnico por identificador interno. **No incluye textos de citas, nombres de personas ni documentos de autorización** (la acreditación de permisos se conserva en un registro restringido gestionado por Aleyda).

## 1. Citas estáticas heredadas en código (retiradas en T2)

| Referencia técnica | Ubicación anterior | Estado en código (`59671fb1`) | Responsable | Notas |
| --- | --- | --- | --- | --- |
| `fallback-1` | `app/page.tsx`, `app/testimonios/page.tsx` | **Retirada** | Ingeniería web | Eliminada de ambos archivos; verificada por test automático (`tests/testimonials.test.mjs`). |
| `fallback-2` | `app/page.tsx`, `app/testimonios/page.tsx` | **Retirada** | Ingeniería web | Eliminada de ambos archivos; verificada por test automático. |
| `fallback-3` | `app/page.tsx`, `app/testimonios/page.tsx` | **Retirada** | Ingeniería web | Eliminada de ambos archivos; verificada por test automático. |

## 2. Documentos en Sanity (`_type == "testimonial"`)

- **Dataset `preview`:** 7 documentos con `published == true` observados en `/testimonios` (`dpl_xbE2fgL6yiVpmxdnCC352uswexM7`, 06/12/2026).
- **Renderizado unificado (`T1.3`):** portada (`/`) y listado (`/testimonios`) comparten el mismo componente `components/testimonials/TestimonialCard.tsx` (omitiendo ubicación cuando `countryEmoji` está vacío, y usando `<blockquote>` + `aria-hidden` en adornos).
- **Invalidación (`T2.2`):** `lib/sanity/revalidate.ts` invalida etiqueta `testimonials` y rutas `/` y `/testimonios` ante cualquier `create`/`update`/`delete` de `testimonial` sin afectar productos ni Academia.
- **Pendiente editorial (`T1.2`):** Aleyda confirma en registro restringido para cada ID de Sanity Production: experiencia/servicio, ubicación autorizada (o su omisión), vigencia del permiso y aprobación del comportamiento en vacío.

| ID de documento Sanity | Entorno | Experiencia / servicio | Ubicación permitida | Atribución autorizada | Vigencia | Responsable | Estado (`T1.2`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| *(Completar en registro restringido con IDs de Production)* | Production | Pendiente | Pendiente | Pendiente | Pendiente | Aleyda | Pendiente de confirmación |
