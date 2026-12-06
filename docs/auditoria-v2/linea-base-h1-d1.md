# H1.1 y D1.1 · Línea base de portada y diagnóstico de medición · 06/12/2026

> Documentación de solo lectura previa a cualquier cambio experimental en portada (**H1.2**) o instrumentación (**D1.1**). No añade rastreadores ni modifica el diseño de `app/page.tsx`.

## H1.1 · Línea base de la portada original y navegación

### Menú principal (`components/layout/Header.tsx`, L22–31)
Destinos activos en orden exacto (escritorio `xl:` y cajón móvil):
1. `Sesiones` → `/sesiones`
2. `Academia` → `/academia`
3. `Productos` → `/productos`
4. `Eventos` → `/eventos` *(condicionado por `features.events`)*
5. `Membresía` → `/membresia`
6. `Blog` → `/blog`
7. `Sobre mí` → `/sobre-mi`
8. `Contacto` → `/contacto`

### Estructura y posición de los bloques en portada (`app/page.tsx`)
1. **Hero principal (L116–208):**
   - CTA primario: `Reservar sesión personal` → `/sesiones` (L180–193).
   - CTA secundario: `Ver membresía` → `/membresia` (L195–200).
2. **Bloque de orientación «¿Cómo quieres comenzar?» (L210–267):**
   - Tarjeta 1: `Sesión individual` → `Ver sesiones disponibles` (`/sesiones`).
   - Tarjeta 2: `Membresía` → `Conocer la membresía` (`/membresia`).
   - Línea auxiliar al pie: `Escríbeme por WhatsApp` (`wa.me/573151165921`) · `Ver talleres y eventos grupales` (`/eventos`).
   - **Observación de línea base (F-02):** este bloque de orientación todavía no enlaza directamente a `Academia` (`/academia`) ni a `Productos` (`/productos`), aunque ambos existen en el menú superior y `<HomeProducts />` aparece más abajo tras Testimonios.
3. **Captación de meditación gratuita (`<MeditationSignup source="home" />`, L270).**
4. **Sección «¿Te resuena esto?» (L271–425)** con CTA a `/sesiones`.
5. **Sección Testimonios (L385–475, ahora condicional en `testimonials.length > 0` tras T2)** con enlace `/testimonios`.
6. **Productos destacados (`<HomeProducts products={products} />`, L479).**
7. **Sobre mí, Meditaciones destacadas (condicional `featuredMeditations.length > 0`) y cierre.**

*(Las mediciones visuales en píxeles de posición de la reserva y el bloque de orientación en `375 × 667` y `1280 × 800` se registrarán en el cotejo sobre el despliegue integrado de Preview antes de diseñar H1.2).*

## D1.1 · Diagnóstico de medición autorizada

- Revisados `app/layout.tsx` y `package.json`: **no hay ninguna librería de analítica web ni rastreadores instalados** (cero Google Analytics, Plausible, PostHog, Vercel Analytics o píxeles de terceros).
- Según el criterio del plan (**D1.1**):
  - **No añadir eventos ni rastreadores** sin definir y aprobar previamente finalidad, acceso, retención y consentimiento (omitiendo siempre identidad, texto libre, parámetros privados y perfiles de interés).
  - Mientras no exista medición autorizada, la evaluación de **H1** debe apoyarse en el **estudio cualitativo de cinco participantes (H1.3)** en maqueta de Preview, manteniendo intacto el formulario de suscripción.
