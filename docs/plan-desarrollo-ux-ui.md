# Plan de desarrollo UX/UI de Energía y Divinidad

**Fecha de apertura** 30/11/2026 · **Estado general** En curso

**Objetivo** Facilitar que una persona elija entre sesión y membresía, entienda el precio y el siguiente paso antes de avanzar, y navegue desde el móvil o con teclado. El alcance parte de la auditoría de la web pública. Este documento es el registro de ejecución y aceptación. El [prompt de ejecución](prompt-ejecucion-ux-ui.md) indica cómo retomarlo.

## Base y punto seguro

- **Git remoto comprobado el 30/11/2026.** `preview` y `main` apuntaban a `ad79d78376fb925f530adc943f3145613223b1f4` en `aleydapaola/energia-y-divinidad`. La igualdad de ramas describe Git. La versión servida por Production debe comprobarse por su propio alias si llega a plantearse una publicación.
- **Preview comprobado el 30/11/2026.** El alias de Preview resolvía al despliegue `dpl_DY8VeVZtXEwQrGEDX27Y9uKtRzSh`, Ready, en el proyecto `energia-y-divinidad` del equipo `aleyda-paola-vargas-projects`. La consulta por rama y SHA devolvió la misma URL técnica. [Alias de Preview](https://preview.energiaydivinidad.com) · [Despliegue](https://energia-y-divinidad-8l85agc3c-aleyda-paola-vargas-projects.vercel.app)
- **Checkout original.** Rama `preview` en `75edba4c5d5eb3387be59803535c339890a6206e`, 61 commits detrás, con cambios y archivos sin seguimiento. El trabajo de desarrollo parte del checkout limpio del [flujo de publicación](FLUJO_PUBLICACION_2026-11-11.md) o de una copia limpia del mismo repositorio desde el Preview revalidado. Conserva íntegra la copia original.
- **Snapshot Git.** Etiqueta anotada local `snapshot/preview-antes-ux-ui-2026-11-30` verificada en el checkout original y en la copia limpia. Apunta al commit base de Preview. Si se decide retirar los cambios después de desplegarlos, revertir los commits UX/UI en Preview con commits nuevos y verificar el despliegue resultante.
- **Alcance técnico.** Reutiliza componentes, tokens visuales y lógica de precios, disponibilidad y compra. Mantén las políticas aprobadas, incluido el consentimiento y el funcionamiento del regalo de la newsletter. Todo desarrollo y QA con efectos se realiza en Preview o con datos simulados. Los cambios en Production necesitan aprobación explícita de Xavier para el SHA concreto.

## Tablero de control

Actualiza la fila en cada sesión y las casillas de aceptación conforme se comprueben. Estados válidos: **Pendiente**, **En curso**, **Bloqueada**, **Lista para QA**, **Verificada en Preview** y **Cerrada con evidencia**. Usa el último estado si la revalidación descarta un problema o confirma que ya está resuelto, con prueba y motivo. Si una tarea mezcla trabajo técnico y una decisión comercial, registra ambos por separado para poder avanzar.

| ID | Prioridad | Entrega | Dependencia | Estado | Evidencia o siguiente acción |
| --- | --- | --- | --- | --- | --- |
| UX-00 | Base | Checkout limpio y línea base | Acceso al Preview verificado | Cerrada con evidencia | Verificados Git, Vercel y línea base de navegador a 375×667. La guarda local bloqueó Next/build por falta de conexión autorizada en la copia limpia. |
| UX-01 | Alta | Restaurar acceso a Guías Prácticas | Confirmar destino vigente | Lista para QA | Retirados los tres enlaces de tarjetas que devolvían 404; queda el acceso al listado de Academia. |
| UX-02 | Alta | Planes y estados de membresía claros | Datos de prueba para planes activos, vacío y error | Lista para QA | Preview base sí cargaba tres planes de prueba. Preparados estados, selector y entrada directa sin plan. |
| UX-03 | Alta | Confirmar el precio de «Volver a ti» | Confirmación comercial si el precio observado sigue vigente o se desconoce el correcto | Bloqueada | Catálogo y resumen públicos coinciden en 1 COP. La proyección usa precio de ficha o valor legacy sin conversión. Falta confirmación de Aleyda. |
| UX-04 | Alta | Reserva con información antes del calendario | Lógica existente de precios y zona horaria | Lista para QA | Precio canónico antes de agenda; disponibilidad sin horarios de ejemplo, resumen con zona. |
| UX-05 | Alta | Mensajes de pago y confirmación acordes al estado | Verificar métodos vigentes y comportamiento real en pruebas | Lista para QA | Descripciones de pago y correo revisadas; quedan los recorridos UI simulados. |
| UX-06 | Media | Elección de servicio visible antes en portada | Destinos de reserva y membresía revisados en UX-02 y UX-04 | Lista para QA | Comparación compacta debajo de cabecera, meditación conservada. |
| UX-07 | Media | Navegación común accesible | Se puede ejecutar en paralelo lógico con las páginas | Lista para QA | Salto, regiones principales, Escape y tamaño táctil implementados. |
| UX-08 | Media | Catálogo claro por modalidad de entrega | Datos fiables en el catálogo; precio UX-03 separado | Lista para QA | Modalidad de archivos confirmada por metadatos. Las fichas sin modalidad explícita conservan su descripción editorial. |
| UX-09 | Media | Textos de sesiones y grabación coherentes | UX-04 y política aprobada | Lista para QA | Grabación con autorización y ortografía corregidas, también en Contacto. |
| UX-10 | Cierre | QA integral y entrega de candidato | Tareas aplicables integradas, bloqueos documentados | En curso | Pruebas estáticas y candidato Preview en preparación. |

## Fichas de desarrollo y criterios de aceptación

### UX-00 · Revalidar en Preview

**Ejecución.** Lee `AGENTS.md`, la cabecera de `AUTONOMY_STATUS.md` y el flujo vigente. Comprueba estado local, remoto, equipo, proyecto, rama, SHA y despliegue. Prepara una copia limpia según ese flujo. Contrasta portada, sesiones, membresía, productos y navegación móvil. Guarda para cada hallazgo la ruta, entorno, viewport, pasos y resultado.

- [x] Base de trabajo y despliegue coinciden con los metadatos verificados; quedan anotados SHA y URL.
- [x] Cada hallazgo queda reproducido, descartado con evidencia o marcado como pendiente de una comprobación concreta.
- [ ] Antes de arrancar Next.js, Prisma, Studio o scripts con posibles efectos, pasa `npm run local:check` si está disponible y verifica los servicios de prueba que usará el recorrido.

### UX-01 · Guías Prácticas

**Evidencia.** «Más información» en la tarjeta de Guías Prácticas enlazaba a una ruta que devolvió 404. [Portada](https://www.energiaydivinidad.com/) · [Destino observado](https://www.energiaydivinidad.com/academia/guias-practicas)

**Ejecución.** Revisa `app/page.tsx`, las rutas `app/academia` y el catálogo de prueba. Si hay una ficha equivalente vigente, enlázala. Si el destino es el listado de Academia, usa una etiqueta que indique ese alcance. Si no existe una página útil, retira el enlace hasta que exista un destino válido.

- [ ] Desde la tarjeta se llega al contenido que describe la etiqueta, sin 404, o se ha retirado el enlace sin destino.
- [ ] Se verifican las demás llamadas a la acción del mismo bloque a 375 px y escritorio.

### UX-02 · Membresía y elección de plan

**Evidencia.** La revisión pública observó la sección sin tarjetas, precios ni explicación visible, y un CTA genérico que abría el checkout. El código de la base ya tenía una rama de estado vacío. Comprueba si el problema es de carga, de respuesta de la API, de elegibilidad o del CTA genérico. [Membresía](https://www.energiaydivinidad.com/membresia)

**Ejecución.** Revisa `app/membresia/page.tsx`, `components/membership/pricing-section.tsx`, la API existente de planes y `app/membresia/checkout/page.tsx`. Distingue carga, planes elegibles, cero planes y error recuperable. Con planes, lleva al selector y de ahí al checkout del plan elegido. Con cero planes, informa y ofrece una salida válida; con error, permite reintentar. Conserva el flujo existente de miembros que cambian de plan y la recuperación de autorizaciones pendientes.

- [ ] Con planes elegibles se muestran beneficios, importe, moneda, periodicidad y una acción asociada a cada plan.
- [ ] La carga se comunica; el vacío se diferencia del error. Se prueba el reintento sin reiniciar la página completa.
- [ ] La llamada a la acción general no abre un checkout sin plan válido. Se comprueban visitante, miembro existente y acceso directo al checkout sin parámetros válidos con datos simulados.

### UX-03 · Precio del programa anual

**Evidencia.** «Volver a ti – Un año de sanación y transformación» mostraba **1 COP** durante la auditoría. El precio correcto no está confirmado. [Productos](https://www.energiaydivinidad.com/productos)

**Ejecución.** Compara en lectura el catálogo y la ficha y revisa `app/productos/page.tsx`, la ficha dinámica y `lib/digital-products/catalog`. Determina si el valor procede del contenido, una conversión de unidades, un fallback o un formato de presentación. Usa un valor sintético equivalente para reproducir en Preview si hace falta y compara el resumen de compra simulado. Si el precio es una decisión comercial, registra el bloqueo con el valor observado, las rutas afectadas y la pregunta concreta para Xavier. Si el problema es técnico y el precio fuente autorizado está definido, corrige la transformación reutilizando la lógica existente.

- [ ] Diagnóstico documentado y consistencia comprobada entre catálogo, ficha y resumen para las monedas y métodos aplicables.
- [ ] Importe y origen validados o decisión comercial registrada como bloqueo. No se inventan cifras ni se cambia contenido de Production.

### UX-04 · Reserva móvil y resumen de cita

**Evidencia.** A 375 px, la agenda quedaba por delante de los detalles en pantalla y el orden del documento era distinto. La extracción mostraba horas junto a la indicación de seleccionar una fecha. Hay que comprobar qué representa ese estado al interactuar. [Sesiones](https://www.energiaydivinidad.com/sesiones)

**Ejecución.** Revisa `app/sesiones/SesionesPageClient.tsx`, `components/booking/booking-calendar.tsx`, `components/sesiones/SessionBookingSection.tsx` y los flujos existentes de precio y zona horaria. Presenta duración, modalidad y precios disponibles antes de las fechas. Tras elegir horario, resume fecha, hora local, zona explícita, precio y moneda cuando ya estén determinados. Si se determinan en un paso posterior, muéstralos antes del compromiso de pago con los datos canónicos. Conserva la selección válida entre estados y aplica el comportamiento existente cuando la disponibilidad cambia.

- [ ] En móvil y escritorio, el orden visual y de lectura sitúa los datos esenciales antes de la agenda.
- [ ] Sin fecha elegida se distingue la guía de uso de los horarios reservables. Se comprueban carga, día sin cupos, selección válida y pérdida de disponibilidad con datos simulados.
- [ ] Fecha, hora y zona coinciden entre calendario y resumen. Se comprueban Colombia y España en fechas de invierno y verano, formato 12/24 h y navegación de meses.
- [ ] El importe mostrado coincide con la opción seleccionada. Se comprueba la regresión de reserva estándar y de créditos o pack si comparten el componente modificado.

### UX-05 · Confirmación de pago y reserva

**Evidencia.** La página anunciaba confirmación inmediata. Su aplicabilidad depende de los métodos y estados actuales. [Sesiones](https://www.energiaydivinidad.com/sesiones)

**Ejecución.** Revisa la sección «Cómo funciona», el checkout de sesión y sus estados reales en la base revalidada. Distingue pago confirmado, pendiente de verificación y fallo. Indica en cada estado si la cita está confirmada, qué debe hacer la persona y en qué momento se envía el enlace de videollamada, de acuerdo con el comportamiento acreditado.

- [ ] Los mensajes de cada método vigente coinciden con las transiciones verificadas en sandbox o simulación. Se cubren éxito, pendiente y error cuando correspondan.
- [ ] Un estado pendiente no anuncia una cita confirmada ni un correo enviado antes de tiempo. Se conservan los accesos existentes para retomar y consultar reservas.
- [ ] El cambio conserva la lógica de pagos y los métodos habilitados. Las pruebas no efectúan cobros, autorizaciones ni envíos reales.

### UX-06 · Prioridad de las acciones en portada

**Evidencia.** Las llamadas a la acción se distinguen por jerarquía visual. En la auditoría móvil, la comparación «¿Cómo quieres comenzar?» aparecía tras unas seis pantallas y el bloque de meditación estaba antes de ella. [Portada](https://www.energiaydivinidad.com/)

**Ejecución.** En `app/page.tsx`, compacta la frase de apertura y sitúa justo después de la cabecera una comparación breve de sesión puntual y acompañamiento continuo. Reutiliza el bloque existente o su contenido para evitar duplicar la misma decisión. Conserva el acceso superior a la meditación y permite localizar el formulario, manteniendo campos, consentimiento y flujo del regalo.

- [ ] A 375×667, el CTA de reserva queda visible en la primera pantalla y la comparación es el primer bloque de decisión tras la cabecera.
- [ ] A 375 px y en escritorio, las opciones tienen etiquetas y destinos inequívocos. Se conservan los accesos a la meditación, newsletter, testimonios y Academia.
- [ ] El formulario sigue siendo usable en móvil. Se comprueban etiquetas, consentimiento desmarcado y estados mediante simulación si se toca su integración.

### UX-07 · Accesibilidad de la navegación común

**Evidencia.** En móvil se midieron objetivos de 24 px en «Acceder» y WhatsApp; el carrito medía 40 px. Escape no cerró el menú probado y varias rutas carecían de `main`. [Portada](https://www.energiaydivinidad.com/) · [Sesiones](https://www.energiaydivinidad.com/sesiones) · [Contacto](https://www.energiaydivinidad.com/contacto)

**Ejecución.** Revisa `components/layout/Header.tsx` y las páginas públicas afectadas. Incorpora un enlace de salto visible al recibir foco y un destino principal único por página. Mantén nombres accesibles y el estado expandido del botón, cierra el menú con Escape y devuelve el foco al activador. Amplía el área interactiva de los controles señalados. En páginas con un `main` existente, reutilízalo como destino.

- [ ] En inicio, sesiones, membresía, contacto y productos hay un solo `main` utilizable y el enlace de salto mueve el foco al contenido.
- [ ] Tab y Mayús+Tab recorren elementos en orden; el foco es visible. Abrir, cerrar con Escape, cambiar de página y volver a abrir funciona con teclado. Los enlaces ocultos quedan fuera del recorrido.
- [ ] Los controles móviles modificados ofrecen al menos 44×44 px de área interactiva. No aparecen recortes, solapamientos ni desplazamiento horizontal a 375 px.
- [ ] Se revisa el contraste de los controles o textos cuyo estilo cambie y se registra qué pruebas de accesibilidad se ejecutaron.

### UX-08 · Modalidad de entrega en el catálogo

**Evidencia.** El catálogo describe descargas y también lista mentorías, paquetes de consultas y acompañamiento anual. [Productos](https://www.energiaydivinidad.com/productos)

**Ejecución.** Revisa las tarjetas y la ficha de producto. Utiliza la información fiable ya disponible para identificar descargable, contenido en línea o acompañamiento. Si el modelo no permite determinar la modalidad, ajusta la introducción general y registra los productos que requieren confirmación editorial. Conserva precios, derechos de acceso, carrito y comportamiento de productos gratuitos.

- [ ] Para los productos con modalidad confirmada, tarjeta y ficha indican qué se entrega y cómo se accede. Las fichas sin datos fiables evitan promesas de descarga.
- [ ] Se prueban con datos sintéticos un descargable de pago, un recurso gratuito en línea y un acompañamiento. Las rutas de ficha y carrito siguen funcionando.

### UX-09 · Textos de sesiones y grabación

**Ejecución.** En portada, detalles y FAQ, expresa que la grabación está sujeta a autorización cuando se mencione. Corrige tildes y signos de interrogación en los textos públicos de sesiones, incluidos «¿Qué puedes esperar?», «Duración» y «Agenda tu sesión». [Portada](https://www.energiaydivinidad.com/) · [Sesiones](https://www.energiaydivinidad.com/sesiones)

- [ ] La promesa de grabación coincide en portada, ficha y FAQ; se mantiene el texto aprobado de cancelación y reprogramación.
- [ ] Se revisa el texto final a 375 px, incluidas etiquetas o títulos que puedan partirse.

## UX-10 · QA, entrega y seguimiento

Ejecuta los casos de cada ficha **primero a 375×667**, después a 375×812 para pantallas largas cuando aporte evidencia y por último a **1440×900**. Usa un navegador aislado. Reutiliza comprobaciones ya acreditadas cuando el árbol y el recorrido sean los mismos. Separa en el registro pruebas simuladas, pruebas locales, pruebas del despliegue de Preview y observaciones de la web pública.

| Caso | Recorrido | Resultado exigido | Estado inicial |
| --- | --- | --- | --- |
| QA-01 | Inicio → sesión, membresía, meditación y Guías Prácticas | Orden comercial claro y destinos correctos | Pendiente |
| QA-02 | Membresía con planes, sin planes, carga y error | CTA y estado coherentes; cambio de plan preservado | Pendiente |
| QA-03 | Productos → ficha → resumen simulado | Modalidad y precio consistentes; precio anual resuelto o bloqueo registrado | Pendiente |
| QA-04 | Sesiones → selección → resumen | Duración, moneda y zona correctas; gestión de ausencia de cupos | Pendiente |
| QA-05 | Checkout simulado por método aplicable | Mensajes de confirmación, pendiente o fallo correctos | Pendiente |
| QA-06 | Teclado y controles táctiles comunes | Salto al contenido, foco visible, Escape, objetivos táctiles y layout sin desborde | Pendiente |
| QA-07 | Contacto, newsletter y carrito afectados por componentes comunes | Formularios, consentimiento y navegación preservados | Pendiente |

- [ ] Ejecutar scripts vigentes según el diff. La base consultada incluye `npm run test:preview`, `npm run typecheck`, `npm run lint`, `npm run format:check` y `npm run build`. Comprobar entorno antes del build. Documentar errores previos con evidencia y resultados de alcance.
- [ ] Revisar el diff y preparar un commit acotado según el flujo Preview. Verificar el despliegue Ready del mismo SHA y completar la matriz aplicable. Si la configuración bloquea el despliegue o QA, registrar pruebas independientes completadas y el paso exacto pendiente.
- [ ] Actualizar tablero, casillas, registro y `AUTONOMY_STATUS.md`. Para cada pendiente, indicar la siguiente acción y su responsable cuando dependa de otra persona.
- [ ] Entregar SHA completo, URL de Preview, pruebas por entorno, limitaciones y riesgos pendientes. Esperar la aprobación explícita de Xavier antes de cualquier operación en `main` o Production.

### Registro de ejecución

Usa una fila por sesión o cambio de estado. Indica ruta, viewport y resultado en la evidencia, o enlaza a la prueba correspondiente. Guarda solo capturas y datos de prueba que se puedan compartir.

| Fecha | ID | Estado | Rama y SHA | Entorno y evidencia | Bloqueo o siguiente paso |
| --- | --- | --- | --- | --- | --- |
| 30/11/2026 | Plan | Pendiente de ejecución | `preview` remoto · `ad79d78376fb925f530adc943f3145613223b1f4` | Git remoto y Preview Ready contrastados. La auditoría pública antecede a la implementación. | Revalidar y abrir UX-00 en checkout limpio. |
| 30/11/2026 | UX-00 a UX-10 | Base verificada, cambios preparados | `preview` · base `ad79d78376fb925f530adc943f3145613223b1f4` | Preview base a 375×667. Tres rutas ficticias de Academia devolvieron 404, portada con CTA en y≈632 y comparación en y≈4731, y agenda de sesiones antes de los datos. | Ejecutar QA de candidato. UX-03 depende de Aleyda. |
