# Auditoría v2 · Evidencia de Base (B), Accesibilidad/Privacidad (A), Experimento (H1/D1) y Calidad Integrada (Q) · 06/12/2026

> Documento de evidencia trazable por tarea del [plan de Auditoría v2](plan.md). Diferencia de forma explícita verificación **local**, **Preview** (`https://preview.energiaydivinidad.com`), **Preview aislado H1.2** y **Production** (`https://www.energiaydivinidad.com`, intacto en `11f6d687`).

## 1. Contraste histórico y base de trabajo (`B1.3`, `B2.2`, `B2.3`)

### B1.3 · Contraste con UX-02, UX-06, QA-01, plan de fichas y `AUTONOMY_STATUS.md`
Contraste realizado el **06/12/2026** sobre el candidato integrado en Preview **`4dea6f287cb5d0bb2861b7c8e225e0ece0dfb96d`** (`dpl_BRvtb1aobhH5Fv55uS3wP9ygC14M`):

| Referencia histórica | Estado en candidato `4dea6f28` | Evidencia reutilizable |
| --- | --- | --- |
| **UX-02** (`docs/plan-desarrollo-ux-ui.md`, L52–60) — Membresía y elección de plan | **Superado y ampliado (M1.2–M1.4 + M2):** carga anunciada (`role="status"`), timeout configurable de 10 s con reintento (`Volver a intentar` `44 px`, `role="alert"`), comparativa en 2 columnas antes de beneficios largos, ahorro anual exacto (`$25 USD` / `$39 USD`) y CTA accesible por plan. | `tests/membership-plans-timeout.test.mjs`, `tests/membership-pricing-ui.test.mjs`, `tests/membership-flow.test.mjs`, `tests/membership-billing.test.mjs`; QA vivo `375 × 667` y `1280 × 800` en `dpl_xbE2fgL6yiVpmxdnCC352uswexM7` (HTTP 503 simulado) y `dpl_BRvtb1aobhH5Fv55uS3wP9ygC14M`. |
| **UX-06** (`docs/plan-desarrollo-ux-ui.md`, L92–100) — Prioridad de acciones en portada | **Verificado en línea base (H1.1):** en `375 × 667`, el CTA `Reservar sesión personal` queda sobre el primer pliegue (`y = 540–584 px`, `44 px`), seguido del bloque «¿Cómo quieres comenzar?» (`y = 676 px`) y después `<MeditationSignup />` (`y = 1396 px`). | `docs/auditoria-v2/linea-base-h1-d1.md`; variante experimental aislada **H1.2** en `feat/auditoria-v2-h1-experimento`. |
| **QA-01** (`docs/plan-desarrollo-ux-ui.md`, L135) — Recorrido Inicio → sesión, membresía, meditación y productos | **Verificado en Preview `4dea6f28`:** sin desbordamiento horizontal en `375 × 667` ni `1280 × 800`; único `<main>`, enlace de salto `Saltar al contenido`, consentimiento sin premarcar en `/meditacion-gratis`. | Esta matriz `B2.3` / `Q2.1`–`Q2.3`. |
| **Plan de fichas explicativas** (`docs/plan-fichas-explicativas-catalogo.md`) | **Integrado y sin regresiones:** `catalogPresentation` conservado en cursos, productos, sesiones/bonos, eventos y membresía; campos comerciales de curso separados del reproductor; cursos privados protegidos. | `tests/catalog-presentation.test.mjs` (5/5 PASS), `tests/course-private-catalog.test.mjs` (2/2 PASS), `docs/auditoria-v2/c2-analisis.md`. |
| **`AUTONOMY_STATUS.md`** | **Contrastado con Git y Vercel:** `origin/preview` = `4dea6f28` (`dpl_BRvtb1aobhH5Fv55uS3wP9ygC14M`, Ready); `origin/main` = `11f6d687` (`dpl_62q8eSYqZ5giup3maGcz8vyLaSbe`, Ready). | `git status -sb`, `vercel ls`, `vercel inspect`. |

### B2.2 · Inventario de ejemplos y fixtures de prueba en entorno aislado
- **Catálogo digital Preview (dataset aislado `preview` de Sanity, sin datos reales de clientes):**
  - Descarga privada / Drive QA: `/productos/qa-drive-privado-20261115`, `/productos/qa-paypal-drive-nuevo-20261115`
  - Gratuito online QA: `/productos/qa-gratuitos-online-20261116`
  - Productos de catálogo de prueba adicionales: `/productos/diccionario-de-biodescodificacion`, `/productos/sanando-mi-relacion-con-el-dinero-4-0`
  - Cobertura de cobro/derechos/cuotas en pruebas automatizadas: `tests/digital-products.test.mjs` (21/21 PASS), `tests/payment-installments.test.mjs` (5/5 PASS).
