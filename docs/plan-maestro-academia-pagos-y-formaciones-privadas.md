# Plan maestro de Academia · pagos personalizados y formaciones privadas

## Alcance y punto de control · 30/11/2026

Acordar importes y calendarios por alumno y curso, conservar su historial y controlar su acceso por separado. Publicar cursos privados en Sanity, invitar a alumnos identificados y matricularlos mediante la misma Academia que los cursos públicos. Implementación aprobada inicialmente por Xavier el 30/11/2026. Producción requiere otra aprobación del SHA concreto.

Rama local preview en 75edba4c, 64 commits por detrás y con cambios previos, incluido AUTONOMY_STATUS.md. El remoto del repositorio aleyda­paola/energia-y-divinidad devuelve preview en 0788bebe724887159389d0b131b633aeb24e48db. Vercel inspect confirmó alias preview.energiaydivinidad.com, equipo aleyda-paola-vargas-projects, proyecto energia-y-divinidad, target Preview, Ready y dpl_6mXJc38SyjCRKYMHZCcdvBpkUspq. El registro de continuidad vincula ese despliegue al SHA; la salida de inspect no muestra el SHA. Contrastar directamente sus metadatos Git antes de editar código. Preparar una rama en checkout limpio desde la base revalidada, preservando el checkout original. El plan se guarda en docs/ siguiendo los planes vigentes.

Verificación hasta aquí: lectura de Git y del árbol remoto local, ls-remote e inspección del despliegue. Sin pruebas funcionales, escrituras de servicios, migraciones ni pagos. Siguiente tarea tras aprobación: F0.2.1, verificar origen Git del despliegue y entorno aislado. Actualizar este documento y AUTONOMY_STATUS.md en cada hito, con SHA, pruebas ejecutadas, resultado, bloqueos y siguiente subtarea. Estados: Pendiente, En ejecución, Completada y verificada, Bloqueada. Los subpasos heredan el estado de su tarea hasta registrar avances.

## F0 · Análisis y diseño conjunto

### F0.1 · Inventario y diseño inicial — Completada y verificada

Objetivo: identificar reutilización y conflictos en el SHA examinado. Dependencias: ninguna. Componentes: Prisma/Neon, Sanity, autenticación, Academia, checkout, admin, comunicaciones y tests.

- F0.1.1 Inventariar cuotas: InstallmentPlan, Installment, InstallmentOfferConfig y Order ya existen. lib/services/installments.ts y lib/checkout/installments.ts conectan con PayPal, Bre-B, liquidación, sincronización de vencidos y admin. /admin/installments y /mi-cuenta/cuotas son puntos de entrada existentes. El flujo actual configura ofertas por producto, crea el plan al primer pago y modifica la vigencia del entitlement según el calendario; tests/payment-installments.test.mjs cubre partes del ciclo y el enlace al entitlement.
- F0.1.2 Inventariar acceso y contenido: curso, módulo, lección, recursos y quiz se gestionan en Sanity; canAccessCourse resuelve entitlement, membresía y gratuidad. /admin/courses ya concede y revoca entitlements; esa revocación por sí sola permite que operen otros permisos. getUserCourses filtra revocados. CourseProgress, LessonProgress, quizzes y certificados se preservarán. Auth.js y las comprobaciones admin existentes serán los puntos de integración; verificar emailVerified y cuenta activa al matricular. sanity/lib/queries.ts proyecta cursos y lecciones; portada, catálogo, detalle y respuestas por ID requieren revisión. El cliente compartido usa dataset público en configuración cliente y CDN en builds; comprobar visibilidad real del dataset y activos.
- F0.1.3 Proponer dos extensiones del modelo compartido: modalidad de plan asignado que usa cuotas, órdenes y liquidación existentes con política de acceso independiente; autorización/matrícula duradera por alumno y curso donde sea necesaria para invitación, suspensión o acuerdos. Los accesos históricos conservan su resolución sin una migración masiva de alumnos. Sanity conserva un único tipo course con visibilidad. Las invitaciones residen en Neon.

Aceptación y comprobación: confirmar en código los modelos, servicios, consultas, entradas y pruebas citados y documentar las incompatibilidades observadas. Comprobado mediante git show y git grep. La revisión de entornos y el recorrido detallado de bordes se hacen en F0.2.

### F0.2 · Cerrar contratos y entorno — En ejecución

Objetivo: fijar invariantes y condiciones de despliegue. Dependencia: F0.1 y aprobación. Componentes: Git/Vercel, Neon, Sanity, Auth.js, checkout, conciliación y comunicaciones.

- F0.2.1 Contrastar SHA, branch, alias, repositorio, proyecto y equipo del despliegue. Crear base limpia de Preview. Verificar entorno efectivo y npm run local:check si existe antes de arrancar servicios. Confirmar Neon, Sanity, email, calendario y pagos aislados y migraciones aplicadas.
- F0.2.2 Trazar creación/confirmación de órdenes, captura y webhook PayPal, validación manual Bre-B, cancelación, reintentos y tareas programadas. Identificar bloqueo transaccional compartido y reconciliación de intentos ambiguos. Mapear remitentes, recordatorios, audiencias y pruebas existentes. Verificar moneda, unidad menor y precisión admitidas por método.
- F0.2.3 Inventariar superficies de lectura y compra, incluidos datos hidratados, metadatos, búsqueda, feeds, sitemap si existe, APIs, GROQ directo, GROQ con referencias, activos CDN, páginas de academia, quizzes, recursos, certificados, cachés y revalidación. Comprobar si un dataset privado con cliente servidor es viable para el sitio y Studio. Para archivos confidenciales exigir entrega con autorización o almacenamiento privado; las URL públicas de Sanity no quedan protegidas por GROQ. Si la separación no es viable con la configuración existente, registrar el bloqueo y resolver antes de admitir contenido privado.

Aceptación y pruebas: matriz de rutas, consultas, métodos, eventos y datos por entorno con evidencias de lectura; diseño de bloqueo, migración aditiva y compatibilidad de rollback. Decisiones propuestas para aprobación: primer pago confirmado habilita acceso al acuerdo salvo concesión o suspensión administrativa; fecha local de negocio explícita y vencimiento al cierre del día; invitaciones individuales de un solo uso, siete días por defecto, revocables hasta canje; cambio a privado conserva matrículas existentes y restringe nuevos accesos por gratuidad o membresía general; los importes pactados no siguen la regla de recargo de las ofertas estándar. Conservar políticas y recuperación histórica de cuotas estándar. Validar si existe una política aprobada distinta antes de aplicar estos valores.

## F1 · Planes personalizados

### F1.1 · Modelo y operaciones de acuerdos — En ejecución

Objetivo: persistir acuerdo, saldo e historial por alumno y curso. Dependencia: F0.2. Componentes: Prisma, InstallmentPlan/Installment, Order, AuditLog, Neon.

