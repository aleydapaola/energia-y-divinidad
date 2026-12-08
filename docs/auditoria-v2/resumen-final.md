# Auditoría v2 · Resumen consolidado de mejoras entregadas y verificadas · 08/12/2026

> **Versión activa en Producción (`www.energiaydivinidad.com`) y Preview (`preview.energiaydivinidad.com`):**
> - Commit en `origin/main` y `origin/preview`: **`cfaf04b5`**
> - Despliegue Producción verificado: **`dpl_EZxvUE79AcZjjUh8HPruFS6bEKdp`** (**Ready**)
> - Despliegue Preview verificado: **`dpl_7U8p49Ga4g9VDi9Q1oEasV5LS3Qr`** (**Ready**)
> - **Migraciones nuevas de base de datos:** 0 (`22 migrations found`, `No pending migrations to apply.`)
> - **Gastos adicionales:** 0 € / 0 USD (cero servicios nuevos de pago, cero analítica de pago).
> - **Pruebas automatizadas locales:** `npm run test:preview` **475/475 PASS**, `npm run typecheck` **PASS**, ESLint **0 errores**.

---

## 1. Academia · Claridad de moneda y precios (`A1–A3`, publicado en `11f6d687`)
- **Código ISO único y formato regional (`COP` / `USD`):** ficha, catálogo, carrito y checkout muestran siempre el código de divisa sin duplicados (ej. `COP 5.200.000`, `USD 40`) incluso al entrar por enlace directo sin haber pasado por el catálogo.
- **Precio tachado accesible:** `<del>` con etiqueta `<span class="sr-only">Precio anterior: </span>` para lectores de pantalla.
- **Selector de moneda accesible:** controles `COP`/`USD` de `44 × 44 px` con `role="group"` y `aria-pressed`, persistiendo la moneda entre catálogo, ficha, carrito y checkout.
- **Bloqueo ante precio faltante:** un curso de pago sin importe positivo en la moneda seleccionada nunca se muestra como «Gratis» ni permite iniciar un cobro inválido.
- **Privacidad de cursos privados y acuerdos:** verificada en pruebas y en vivo (`403` admin, `404` slugs no públicos, cero filtración en catálogo público).

## 2. Ofertas digitales, modalidad, entrega y devoluciones (`C1–C4`, publicado en `fc0ee4b7` y `3df3a8d8`)
- **Modalidad comercial explícita en Sanity Studio (`offerModality` + `offerDetails`):** distingue programas anuales de acompañamiento, paquetes de consultas, audios personalizados, archivos descargables y recursos en línea sin deducirlo jamás por título, adjunto ni ID.
- **Eliminación de etiquetas engañosas («Imagen») y de Google Drive forzado:** las modalidades de servicio sin Drive (*Volver a ti*, *Un viaje de regreso a ti*, *Un mensaje de luz y amor*) ya no exigen subir archivos ficticios ni muestran avisos ni bloqueos de Google Drive en ficha, checkout ni cotizador servidor (`lib/checkout/catalog-quote.ts`).
- **Qué incluye y primer paso antes de comprar:** cada tarjeta y ficha muestra claramente modalidad, entrega, primer paso tras el pago y para qué sirve la cuenta web.
- **Instrucciones separadas por artículo en carrito/checkout y Mis compras:** los carritos mixtos muestran cómo se recibe cada artículo por separado; `app/mi-cuenta/productos/[id]` muestra confirmación y siguiente paso en servicios sin archivos descargables; corregido el espaciado entre frases unidas en `DigitalProductCheckout.tsx`.
- **Políticas de devolución específicas por modalidad (aprobadas por Aleyda y Xavier):**
  - *Programa anual de acompañamiento (Volver a ti):* 30 días calendario descontando consultas realizadas a $700.000 COP.
  - *Paquete de consultas individuales (Un viaje de regreso a ti):* 15 días calendario descontando consultas realizadas a $350.000 COP.
  - *Audio personalizado (Un mensaje de luz y amor):* 3 horas con devolución del 100 %.
  - *Archivos digitales descargables:* mantiene los 14 días naturales y la salvaguarda de derechos legales del consumidor en todas las modalidades.