- **Academia (cursos públicos y privados):**
  - Cursos públicos sintéticos en Preview: `PRUEBA — Curso de compra — NO REAL` (`/academia/prueba-curso-checkout`, `COP 80.000` / `USD 20`), `PRUEBA — Curso PayPal — NO REAL`.
  - Cursos privados y acuerdos personalizados: `tests/course-private-catalog.test.mjs` y `tests/course-catalog-agreements.test.mjs` (verifican exclusión de catálogo público, protección de portadas y bloqueo de checkout ordinario).
- **Membresía (dos planes, mensual/anual, vacío, error y demora):**
  - Planes en Preview: `Esencia` (`$22/mes`, `$239/año`, 30 días de prueba), `Divinidad` (`$33/mes`, `$357/año`, 30 días de prueba) y `PRUEBA — Anual sin prueba gratuita — NO REAL`.
  - Estados vacío, HTTP 500/503, JSON inesperado, timeout 10 s, respuesta tardía y reintento: cubiertos en `tests/membership-plans-timeout.test.mjs` (5/5 PASS) y comprobados en vivo con HTTP `503` simulado en `/membresia` (`375 × 667`).
- **Testimonios sintéticos / vacío / error:**
  - 7 testimonios publicados en dataset aislado `preview` (cero fallbacks hardcodeados en código); escenarios `0, 1, 2, 4` entradas, error Sanity y borrado/invalidación en `tests/testimonials.test.mjs` (5/5 PASS).

### B2.3 · Línea base por ruta en Preview (`4dea6f28`, `dpl_BRvtb1aobhH5Fv55uS3wP9ygC14M`)
Navegador integrado aislado (Chromium T3 Code, perfil `default` autenticado a Vercel Deployment Protection, sin sesiones de cliente ni pagos reales):

| Ruta en `preview.energiaydivinidad.com` | Móvil `375 × 667` | Escritorio `1280 × 800` | Observaciones clave |
| --- | --- | --- | --- |
| `/` | `overflowX: false` (`scrollWidth: 360`), `main: 1`, skip link presente | `overflowX: false` (`scrollWidth: 1265`) | CTA reserva `y = 540–584 px` (`44 px`) visible en 1.ª pantalla móvil y `y = 555–611 px` (`56 px`) en escritorio; «¿Cómo quieres comenzar?» en `y = 676 px` móvil / `826 px` escritorio; 3 `TestimonialCard`. |
| `/academia` | `overflowX: false` (`360`), `main: 1` | `overflowX: false` (`1265`) | Selector `COP`/`USD` (`61×44` / `59×44 px`, `role="group"`, `aria-pressed`, foco teclado verificado); cero cursos privados expuestos. |
| `/academia/prueba-curso-checkout` | `overflowX: false` | `overflowX: false` | Código ISO único `COP 80.000` / `USD 20` persistido tras recarga; botón `Añadir al carrito` `48 px`. |
| `/membresia` | `overflowX: false` (`360`) | `overflowX: false` (`1265`) | Resumen comparativo 2 columnas (`151px 151px` móvil / `440px 440px` escritorio) **antes** de beneficios largos; controles `44–48 px`; ahorro anual exacto (`$25 USD` / `$39 USD`); recuperación ante `503` probada. |
| `/productos` y `/productos/qa-drive-privado-20261115` | `overflowX: false` (`360`) | `overflowX: false` | Espacio C3.3 corregido (`...sin volver a pagar. Recibirás un correo con el acceso a tu cuenta.`). |
| `/testimonios` | `overflowX: false` (`360`) | `overflowX: false` (`1265`) | 7 entradas publicadas en Sanity `preview` con `TestimonialCard` compartido (`<blockquote>`, adornos `aria-hidden="true"`), cero fallbacks. |
| `/sesiones` | `overflowX: false` (`360`), `main: 1` | `overflowX: false` (`1265`) | H1 «Sesiones Individuales» y detalles visibles antes de la agenda. |
| `/eventos` | `overflowX: false` (`360`) | `overflowX: false` | H1 «Calendario de Eventos» sin desborde. *(Nota menor preexistente: detectados `2` nodos `<main>` en `/eventos`, registrado para limpieza futura).* |
| `/meditacion-gratis` | `overflowX: false` (`360`), `main: 1` | `overflowX: false` (`1265`) | Checkbox de consentimiento desmarcado por defecto (`hasUncheckedConsent: true`). |
| `/mi-cuenta` (sin sesión) | Redirige a `/auth/signin?callbackUrl=...` (`overflowX: false`) | Redirige a `/auth/signin` | Sin filtración de datos de usuario. |

---

## 2. Privacidad y accesibilidad de Academia (`A2.4`, `A3.2`)