- F1.1.1 Migración aditiva con discriminador para planes asignados, unicidad del acuerdo vigente por alumno/curso y control de versión o exclusión equivalente. Mantener defaults compatibles. Reutilizar importe y fecha por cuota, prescindir del importe uniforme al calcular acuerdos y conservar una referencia estable entre orden, cuota y plan.
- F1.1.2 Crear y renegociar en transacción. Validar filas positivas, fechas y currency permitidas, enteros en unidades menores o Decimal, límites de columna, total igual a suma y remanente igual a total menos pagado. Mantener filas pagadas intactas. Conservar las pendientes sustituidas como historial y auditar actor, fecha, versiones anterior y nueva.
- F1.1.3 Serializar edición, reserva y liquidación por plan; rechazar ediciones con órdenes que aún puedan cobrar o quedar confirmadas. Permitir renegociación tras cancelar o reconciliar de manera verificable.

Aceptación y pruebas: cuatro ejemplos del encargo y dos acuerdos distintos para el mismo curso; exactitud de USD/COP y límites de precisión; modificación parcial, auditoría, rechazo de totales incoherentes, planes duplicados y carreras de edición. Validar migración con fixtures históricos en base aislada y probar compatibilidad con el código previo.

### F1.2 · Cobro y confirmación — En ejecución

Objetivo: procesar cada cuota una sola vez. Dependencias: F1.1. Componentes: checkout, Order, PayPal, Bre-B, webhooks, admin de cuotas, recordatorios.

- F1.2.1 Extender checkout de cuota existente con precio, moneda, titularidad y cuota vigente calculados en servidor. Acuerdo en la moneda aceptada por el método; mostrar los métodos compatibles. Reservar un solo intento activo, persistir identificador idempotente antes de llamar al proveedor y reutilizarlo en reintentos.
- F1.2.2 Converger captura, webhook y confirmación manual en liquidación transaccional. Verificar referencia, importe, moneda, estado y método; admitir repetición sin segunda captura ni segundo asiento. Mantener Bre-B pendiente hasta conciliación autorizada. Liberar intentos solo si ya no pueden liquidarse; conservar referencias e historial, y escalar discrepancias para conciliación.
- F1.2.3 Actualizar saldo, estados y recordatorios existentes con deduplicación y sin efectos de acceso en acuerdos asignados. Revisar cancelación del alumno para que no extinga el acuerdo por un flujo heredado ni altere pagos confirmados.

Aceptación y pruebas: creación doble, reintento tras timeout, captura/webhook concurrentes, notificación manipulada, confirmación manual repetida, cancelado, fallido, pendiente, éxito tardío y edición en curso. Mantener regresiones de ofertas estándar, otros cobros y carrito digital.

### F1.3 · Permisos y pantallas — En ejecución

Objetivo: operar acuerdos y matrículas desde el panel y pagar desde la cuenta. Dependencias: F1.1–F1.2. Componentes: /admin/courses, /admin/installments, /mi-cuenta/cuotas, Academia, canAccessCourse, progreso, AuditLog.

- F1.3.1 Aplicar suspensión por alumno/curso antes de entitlement, membresía o gratuidad; al restaurar, recuperar la resolución legítima previa. Mantener matrícula y fecha de inicio, acceso al estado financiero, pagos y progreso. Excluir los acuerdos de sincronizaciones que recorten acceso por morosidad.
- F1.3.2 Reutilizar selectores, listados y permiso admin; crear o editar cuotas con importe y fecha, totals, vencidos, historial y acciones de suspensión/restauración. Mostrar conflictos con cobros en curso y permitir registrar pagos mediante el flujo existente.
- F1.3.3 Mostrar exclusivamente planes propios, calendario, saldo, pagos, estados y checkout, con accesibilidad táctil y navegación desde Academia. Autorizar todas las lecturas y mutaciones en servidor.

Aceptación y pruebas: cuenta ajena rechazada, morosidad visible sin suspensión, suspensión bloquea también permisos alternativos, restauración devuelve progreso, cobros consultables con acceso suspendido. Probar primero 375 px y luego escritorio.

## F2 · Formaciones privadas

### F2.1 · Visibilidad y lecturas — En ejecución

Objetivo: proteger contenido privado en el mismo esquema de curso. Dependencia: F0.2.3; integrar sobre F1.3. Componentes: Sanity Studio, GROQ, portada, Academia, SEO, revalidación, CDN y activos.

- F2.1.1 Agregar visibilidad public/private y campo publicado independiente; tratar documentos que carecen del campo como públicos. Aplicar consultas públicas restrictivas y autorización de servidor antes de devolver proyecciones privadas. Mantener contenidos, configuración y edición del esquema compartido.
- F2.1.2 Proteger dataset y activos según F0.2.3; cubrir referencias a módulos, imágenes, previews, próximas fechas, recursos, consultas por slug o ID y respuestas serializadas. Evitar render público e indexación; respuestas privadas sin caché compartida. Invalidar todas las superficies al cambiar visibilidad y comprobar ventanas de propagación. Una URL publicada previamente puede seguir en copias externas; verificar purga bajo control del proyecto y documentar desindexación cuando proceda.
- F2.1.3 Aplicar la política común al reproductor, lecciones, progreso, quizzes, certificados y APIs. Restringir accesos gratuitos o por membresía al ámbito permitido por la matrícula privada.

Aceptación y pruebas: publicar en Studio, alternar visibilidad y consultar como anónimo, otra cuenta y alumno legítimo; comprobar cache caliente, rutas directas, GROQ sin token, metadatos y activos. Cursos existentes mantienen listados y SEO.

### F2.2 · Invitaciones y matriculación — En ejecución

Objetivo: autorizar alumnos concretos o grupos mediante invitaciones individuales. Dependencias: F2.1, F1.1–F1.3. Componentes: admin de cursos, Auth.js, Prisma, checkout y Academia.

- F2.2.1 Añadir autorización por curso y cuenta o email normalizado y verificado, token aleatorio de alta entropía con hash único persistido, caducidad, revocación y canje. Mostrar enlace al generarlo para copiarlo, sin enviar mensajes automáticamente. Evitar registro del token, referencias a terceros y redirecciones abiertas.
- F2.2.2 Comprobar identidad y vigencia en servidor tras login/alta; canje mutante solo tras confirmación del usuario, transaccional e idempotente para el titular. El canje genera autorización duradera para ver la oferta y completar matrícula; el retorno del checkout revalida orden y autorización. Aplicar la misma comprobación a todas las entradas de compra, incluida orden directa o precio cero. La matrícula activa da acceso según las reglas ordinarias o el acuerdo asignado.
- F2.2.3 Integrar generación individual y por grupo, estados, revocación de invitaciones sin usar, matrículas, progreso y planes en panel y cuenta. Reutilizar flujos y notificaciones ya aprobados con destinos de prueba.

Aceptación y pruebas: cuenta nueva y existente, email sin verificar o distinto, invitación caducada/revocada, carrera de canje y reutilización indebida, checkout fallido y reintento legítimo, una matrícula por alumno/curso. Probar curso privado gratuito, de pago único y con cuotas; comprobar paridad de contenidos, progreso y comunicaciones.

## F3 · Validación integral de Preview