- **Producción actualizada en Sanity Studio:** las 3 fichas (*Volver a ti*, *Un viaje de regreso a ti*, *Un mensaje de luz y amor*) ya están publicadas con su modalidad real y verificadas en vivo en `www.energiaydivinidad.com`.

## 3. Club del Despertar Espiritual · Comparativa, ahorro verificable y recuperación (`M1.2–M1.4`, `M2`)
- **Comparativa rápida en 2 columnas antes de las listas largas:** permite comparar ambos planes en móvil (`375 px`) y escritorio (`1280 px`) sin tener que recorrer toda la lista de beneficios del primer plan, con enlaces `Ver beneficios de …` y botones accesibles de `44–48 px` que identifican el plan.
- **Ahorro anual exacto en unidades mínimas:** calcula `12 × mensual − anual` con exactitud (`$25 USD` / aprox. `9 %` y `$39 USD` / aprox. `10 %`) y oculta cualquier reclamo o insignia «Ahorra» si no existe ahorro positivo real.
- **Recuperación ante espera o error (`M2`):** timeout configurable de 10 s, limpieza de temporizador al desmontar, guarda contra respuestas tardías de intentos anteriores, anuncio accesible (`role="status"` / `role="alert"`) y botón `Volver a intentar` (`44 px`).
- **Errata «Escencia» → «Esencia»:** corregida en Sanity Studio Producción y verificada en vivo.

## 4. Testimonios · Sin citas de relleno + asociación por oferta (`T1–T3` + solicitud de Aleyda)
- **Eliminación total de `FALLBACK_TESTIMONIALS`:** retirada de citas estáticas en portada y `/testimonios`; si Sanity devuelve vacío o falla, portada oculta el bloque automáticamente y `/testimonios` muestra un mensaje neutro sin reflotar citas retiradas ni filtrar PII en logs.
- **Componente accesible compartido (`TestimonialCard`):** usado en portada, `/testimonios` y fichas de oferta (`<article>`, `<blockquote>`, adornos con `aria-hidden="true"`).
- **Testimonios asociados por servicio, formación, producto, membresía o evento:** nuevo campo `relatedOffers` en Sanity Studio y sección `OfferTestimonialsSection` (se oculta automáticamente si una oferta no tiene testimonios asociados).
- **Invalidación de caché ampliada (`lib/sanity/revalidate.ts`):** `testimonial` invalida el tag `testimonials` y `/`, `/testimonios`, `/sesiones` y `/membresia`.
- **Producción actualizada y verificada en vivo:** 2 testimonios ya visibles al pie de `/academia/formacion-canaliza-tu-luz` y 7 al pie de `/sesiones` (`375 × 667` y `1280 × 800`, `overflowX: false`).

## 5. Portada · Accesos rápidos a Formación y Recursos (`H1.2`, commit atómico `cfaf04b5`)
- Añadidos dos accesos diferenciados (*Formación y cursos* → `/academia` y *Recursos y programas* → `/productos`, botones `44 px`, cero cursos privados) dentro de *«¿Cómo quieres comenzar?»*, manteniendo intacto en el primer pliegue el CTA principal *Reservar sesión personal*, *Membresía*, *Eventos*, WhatsApp y la meditación gratuita.
- **Reversibilidad inmediata:** commit atómico aislado **`cfaf04b5`**; si Aleyda prefiere volver a la portada anterior, basta ejecutar `git revert cfaf04b5` sin afectar ninguna otra mejora.

## 6. Únicos puntos en pausa (dependientes de la reestructuración de Aleyda)
- **`A3.1` (*Formación Canaliza tu Luz*):** publicar modalidad, fechas, horarios y zona horaria definitivos cuando Aleyda cierre su reestructuración (previsión 1 de febrero de 2027).
- **`M1.1` (*Club del Despertar Espiritual*):** actualizar planes, beneficios, cadencia y precios cuando Aleyda cierre la reorganización.
- *(Opcional: añadir los 3 párrafos de devolución en el documento `Términos y Condiciones` de Sanity Studio Producción — apartado 5 — y revisar con Aleyda si «Crear con propósito» tampoco utiliza Google Drive).*