- **A2.4 (Visitante sin permiso, curso oculto/privado y acuerdos):**
  - En vivo en Preview sin sesión: `/api/admin/courses` devuelve **`403`**; ruta desconocida/no pública `/academia/curso-privado-no-existe-qa` devuelve **`404`**; `/academia` no filtra cursos privados.
  - Pruebas automatizadas adjuntas (`100 % PASS`):
    - `tests/course-private-catalog.test.mjs` (2/2 PASS): confirma que cursos privados publicados quedan fuera del catálogo público y recomendaciones, y que las portadas protegidas usan URL de aplicación sin revelar rutas de almacenamiento.
    - `tests/course-catalog-agreements.test.mjs` (3/3 PASS): confirma que el checkout ordinario rechaza acuerdos personalizados y que un invitado no puede sortear un acuerdo asociado al mismo correo.
  - *(Nota honesta de alcance: el pase manual con una cuenta sintética autenticada ya inscrita en un curso privado queda documentado como verificación opcional en Preview; la lógica de derechos y acceso está validada por la suite automatizada).*
- **A3.2 (Teclado, foco, semántica y objetivos táctiles en Academia):**
  - Verificado en `375 × 667` y `1280 × 800`: botones `COP`/`USD` (`61×44` y `59×44 px`), `role="group" aria-label="Seleccionar moneda"`, `aria-pressed` sincronizado, foco programático/teclado en `USD` verificado, precio tachado en `<del>` con `<span className="sr-only">Precio anterior: </span>` (`tests/academia-course-prices.test.mjs` 6/6 PASS).
  - *(Nota honesta: la prueba con lector de pantalla de voz real como VoiceOver/NVDA requiere ejecución humana sobre el navegador; la semántica ARIA/HTML y navegación por foco están verificadas).*

---

## 3. Estado de T3.2 (Invalidación en Sanity Studio Preview)

- **Verificación automatizada (`tests/testimonials.test.mjs`, 5/5 PASS):** confirma que al recibir evento `delete` o publicación de tipo `testimonial`, `lib/sanity/revalidate.ts` invalida exactamente el tag `testimonials` y las rutas `/` y `/testimonios` sin tocar productos ni cursos.
- **Límite de autenticación observado en vivo:** `https://preview.energiaydivinidad.com/studio` muestra la pantalla de acceso de Sanity (`EY Energía y Divinidad — PRUEBAS — NO REAL · Choose login provider: Google / GitHub / E-mail`). Por seguridad (`AGENTS.md`), el agente no inicia sesión personal ni intenta eludir la autenticación.
- **Paso manual rápido (2 min) para cerrar T3.2 en vivo:** iniciar sesión en `https://preview.energiaydivinidad.com/studio`, crear y publicar un testimonio temporal marcado `PRUEBA — NO REAL`, verificar que aparece en `https://preview.energiaydivinidad.com/testimonios`, despublicarlo/eliminarlo y confirmar que desaparece de `/` y `/testimonios` tras recargar.

---

## 4. Experimento aislado `H1.2` y decisión `D1.1`

- **D1.1 (Medición autorizada):** confirmado que `app/layout.tsx` y `package.json` tienen **cero analítica y cero rastreadores**. Mientras no se acuerden finalidad, acceso, retención y consentimiento explícitos, no se añaden eventos ni píxeles; la validación de `H1` se realiza mediante el **estudio cualitativo de 5 participantes** definido en [protocolo-h1-d1.md](protocolo-h1-d1.md).
- **H1.2 (Rama aislada, sin mezclar en `origin/preview` ni `main`, cumpliendo `Q1.2`):**
  - **Variante A (base actual):** `https://preview.energiaydivinidad.com` (`origin/preview`, commit `4dea6f28`, `dpl_BRvtb1aobhH5Fv55uS3wP9ygC14M`).
  - **Variante B (H1.2 — accesos breves a Formación y Recursos):**
    - Rama aislada: `origin/feat/auditoria-v2-h1-experimento`, commit **`43a77e3d`** (`tests/home-h1-experiment.test.mjs` + `npm run test:preview` **466/466 PASS**).
    - Despliegue Vercel Preview aislado: **`dpl_GTzzx8XKwZ7NhaMjcjaWLezoNu15`** (**Ready**).
    - Alias de rama: `https://energia-y-divinidad-git-fea-5581a1-aleyda-paola-vargas-projects.vercel.app` (URL inmutable: `https://energia-y-divinidad-cyfl616b9-aleyda-paola-vargas-projects.vercel.app`).
    - Build log verificado: `Branch: feat/auditoria-v2-h1-experimento, Commit: 43a77e3`, `22 migrations found`, `No pending migrations to apply.`, `Build Completed`.
    - **QA en vivo Variante B — Móvil `375 × 667` (`overflowX: false`, `scrollWidth: 360`):** CTA `Reservar sesión personal` intacto en `y = 540–584 px` (`44 px`); bloque «¿Cómo quieres comenzar?» intacto en `y = 676 px`; fila «Accesos rápidos a formación y recursos» en pila limpia (`328px`) con 6 enlaces distintos de `44 px` (`/sesiones`, `/membresia`, `/academia`, `/productos`, WhatsApp, `/eventos`); `<MeditationSignup />` conservado en `y = 1748 px`; cero ofertas privadas expuestas.
    - **QA en vivo Variante B — Escritorio `1280 × 800` (`overflowX: false`, `scrollWidth: 1265`):** CTA reserva intacto en `y = 555–611 px` (`56 px`); bloque orientación intacto en `y = 826 px`; fila de accesos rápidos en 2 columnas equilibradas (`504px 504px`); `<MeditationSignup />` en `y = 1440 px`.