### F3.1 · Entorno, migraciones e integración — En ejecución

Objetivo: validar candidato exacto en Preview aislado. Dependencias: F1–F2. Componentes: Neon, Sanity, Vercel, integraciones y suite del proyecto.

- F3.1.1 Ejecutar tipos, lint, tests unitarios e integración y build según package.json. Aplicar migraciones aditivas a fixtures y Neon Preview con protecciones verificadas. Contrastar antes/después, reejecución y compatibilidad hacia atrás.
- F3.1.2 Probar extremos de identidad, concurrencia, duplicidades, caché y cambios de visibilidad junto a pruebas de regresión de formaciones, matrícula, carrito digital, eventos, sesiones y membresías. Probar PayPal sandbox y Bre-B simulado/conciliado manualmente; capturar estados y redondeos sin enviar comunicaciones reales.
- F3.1.3 Verificar alias, SHA, equipo, repo, rama y Ready tras despliegue a Preview. Probar a 375 px antes de escritorio: navegación, campos, tablas, teclado, controles táctiles, pagos e invitaciones. Corregir y volver a ejecutar pruebas afectadas.

Aceptación y pruebas: matriz requisito → caso → resultado → evidencia, con especial atención a cada criterio F1/F2; cero ramas pendientes en los recorridos obligatorios. Registrar limitaciones verificables y mantener fase abierta si falta una prueba.

## F4 · Cierre y preparación de publicación

### F4.1 · Entrega para aprobación de Producción — Pendiente

Objetivo: entregar un candidato reproducible y un procedimiento reversible. Dependencia: F3.1. Componentes: Git, Vercel, documentación, Prisma, Sanity y guía de administración.

- F4.1.1 Revisar requisitos, diffs, estado Git, migraciones y configuración del candidato. Documentar operaciones de Aleyda, comprobaciones, riesgos y limitaciones.
- F4.1.2 Documentar secuencia de publicación: verificar respaldos y entorno, aplicar migración aditiva, comprobar compatibilidad y activar visibilidad privada cuando la protección de consultas y activos esté verificada. Ensayar orden de reversión en Preview. Con cursos privados ya publicados, una reversión a código anterior exige conservar los controles de privacidad o retirar previamente la publicación de esos cursos de forma segura. Conservar pagos y migraciones aditivas, reconciliar intentos y evitar restauraciones que borren operaciones.
- F4.1.3 Entregar SHA, URL Preview, evidencias, procedimiento y riesgos. Solicitar aprobación explícita de Xavier para ese SHA antes de cualquier cambio en main o Producción.

Aceptación y pruebas: candidato y pruebas enlazados, rollback comprobado en Preview, responsables y pasos de verificación documentados. El despliegue de Producción queda fuera de la aprobación inicial.


## Punto de control de ejecución · 30/11/2026

Aprobación inicial recibida de Xavier en esta conversación. F0.2 en ejecución. Base contrastada mediante Vercel API v13: repositorio aleydapaola/energia-y-divinidad, rama preview, SHA 0788bebe724887159389d0b131b633aeb24e48db, proyecto prj_unjgBqGNUdLMP4TtRdvBMqKgxmcV y despliegue Ready dpl_6mXJc38SyjCRKYMHZCcdvBpkUspq. La API devuelve target null para este despliegue y vercel inspect lo clasifica Preview; gitSource y alias corresponden a preview.

Checkout de implementación preparado en /private/tmp/eyd-academia-preview-20261130, rama feat/academia-acuerdos-privados, base 0788bebe. AGENTS.md vigente y plan copiados al checkout. No se ha modificado código funcional. local:check pasa en el checkout original, Next.js 15.5.28; aún falta configurar y comprobar el entorno efectivo del checkout nuevo. No copiar archivos de entorno indiscriminadamente.

Evidencias adicionales de F0.2:
- Consulta anónima agregada count de cursos al dataset preview del proyecto Sanity 81jpalr2 devuelve resultado. El dataset admite lectura anónima. Antes de publicar documentos privados hay que comprobar configuración privada y compatibilidad de lectores públicos y Studio, además de proteger activos. La consulta de diagnóstico no ha extraído contenidos.
- initiateInstallmentCheckout lee la cuota fuera de la transacción y crea Order antes de actualizar orderId sin condición de exclusión. Dos solicitudes concurrentes pueden crear órdenes diferentes. También se marca FAILED y libera orderId si el proveedor devuelve error, lo que exige distinguir fallo definitivo de resultado ambiguo.
- syncOverdueInstallments actualiza expiresAt del entitlement tras la gracia. Debe excluir la política de acceso manual de los acuerdos asignados.
- Ofertas estándar admiten de 2 a 24 cuotas con recargo obligatorio; los acuerdos personalizados deben admitir una cuota y cantidades pactadas sin heredar esa restricción.

Próximo paso exacto: completar F0.2.1 en el checkout nuevo con el perfil local autorizado y comprobación segura de servicios Preview, después trazar F0.2.2 (liquidación, callbacks y reconciliación). Completar F0.2.3 antes de la migración de privacidad. F1–F4 siguen pendientes. Pendientes todas las pruebas funcionales, migraciones y validación móvil. Actualizar ambas copias del documento en cada checkpoint hasta consolidar la rama.

## Punto de control · reanudación del 30/11/2026

F0.2 sigue en ejecución. Git remoto y alias Ready revalidados sin cambio. local:check ejecutado correctamente en el checkout nuevo mediante carga en memoria del perfil local original y comprobación de las dos protecciones antes de iniciar Next --version. No se copiaron ni imprimieron credenciales. node_modules es un enlace al checkout original para las pruebas aisladas.

Avance parcial de F1.2.1 adelantado por ser una corrección independiente necesaria en el checkout existente: initiateInstallmentCheckout reserva orderId mediante updateMany condicional dentro de la transacción que crea la orden. Comprueba pointer anterior, estado cobrable, importe, moneda, vencimiento y estado del plan; el conflicto revierte la orden y evita llamar al proveedor. Una orden pendiente sin URL de aprobación, PROCESSING o COMPLETED bloquea otro intento. Las órdenes pendientes con URL se reutilizan como antes. Falta integrar serialización de renegociación, cancelación, liquidación y reconciliación de respuestas ambiguas; este cambio no acredita idempotencia integral.

Pruebas ejecutadas: tests/installment-checkout-concurrency.test.mjs y tests/payment-installments.test.mjs, 10/10 correctas con dobles aislados. git diff --check correcto. No prueba concurrente real sobre Neon, sandbox ni navegador todavía. Typecheck intentado, falla por cliente Prisma antiguo compartido (faltan InstallmentPlan, User.deletedAt y otros modelos presentes en el esquema de esta base). No regenerar sobre node_modules compartido porque alteraría el checkout original.

Siguiente paso exacto: sustituir el enlace node_modules por instalación propia del lockfile con scripts desactivados, revisar/generar Prisma con entorno local verificado, repetir typecheck y resolver errores propios. Después completar F0.2.2–F0.2.3 y F1.1 con diseño transaccional conjunto. Ninguna fase funcional se marca completada. Cambios aún sin commit ni despliegue. El checkout de implementación es la fuente de código; ambas copias del plan reflejan este checkpoint.

