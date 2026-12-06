# C2.1 · Análisis técnico de solo lectura · Modalidad comercial vs. formato de adjunto · 06/12/2026

> Análisis de solo lectura realizado mientras se esperan las confirmaciones editoriales de Aleyda en **C1**. No modifica el esquema ni la interfaz de productos digitales.

## Hallazgos en código

1. **Esquema actual (`sanity/schemas/product.ts`):**
   - `productType` (L44–59) admite únicamente `digital`, `physical`, `course`, `session_bundle`, `ebook` y `audio`.
   - `catalogFilter` en `lib/digital-products/catalog.ts` (L20) publica en `/productos` y portada únicamente `productType in ["digital","ebook","audio","course"]`.
   - `presentationField()` (`catalogPresentation`) ya existe como bloque explicativo opcional en `product.ts` (L20), pero no separa de forma estructurada la **modalidad comercial** del **formato técnico del archivo adjunto**.
2. **Causa exacta de F-03 (`lib/digital-products/catalog.ts`, L70–103):**
   - `productFormat(product)` prioriza `fileContentTypes` (`privateDigitalFiles[].contentType` + `digitalFiles[].asset->mimeType`).
   - Si una oferta de servicio o acompañamiento (como *Volver a ti*, programa anual) adjunta una imagen, `type.startsWith("image/")` devuelve `"Imagen"` y oculta la naturaleza real del servicio.
3. **Propuesta técnica para C2.2 (pendiente confirmación C1.2 de Aleyda):**
   - Añadir un campo opcional con valores controlados en `product` (p. ej. `commercialModality` con opciones cerradas: acompañamiento/programa anual, bono de consultas, servicio/audio personalizado, archivo descargable) sin deducir nunca la modalidad por título, nombre de archivo ni ID.
   - Mantener `productFormat()` exclusivamente para archivos puros (`archivo descargable`), y omitir etiquetas dudosas en documentos antiguos incompletos sin migración masiva.