---

## 5. Integración, pruebas y paquete de decisión para Producción (`Q1–Q3`)

### Comprobaciones automatizadas en el candidato `4dea6f28` (y `43a77e3d` aislado)
- `npm run test:preview`: **465/465 PASS** en `4dea6f28` (**466/466 PASS** en la rama aislada `43a77e3d`).
- Suites específicas exigidas por el plan (todas en verde, **65/65 PASS**): `course-catalog-agreements`, `course-private-catalog`, `membership-flow`, `membership-billing`, `digital-products`, `catalog-presentation`, `testimonials`, `membership-plans-timeout`, `membership-pricing-ui`, `academia-course-prices`, `cart-discount`.
- `npm run typecheck`: **PASS** (`tsc --noEmit`).
- `eslint` y `prettier --check` sobre todos los archivos modificados/creados: **PASS (0 errores)**. *(El comando global `npm run lint` falla únicamente en archivos previos no tocados: `QuizPageClient.tsx` y `AdminPerksManager.tsx`).*
- **Nota de zoom 200 % (`Q2.1`):** al forzar `font-size: 200%` en raíz a `375 px` en portada se detectó desborde horizontal (`zoom200Overflow: true`), causado por tipografías display/ancho fijo preexistentes del hero; no impide la operación normal a `375 px` (`overflowX: false`), y queda registrado como mejora futura fuera del alcance crítico.

### Paquete de decisión para promoción a Producción (`Q3.2` y `Q3.3`)
- **Candidato estable en Preview (excluye H1.2 conforme a `Q1.2`):**
  - Commit exacto: **`4dea6f287cb5d0bb2861b7c8e225e0ece0dfb96d`**
  - Despliegue Preview verificado: **`dpl_BRvtb1aobhH5Fv55uS3wP9ygC14M`** (`https://preview.energiaydivinidad.com`)
  - Base actual en Production (intacta): **`11f6d6872cf27c65430f2115779b24e29e8ed466`** (`dpl_62q8eSYqZ5giup3maGcz8vyLaSbe`)
- **Contenido del candidato `4dea6f28`:**
  - `T2–T3` + `T1.3`: retirada de `FALLBACK_TESTIMONIALS`, estado vacío/error neutro, invalidación de tag `testimonials` + `/` y `/testimonios`, señal sin PII y `TestimonialCard` compartido accesible.
  - `M2` + `M1.2–M1.4`: timeout configurable de 10 s y recuperación con reintento en `/membresia`, resumen comparativo en 2 columnas antes de beneficios largos, cálculo exacto de ahorro anual y botones accesibles por plan.
  - `C3.3` (espaciado): corrección de frases unidas en `DigitalProductCheckout.tsx`.
- **Migraciones de base de datos:** **0 migraciones** (cambio 100 % de capa de aplicación/UI).
- **Riesgos y limitaciones pendientes:**
  1. **T3.2 en vivo** en Sanity Studio Preview requiere 1 sesión humana autenticada para probar el ciclo publicar→retirar en el webhook real.
  2. La errata **«Escencia»** en el primer beneficio del plan *Divinidad* vive en Sanity Studio de Producción (`https://www.energiaydivinidad.com/studio/structure/membershipTier`), no en el código.
  3. **C1.2 / C2.2–C4.4**, **A3.1**, **M1.1** y **T1.2** esperan las respuestas editoriales de Aleyda.
- **Plan de reversión inmediata (`Q3.2`):** en caso de cualquier incidencia tras aprobar y publicar en `main`, revertir a `11f6d6872cf27c65430f2115779b24e29e8ed466` (o hacer instant rollback en Vercel al despliegue `dpl_62q8eSYqZ5giup3maGcz8vyLaSbe`) sin tocar datos ni migraciones.
- **Regla de autorización:** no se ejecuta merge, push ni despliegue a `main`/Production sin la aprobación explícita de Xavier para el commit `4dea6f28`.