## Punto de control de implementación · 30/11/2026, continuación autorizada

Rama feat/academia-acuerdos-privados en /private/tmp/eyd-academia-preview-20261130, base 0788bebe. Dependencias propias instaladas mediante npm ci --ignore-scripts; cliente Prisma generado con perfil local verificado. Typecheck y build local correctos. Build con avisos previos de jose/Edge. local:check verificado. El checkout original conserva sus cambios.

Corrección del inventario inicial: Sanity ya tenía visibility public/private; COURSES_QUERY y consultas relacionadas ya filtraban public, y quoteCatalogItem rechazaba private. Se reutilizan. Se añade autorización de servidor a la ficha y su metadata, y autorización del alumno al checkout existente.

### Estado por tarea

- F0.2.1 En ejecución. Base y Neon confirmados, perfil local validado. Vercel Preview carece de token Sanity de lectura según consulta de nombres/configuración, sin extraer secretos. Se solicitó por tarjeta segura un token aislado y no se recibió. Falta preparar acceso autenticado al dataset privado y verificar los servicios sandbox en el candidato.
- F0.2.2 En ejecución. Reserva de órdenes por comparación condicional; bloqueo transaccional por alumno/curso para acuerdos, checkout, liquidación y suspensión; clave idempotente para creación PayPal. Respuestas ambiguas conservan la reserva para conciliación. Falta la recuperación administrativa completa de esos intentos y la prueba sandbox.
- F0.2.3 Bloqueada en la configuración privada de Sanity. Dataset Preview permite consulta anónima. La documentación oficial confirma que los assets normales de un dataset son públicos incluso con dataset privado (https://www.sanity.io/docs/content-lake/manage-assets). Falta configurar almacenamiento/entrega protegida de archivos y cerrar todas las superficies; las rutas de aplicación por sí solas no acreditan privacidad completa.
- F1.1 En ejecución. Migración aditiva 20261130210000_course_agreements aplicada correctamente exclusivamente a Neon Preview. Añade discriminador/revisión de acuerdos, matrícula con suspensión e invitaciones; índice parcial de acuerdo vigente por alumno/curso. La comparación de esquema detectó además una diferencia previa en FK de campaign_attachments; la migración propia no la modifica. Prisma status muestra tres migraciones históricas en DB ausentes localmente; deploy aplicó únicamente la nueva migración. Servicio de creación y renegociación con Decimal, fechas de fin de día de Colombia, cuotas pagadas inmutables, historial y control de revisión. Faltan ampliar pruebas de migración/rollback y bordes financieros.
- F1.2 En ejecución. Cobro de cuotas y confirmación integrados con la infraestructura existente; personalizadas excluidas de vencimiento automático de acceso y de cancelación unilateral. Confirmación manual de personalizadas en transacción; pagos en curso bloquean renegociación. Falta conciliación/reintento completo y QA real de ambos métodos sandbox.
- F1.3 En ejecución. Panel de acuerdos dentro de /admin/courses/[courseId], selección de alumno, importes/fechas, saldo, historial y suspensión/restauración. Suspensión prevalece en canAccessCourse. Área del alumno añade saldo y estados, conserva checkout e historial de pagos. Falta QA autenticada completa y revisar todos los permisos alternativos/notificaciones.
- F2.1 En ejecución/Bloqueada para privacidad integral. Ficha privada y metadata protegidas, acceso por membresía restringido, catálogo reutilizado. Pendientes token/dataset privado, activos y pruebas de caché/direct API.
- F2.2 En ejecución. Invitaciones aleatorias de 32 bytes almacenadas por hash, siete días, vínculo al email verificado, revocación y canje transaccional. Panel de invitaciones, página de aceptación, autorización de compra y matrícula gratuita integradas. Pendientes QA completa de los recorridos y comunicaciones.
- F3.1 En ejecución solo en verificaciones locales y Neon Preview. F4.1 Pendiente. Ninguna fase funcional completa todavía.

### Evidencias

- Suite amplia 402/402 correcta antes de los últimos ajustes menores de estado de pago; repetir específica al cerrar candidato. Tests de cálculo incluyen los cuatro ejemplos, sumas exactas, precisión, fechas inválidas y renegociación. Tests de invitación cubren titularidad, verificación, caducidad, revocación y reutilización indebida; suspensión prevalece antes de otros permisos.
- tests/course-agreements.integration.mjs ejecutado contra Neon Preview. Verifica dos planes para un curso, liquidación idempotente, cuota pagada idéntica antes/después, renegociación, revisión obsoleta, auditoría y progreso. Fixtures transaccionales revertidas. Prueba real con dos transacciones simultáneas produce una sola orden y una llamada simulada al proveedor; solo fixtures generadas eliminadas al terminar. No cobros ni comunicaciones externas.
- UI de los componentes reales compilada con esbuild y respuestas simuladas. Navegador incognito, primero 375×812 y después 1440×900. Sin scroll horizontal, controles >=44 px, selección de alumno muestra 80 abonados/120 pendientes, suspensión cambia a restauración. Esta evidencia no sustituye QA autenticada en Vercel. Fixture temporal en /private/tmp/eyd-academia-ui-20261130, tab cerrado.
- Migración y build locales correctos, typecheck correcto antes de últimos ajustes menores. Lint dirigido sin errores, avisos de estilo documentados y en reducción. Sin publicación a Production.

### Próximos pasos exactos

Completar comprobación de tipos y pruebas del último diff; consolidar checkpoint Git. Resolver token Sanity aislado y almacenamiento privado antes de declarar cursos privados seguros. Completar conciliación de intentos PayPal ambiguos, cobertura del canje/matrícula gratuita, QA autenticada mobile first y sandbox. Preparar candidato de Preview con SHA y evidencias. Las notas previas que describían node_modules compartido y ausencia de cambios funcionales quedan sustituidas por este checkpoint.

## Actualización del candidato y procedimiento de continuidad

Se han añadido conciliación administrativa PayPal con verificación de referencia/importe/moneda y recuperación idempotente dentro de cinco horas, acceso privado en el carrito real de Academia, comprobación de pertenencia de quizzes al curso y restricción de previews de lecciones privadas/suspendidas. Se conserva la reserva ante resultados ambiguos o caducidad de la ventana idempotente; estos últimos requieren verificación en el proveedor. Fuente de retención de claves de Orders v2: https://developer.paypal.com/sdk/orders/v2/orders-create/.

La preparación de lectura Sanity acepta PREVIEW_SANITY_READ_TOKEN exclusivamente en servidor para Preview, con variable separada SANITY_API_READ_TOKEN para Production. Ninguna de ellas está configurada por esta sesión. El guard local rechaza ambas credenciales. El intento inicial de marcar los clientes compartidos server-only detectó imports de utilidades en componentes existentes; se corrigió sin trasladar credenciales al navegador. El cálculo puro de drip se extrajo a lib/course-drip.ts para que las vistas no importen los servicios de autorización. InstallmentError se conserva exportado desde installments y se define en módulo independiente para evitar dependencias de cookies en otros servicios.

### Despliegue y recuperación previstos

1. Revalidar rama, SHA, alias, equipo y proyecto de Preview. Confirmar token de lectura limitado al dataset de prueba y acceso protegido de assets antes de introducir contenido privado.
2. La migración aditiva ya está aplicada en Neon Preview. El despliegue ejecuta migrate deploy según el procedimiento existente. No regenerar ni resolver las tres migraciones históricas ausentes para esta tarea. No modificar la FK histórica de campañas detectada en el diff.
3. Ejecutar integración de acuerdos sobre fixtures, tipo/lint/build, QA autenticada a 375 px y luego escritorio, y pagos sandbox. Comprobar el candidato Ready de Vercel con el SHA exacto y los recorridos completos.
4. Antes de publicar en Production, obtener aprobación explícita del SHA y verificar recuperación de Neon y contenido Sanity con el procedimiento del proyecto. La aprobación inicial cubre Preview.
5. Ante un fallo, conservar filas, auditoría, órdenes y migración aditiva. Mientras existan suspensiones o contenido privado, volver al código anterior permitiría ignorar esas protecciones; mantener los controles de autorización y aplicar corrección hacia delante. Una reversión anterior a la adopción de estas funcionalidades puede restaurar el código previo conservando columnas/tablas nuevas. Nunca restaurar un backup financiero que descarte pagos posteriores sin conciliación.

Estado real al checkpoint: implementación y validación parciales, sin candidato final de publicación. Siguen pendientes la configuración privada y entrega de assets, QA autenticada de todos los flujos en Vercel, callbacks sandbox y la validación final de requisitos. La tarjeta segura para el token Sanity caducó sin respuesta. El próximo paso que depende del usuario es recibir/configurar ese token de prueba; las credenciales se solicitan exclusivamente mediante tarjeta segura.

## Checkpoint consolidado de código

Typecheck correcto y lint dirigido sin errores tras corregir imports. Suite amplia 406/406 correcta; integración Neon repetida con comprobación adicional de confirmación manual persistida de Bre-B, que rechaza PROCESSING sin confirmación y acepta la confirmación administrativa exacta. La prueba concurrente conserva una sola orden y una llamada simulada. Fixtures retiradas/revertidas.

El carrito de Academia valida la autorización para cursos privados antes de revelar sus títulos. Los quizzes comprueban pertenencia efectiva al curso y a la lección. El cálculo de drip mantiene su comportamiento en módulo puro reutilizado por cliente y servidor. El alumno puede pagar cada cuota pendiente de su acuerdo y ver su saldo, vencidos y estado del intento. El administrador dispone de historial y conciliación PayPal; fuera de la ventana idempotente, un intento sin identificador confirmado permanece reservado para revisión en el proveedor.

Pendientes obligatorios que impiden cerrar el plan: token de lectura Sanity exclusivo de Preview, configuración del dataset privado, implementación y verificación de entrega protegida de archivos/imágenes, pruebas autenticadas de invitación/matrícula en Vercel, callbacks sandbox con intervención humana cuando corresponda, revisión final de migración/rollback y matriz completa de aceptación. El código todavía no se ha desplegado en Vercel; la única mutación remota de infraestructura de esta ejecución es la migración aditiva en Neon Preview y las fixtures de prueba ya retiradas. No se han enviado comunicaciones ni efectuado cobros.


## Reanudación verificada · 30/11/2026

Se conserva la rama feat/academia-acuerdos-privados sobre 0788bebe y los cambios pendientes. En esta reanudación: TypeScript correcto; 23/23 pruebas específicas de acuerdos, invitaciones, autorización de quizzes, reserva concurrente, conciliación y cuotas correctas; git diff --check correcto. Son pruebas locales con dobles, no acreditan sandbox ni QA autenticada. No se han ejecutado migraciones ni desplegado cambios. Sigue pendiente el token Sanity Preview mediante tarjeta segura, entrega protegida de archivos y validación integral. Próximo paso: configurar lectura autenticada exclusivamente de prueba, verificar privacidad y continuar QA; ninguna fase adicional se marca completada.

## Checkpoint · protección de medios y checkout general

Base revalidada: rama preview remota y despliegue Ready dpl_6mXJc38SyjCRKYMHZCcdvBpkUspq siguen en 0788bebe. Implementación en feat/academia-acuerdos-privados, worktree /private/tmp/eyd-academia-preview-20261130. Primer commit de implementación: 1db2f53cebe19bfd5cc820e1ad44200b13c33ba8. El checkout original conserva sus cambios ajenos.

Cambios adicionales implementados:

- F1.1.3/F1.2.3: actualización de vencidos vuelve a leer bajo el mismo bloqueo de acuerdo; no sobrescribe acuerdos pagados/renegociados ni modifica su acceso.
- F1.2.1: el checkout general de cursos comparte bloqueo y rechaza acuerdos personalizados antes de crear órdenes. Incluye compra invitada con correo de un alumno existente. Crear un acuerdo comprueba compras/planes anteriores, incluidos pedidos invitados, para evitar dos obligaciones simultáneas. Carrito digital y compras de otros tipos conservan su circuito.
- F2.1: metadatos del reproductor genéricos, sin títulos privados. Lecciones no publicadas excluidas. Respuestas de lecciones sin caché compartida.
- F2.1.3: carga de portadas y archivos protegidos desde Studio, reutilizando Blob privado y configuración Preview existente. Endpoint de entrega autoriza alumno/curso/lección y desbloqueo, verifica documento y ruta, admite rangos de medios, nunca devuelve URL de almacenamiento. Portadas, videos, bloques de audio/imagen y recursos usan la infraestructura de cursos existente en ambas modalidades.
- F2.1: validación de Studio comprueba dataset privado y medios públicos en formación y documentos de contenido referenciados. No admite publicaciones privadas sobre el dataset público actual. Esto no es una política del Content Lake: las escrituras fuera de Studio y los assets públicos antiguos requieren comprobación y migración operativa.

Evidencia al checkpoint: suite amplia 415/415 correcta antes de los dos últimos casos de privacidad; seis pruebas de archivos/privacidad correctas después. Nuevas pruebas de checkout general y vencidos correctas. Integración Neon con fixtures revertidas/retiradas correcta; añadida cobertura de compra invitada pendiente para la siguiente ejecución. Build correcto antes del último endurecimiento de rutas y validación de dataset; comprobación final en curso. Selector de archivo real renderizado con Sanity/almacenamiento simulados: 375×812 y 1440×900, sin desbordamiento, control de 68 px. No acredita carga Blob real ni Studio autenticado.

Configuración Vercel revisada por nombres/destinos, sin extraer secretos: DATABASE_URL y BLOB_READ_WRITE_TOKEN están asignados exclusivamente a Preview, sin filtro de rama; Sanity Preview y PAYPAL_ENVIRONMENT tienen configuración específica de Preview. PREVIEW_SANITY_READ_TOKEN sigue ausente. Se ha solicitado mediante tarjeta segura. No modificar el dataset hasta disponer de lectura autenticada y verificar la transición.

Estados: F1/F2 siguen En ejecución, F0.2.3 Bloqueada por configuración privada de Sanity, F3 En ejecución (local/Neon, no QA autenticada completa), F4 Pendiente. No se marca ninguna fase completa. Los assets antiguos no se han migrado ni borrado; no introducir contenido confidencial en el dataset todavía público.

Siguiente paso exacto: terminar build/tipos/lint/pruebas del candidato actual, verificar integración Neon con la nueva protección de pedidos invitados, guardar SHA; preparar Preview aislada del candidato si pasan las comprobaciones. Con el token seguro, configurar lectura de Preview y cerrar/validar dataset, realizar carga/descarga real con dos alumnos y suspensión, invitaciones, sandbox, cachés y regresión móvil. Guía operativa: [academia-acuerdos-guia-preview.md](academia-acuerdos-guia-preview.md).

Resultado final de pruebas del checkpoint: 417/417 pruebas correctas, lint dirigido sin errores, git diff --check correcto. Integración Neon Preview correcta incluyendo rechazo de acuerdo duplicado con compra invitada pendiente; fixtures revertidas/retiradas. Typecheck correcto. La tarjeta segura ha caducado sin recibir el token; la configuración privada sigue bloqueada. Build final en curso, no atribuirlo a esta revisión hasta registrar su salida.

Revisión adicional de F0.2.3/F2.1: la verificación pública de certificados revelaba el título de la formación y el alumno. Ahora verifica visibilidad actual sin caché; para formación privada solo devuelve datos a titular activo o administrador. La verificación pública de certificados de formaciones públicas se mantiene. Dos pruebas de regresión correctas; API sin caché compartida y página no indexable. No se modifican certificados emitidos ni progreso.

Build local de medios finalizado con salida 0. La protección posterior de certificados tiene dos tests y typecheck correctos; su build definitivo se comprobará en el candidato Preview. Pendientes configuración Sanity, cargas reales, QA autenticada y sandbox. No se ha recibido credencial y no se cambia el dataset público.

Código de medios guardado en 3b9740d9. Lint final sin errores tras corregir dos símbolos ya sin uso en los archivos de certificados y la separación de imports del nuevo test. Base y cambios permanecen en la rama de trabajo, sin tocar main. Esta comprobación sustituye el estado «lint en curso» anterior.

## Candidato remoto · continuación verificable

Código subido únicamente a feat/academia-acuerdos-privados: 542d14328bbff4ee9e474c6b75db3bf5fa67187e. Vercel ha iniciado Preview dpl_GDYmJeBvqVVhuCJsZj5RH3sRen2h, URL https://energia-y-divinidad-ks4f4z2ib-aleyda-paola-vargas-projects.vercel.app. No se ha actualizado la rama preview ni su alias compartido; main/Production no se han modificado. No atribuir Ready hasta registrarlo.

Suite completa actual: 419/419 correcta. Integración Neon ampliada correcta: compra invitada pendiente bloquea nuevo acuerdo; invitación gratuita de propietario verificado, segunda aceptación sin duplicados, suspensión conservada y un único progreso/entitlement; identidad ajena, invitación revocada y caducada rechazadas. Contenidos Sanity/proveedor simulados en esta integración; persistencia y transacciones reales exclusivamente Neon Preview. Todas las fixtures revertidas/retiradas. Estas pruebas no sustituyen QA autenticada ni sandbox.

### Matriz operativa de evidencia y pendientes

| Requisito | Evidencia actual | Pendiente obligatorio |
| --- | --- | --- |
| Planes distintos, cuotas iguales/desiguales y suma exacta | course-agreements.test + integración Neon | Recorrido administrativo autenticado |
| Renegociación parcial e inmutabilidad de abonadas | Integración Neon, versión obsoleta rechazada | QA de formularios con conflictos |
| Pago idempotente y ausencia de órdenes duplicadas | Pruebas checkout/conciliación + concurrencia Neon | Captura/webhook PayPal sandbox y reintentos reales |
| Pago manual, saldos y vencimientos | Integración Bre-B simulada; pruebas monetarias/vencidos | QA administrativa de conciliación en Vercel |
| Acceso independiente, suspensión y progreso | Prioridad de suspensión, integración con invitación repetida | Suspender/restaurar en UI autenticada y verificar descarga |
| Invitaciones vinculadas a identidad y estado | Tests unitarios e integración Neon | Alta/login real, correo verificado, enlaces de candidato |
| Privacidad pública, metadatos y certificados | Guards, pruebas de archivos/certificados, validación Studio | Token/dataset privado, inspección anónima/cachés de candidato |
| Medios protegidos compartidos | Carga/stream implementados, tests de autorización y traversal | Carga real Blob, rangos, acceso cruzado, transición de assets antiguos |
| Equivalencia público/privado y compras independientes | Modelos/servicios compartidos, suite 419 | Regresión autenticada completa de candidato |
| Mobile first | Fixtures de panel y selector a 375 y escritorio | Recorridos completos reales en Preview |
| Migración y recuperación | Migración aditiva aplicada en Preview, integración correcta, guía de reversión | Ensayo final de despliegue/recuperación sin pérdida de pagos |

No se considera terminado el proyecto. El bloqueo principal requiere configurar PREVIEW_SANITY_READ_TOKEN por canal seguro y cerrar el dataset Preview con lectura autenticada comprobada. Después quedan QA real de medios, recorridos autenticados y sandbox; no basta con entregar el token para dar el plan por cerrado. La URL de candidato es distinta del alias Preview compartido: comprobar callbacks y enlaces antes del QA; no atribuir resultados del alias antiguo al nuevo código.


## Último punto de control · Preview Ready

Vercel inspect confirmó Ready para dpl_GDYmJeBvqVVhuCJsZj5RH3sRen2h, target Preview, código 542d14328bbff4ee9e474c6b75db3bf5fa67187e de feat/academia-acuerdos-privados. URL: https://energia-y-divinidad-ks4f4z2ib-aleyda-paola-vargas-projects.vercel.app. El build remoto incluye la protección de certificados y finalizó correctamente; migraciones sin pendientes. La versión funcional desplegada no cambia con el siguiente commit de documentación/tests.

Pruebas: suite 419 correcta, dos casos GROQ adicionales correctos (privados publicados fuera de catálogo/recomendaciones y portada protegida sin ruta de almacenamiento), lint dirigido sin errores, tipos correctos, integración Neon de pagos/invitaciones/concurrencia correcta y fixtures retiradas. QA móvil de componentes aislados correcta. Las peticiones anónimas al candidato devuelven 302 de protección de Vercel: no se cuentan como pruebas de aplicación ni privacidad. Servidor de fixtures detenido y pestañas de prueba cerradas.

Bloqueos y siguiente paso exacto: configurar token de lectura exclusivo de Sanity Preview por canal seguro (tarjetas sin respuesta), verificar lectura autenticada y cerrar dataset Preview; acceder al candidato mediante la autenticación autorizada de Vercel y preparar identidad de prueba. Verificar origen de callbacks/enlaces del candidato, carga y rangos Blob reales, dos alumnos, suspensión/restauración, invitaciones y pagos sandbox. Completar matriz y ensayo de recuperación antes de F4. Ninguna fase funcional se marca completa y no existe autorización para Production. No se han migrado ni borrado assets públicos antiguos.


## Restricción de coste e inventario de Sanity

Xavier descarta contratar planes de pago adicionales y autoriza inspeccionar el proyecto other. Consulta autenticada de solo lectura: cuokjftc (other), creado 14/01/2026, activo, un miembro, organización oZng41voh; único dataset production, público, cero documentos y cero borradores. No se consultaron contenidos ni se modificó configuración. Es candidato vacío para aislamiento de pruebas, no está vinculado actualmente a Preview. La API de proyecto consultada no identifica el plan contratado ni acredita disponibilidad de datasets privados. Reutilizarlo no resuelve por sí solo privacidad sin coste. Mantener la decisión de infraestructura pendiente; no crear tokens amplios en el proyecto principal ni contratar servicios.


## Condición de seguridad para una eventual excepción en Production

Xavier mantiene Preview como entorno habitual y prefiere valorar una excepción acotada en Production antes que contratar otro plan. Exige evitar consecuencias graves. Esto no autoriza publicar el candidato actual ni efectuar pruebas con cobros, comunicaciones o datos reales.

Revisión del código: la migración propia solo añade columnas/tablas/índices, sin borrado ni transformación de pagos existentes; no acredita por sí sola seguridad en Production. CREATE INDEX puede bloquear escrituras y el pipeline ejecuta migrate deploy durante el build, antes de que el nuevo despliegue esté Ready. Revertir Vercel no revierte la base de datos. Una versión anterior ignora suspensiones/privacidad nuevas: tras utilizar esas funciones no es una reversión segura.

Estado: NO APTO todavía para cambios funcionales en Production. Faltan QA autenticada/sandbox, validación real de archivos privados y recuperación ensayada. No cambiar privacidad del dataset de Production sin comprobar todas las lecturas autenticadas; no publicar contenido confidencial en un dataset público. Un backup no repara una filtración ni revierte cobros externos.

Antes de una operación concreta: demostrar que resuelve el bloqueo sin contratar servicios; identificar alcance y SHA; verificar recuperación disponible y ensayada sin asumir prestaciones del plan; controlar duración/bloqueos de migración; mantener funciones nuevas desactivadas hasta verificarlas (el interruptor general aún no está implementado); usar identidades/fixtures de prueba, sin cargos ni mensajes reales. Si no puede limitarse el impacto o preservarse pagos/datos/permisos, no ejecutar esa operación en Production. Obtener aprobación del cambio concreto; la preferencia económica no sustituye las comprobaciones.


## Reanudación · alternativa sin suscripción validada parcialmente

Se revalida rama feat/academia-acuerdos-privados en 199d51fb y preview remoto en 0788bebe. local:check correcto. Hallazgo que corrige la premisa anterior: Sanity protege mediante sus reglas de acceso los documentos cuyo ID contiene punto, también en datasets públicos. No es un filtro de aplicación ni depende de mantener borradores sin publicar. Fuentes: https://www.sanity.io/docs/content-lake/ids y https://www.sanity.io/docs/content-lake/keeping-your-data-safe.

Prueba real exclusivamente en 81jpalr2/preview: dos documentos ficticios, uno raíz y otro academyPrivate.<UUID>, con referencia del primero al segundo. Lectura autenticada privada correcta; lectura anónima privada denegada en Query API, CDN y Doc API; dereferencia anónima devuelve null; documento público de control visible. Fixtures retiradas y recuento final cero. No cambios en Production ni other. Script reproducible: scripts/qa-academia-document-paths.mjs. No almacenar nombres, correos ni datos sensibles en IDs.

Consecuencia: ya no se considera demostrado que sea necesario Growth o trasladar contenido privado a Neon. Evaluar primero documentos protegidos con los mismos tipos y campos de Sanity, entrega de archivos privados existente y lectura autenticada solo en servidor. La capacidad del proveedor está verificada; la integración completa todavía no.

Siguiente tarea exacta F0.2.3/F2.1: incorporar creación con IDs protegidos desde Studio detrás de activación controlada; validar que ningún camino de publicación/duplicación/referencia permita publicar datos privados con IDs raíz. initialDocumentId de la versión instalada está marcado experimental: no utilizarlo como única garantía. Comprobar estabilidad de matrículas/progreso/invitaciones al cambiar visibilidad de documentos antiguos (ID inmutable), consultas públicas con cliente autenticado y relaciones entre módulos/lecciones/quizzes. No migrar contenido existente hasta resolver ese contrato. Para aislar la credencial de Preview se puede preparar el proyecto other vacío, pero aún no se ha reutilizado ni configurado. No contratar servicios y no cambiar Production para esta investigación.


## Checkpoint · documentos protegidos de Academia y proyecto aislado `cuokjftc` · 30/11/2026

- **Integración de documentos protegidos (`academy.<UUID>`):** implementados `sanity/lib/academy-document-policy.ts`, `sanity/lib/academy-document-options.ts`, `sanity/components/ProtectedAcademyDuplicateAction.tsx` y `lib/sanity/read-token.ts`, integrados en `sanity.config.ts`, `sanity/sanity.config.ts`, `sanity/lib/course-private-media.ts`, `sanity/schemas/quiz.ts`, `sanity/schemas/certificate.ts`, `lib/sanity/client.ts` y `sanity/lib/client.ts`. Cuando `NEXT_PUBLIC_ACADEMIA_PROTECTED_DOCUMENTS=true`, crear o duplicar contenidos de Academia asigna IDs `academy.<UUID>`, la validación de publicación bloquea IDs raíz nuevos o referencias sin protección y el cliente servidor falla explícitamente si falta la credencial de lectura del entorno.
- **Comprobaciones locales previas al despliegue:** `npm run typecheck` PASS, ESLint sobre todos los archivos tocados/nuevos 0 errores, `npm run test:preview` **431/431 PASS** (incluye `tests/academy-document-policy.test.mjs`, `tests/sanity-read-token.test.mjs` y `tests/local-service-safety.test.mjs`), `npm run build` PASS (164 páginas generadas) y `sanity build` PASS con `SANITY_STUDIO_PROJECT_ID=cuokjftc`, `SANITY_STUDIO_DATASET=preview` y `SANITY_STUDIO_ACADEMIA_PROTECTED_DOCUMENTS=true`.
- **Token aislado en `cuokjftc` (`other`) autorizado por Xavier:** creado token de solo lectura (`viewer`, ID `siszuB24y1t0Jf`, etiqueta `EYD Preview Academia Read-Only (cuokjftc)`) exclusivamente en `cuokjftc` sin exponer su valor. Verificado contra `cuokjftc/preview` con fixtures sintéticas retiradas al finalizar (`remainingUserDocs: 0`): lectura autenticada de `academy.qa-*` correcta en API y CDN, escritura rechazada con HTTP `403`, lectura/dereferencia anónima bloqueada en API y CDN, y lectura cruzada contra el proyecto principal `81jpalr2/preview` rechazada con HTTP `401`.
- **Configuración exclusiva de rama en Vercel Preview:** guardadas `PREVIEW_SANITY_READ_TOKEN` (`sensitive`), `NEXT_PUBLIC_SANITY_PROJECT_ID=cuokjftc` y `NEXT_PUBLIC_ACADEMIA_PROTECTED_DOCUMENTS=true` exclusivamente en `Preview (feat/academia-acuerdos-privados)`. La rama `preview` (`preview.energiaydivinidad.com`), `main` y Production permanecen intactos.
- **Siguiente paso exacto:** subir este commit exclusivamente a `feat/academia-acuerdos-privados`, verificar build y despliegue Ready en Vercel Preview, comprobar CORS de `cuokjftc` si se usa `/studio` embebido en la URL de la rama, y ejecutar QA autenticada mobile-first (`375 px` y escritorio) con curso protegido de prueba en `cuokjftc/preview`, Blob privado, invitaciones, acuerdos, suspensión y pagos sandbox. Ninguna fase funcional se marca completa ni existe autorización de Production.
- **Verificación de despliegue Ready y aislamiento completo de rama (`2b399f36`, `dpl_Cft1v95dEZNhLEjHRf6bt9aAirHx`):** build correcto contra `cuokjftc/preview` (`No pending migrations to apply`, 162 páginas estáticas generadas sin fallo del guard de token). Alias de rama: `https://energia-y-divinidad-git-fea-e11b32-aleyda-paola-vargas-projects.vercel.app`. Añadido ese origen a CORS de `cuokjftc` (`allowCredentials: true`, ID `3366893`). Al auditar variables de Vercel se aislaron además `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET` y `AUTH_RATE_LIMIT_SECRET` exclusivamente en `Preview (feat/academia-acuerdos-privados)`; este commit dispara el redeploy con esas variables activas para iniciar QA autenticada mobile-first (`375 px` y escritorio) sobre `cuokjftc/preview`, Blob privado, invitaciones, acuerdos, suspensión y pagos sandbox. `preview` y `main`/Production permanecen intactos en `0788bebe`.
- **QA autenticada mobile-first en vivo (`b3c8ce55`, `dpl_DFZzmnMhuqgnfh8g2gnPYs69WMVd`, incógnito `375 × 667` y `1280 × 800`, fixtures limpiadas al cierre):**
  - **PASS:** `/studio` apunta a `cuokjftc/preview` con CORS `200`; `GET /api/studio/course-files` `200 {"ready":true}`, `POST` anónimo `403`.
  - **PASS:** curso público protegido visible en `/academia` (respetando ventana `revalidate: 60` de `sanityFetch`) y curso privado invisible (`0` fugas en `/` y `/academia`, `404` en ficha privada, `404` + `private, no-store` en archivo, `401` en lección, `0` en Sanity API/CDN anónimo).
  - **PASS:** flujo completo Admin ↔ Alumno B (no autorizado: `404`/`403`, sin acuerdos ajenos, canje bloqueado `403`) ↔ Alumno A (invitación canjeada, acuerdo `$40` con cuotas desiguales, rechazo de suma incoherente, renegociación a `$45` con historial, reproductor protegido `200` + `private, no-store`, suspensión inmediata `403` conservando acuerdo financiero y restauración `200`), sin desbordamiento horizontal en `375 px` ni `1280 px`.
  - **Incidencia detectada y corregida:** `formatDate()` en `app/mi-cuenta/cuotas/UserInstallmentsClient.tsx` y `app/admin/installments/AdminInstallmentsClient.tsx` carecía de `timeZone: "America/Bogota"`, desplazando `+1 día` las fechas de vencimiento en navegadores europeos (`2026-12-10` → `11 de dic`). Unificado en `formatInstallmentDate()` (`lib/checkout/installments.ts`) con `timeZone: "America/Bogota"` y cubierto en `tests/payment-installments.test.mjs` (`TZ=Europe/Madrid`, `TZ=Asia/Tokyo`, `typecheck`, `eslint --max-warnings 0` y `432/432` tests PASS).
  - **Limpieza:** `cuokjftc/preview` (`0` docs) y Neon Preview (`0` usuarios sintéticos) restaurados. Pendientes para cerrar F3/F4: probar carga/rangos reales de Blob desde `/studio` con sesión Sanity del usuario y ejecutar prueba sandbox PayPal/Bre-B. Sin autorización para Production.
- **Sustitución de Vercel Blob por Google Drive privado gratuito en Academia (coste cero) · 30/11/2026:**
  - Auditoría de almacenamiento en `81jpalr2/production`: 14 cursos y 237 lecciones (45 vídeos en YouTube, 14 portadas y 10 lecciones con adjuntos/audios en Sanity CDN, 2 enlaces externos, **0 en Vercel Blob**); 7 productos digitales (**0 en Vercel Blob**, 2 en Google Drive privado). `BLOB_READ_WRITE_TOKEN` no existe en Production; solo quedan 3 fichas antiguas de prueba en `81jpalr2/preview`. El store de Vercel Blob de Preview puede cerrarse sin afectar a Production.
  - Eliminada toda dependencia de `@vercel/blob` en Academia: creado `lib/course-drive.ts` (reutiliza `ProductDriveConnection`/`ProductDriveFolder`/`ProductDriveUpload` con clave `course:<documentId>`, cero migraciones nuevas, carpetas estrictamente privadas solo del propietario sin lectores externos, subida reanudable directa navegador→Drive con SHA-256 y streaming autorizado con soporte `200`/`206` `Range` y `Cache-Control: private, no-store`). Actualizados `lib/course-files.ts`, `lib/digital-products/drive-config.ts` (permite `cuokjftc/preview` solo en Preview, mantiene `81jpalr2` estricto en Production), `app/api/studio/course-files/route.ts`, `app/api/courses/[courseId]/files/[documentId]/[fileId]/route.ts`, `sanity/components/CoursePrivateFileInput.tsx`, `sanity/schemas/objects/coursePrivateFile.ts` y `tests/course-files.test.mjs`.
  - Verificación local: `npm run typecheck` PASS, `eslint --no-ignore --max-warnings 0` PASS (0 errores, 0 avisos), `npm run test:preview` **433/433 PASS**, `npm run build` PASS y `sanity build` (`cuokjftc/preview`) PASS.
  - Nota operativa de Preview: las variables `PREVIEW_DIGITAL_PRODUCTS_DRIVE_*` están actualmente en Vercel `Preview (preview)` (rama `preview`), no en la rama `feat/academia-acuerdos-privados`. Para probar carga/descarga real de Google Drive en vivo hay que ampliar esas variables de Preview a la rama de trabajo o probarlo al integrar en `preview`. Sin autorización para Production.
