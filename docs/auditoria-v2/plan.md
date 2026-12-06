# Plan de desarrollo de Energía y Divinidad · v2.0 · 06/12/2026

Objetivo: que la persona identifique qué contrata, cuánto paga y cómo empieza. Se conservan las 56 tareas de la auditoría. Una casilla sin marcar puede tener avance parcial indicado en el registro de la entrega.

| Hallazgo | Lote | Resultado y orden |
| --- | --- | --- |
| Todos | B | Base, historial, entorno y datos de prueba identificados al inicio. |
| F-03 | C | Modalidad, materiales y siguiente paso coherentes en las tres ofertas. P1. |
| F-06 | A | Divisa reconocible al entrar por enlace directo a Academia. P1. |
| F-01 | M | Comparación de planes, ahorro verificable y recuperación de espera. P2. |
| F-04 / F-05 | T | Retirada efectiva y alternativa segura. P2, elevar si una retirada no surte efecto. |
| F-02 | H | Comparar la navegación actual con dos accesos adicionales. Experimento. |
| Todos | D y Q | Línea base, regresión, decisión y recuperación por versión. |

## B · Base de trabajo

- [x] **B1.1** Registrar rama, SHA y Git, conservar la copia 75edba4c y comparar GitHub con 06023a38.
- [x] **B1.2** Verificar equipo, proyecto, alias, ID y commit de Preview y Production. Registrar diferencias por ruta cuando existan.
- [ ] **B1.3** Contrastar UX-02, UX-06, QA-01, plan de fichas y AUTONOMY_STATUS con el candidato. Archivar fecha y versión y reutilizar evidencia del mismo recorrido.
- [x] **B2.1** Worktree limpio desde Preview. Ejecutar local:check antes de arrancar servicios. Usar solo integraciones autorizadas de prueba.
- [ ] **B2.2** Ejemplos de bono, programa, audio, descarga, curso público y privado, dos planes, vacío, error y demora. Citas inventadas y marcadas solo en entorno aislado.
- [ ] **B2.3** Línea base por ruta a 375 × 667 y luego 1280 × 800. Registrar versión, entorno, navegador, pasos y captura sin datos personales. Si el defecto está corregido, documentar y cerrar.

Dirección técnica integra. Catálogo confirma el contrato con Aleyda, frontend revisa Academia y Club, backend las respuestas, y Producto y QA verifican la versión integrada. Si Preview toca una integración real, suspender ese recorrido y continuar con casos simulados.

## C · Oferta y entrega

- [x] **C1.1** Tabla por oferta con modalidad, duración, inicio, canal, materiales, cuenta y política, indicando certeza.
- [ ] **C1.2** Validar con Aleyda las tres ofertas y versionar los textos. Revisar la categoría de devolución antes de cambiar condiciones.
- [x] **C2.1** Revisar esquema, consulta pública y lib/digital-products/catalog.ts para distinguir modalidad comercial y adjunto.
- [ ] **C2.2** Si falta un dato, proponer un campo opcional controlado, proyección y valor por defecto. No inferir por título, archivo o ID.
- [ ] **C2.3** Mantener formato técnico de archivos puros. Omitir etiqueta dudosa en servicios incompletos sin migración masiva ni pérdida de fichas antiguas.
- [ ] **C3.1** Función pura de modalidad, inicio y acceso a materiales. Reutilizar importes y conservar derechos y entrega.
- [ ] **C3.2** Conectar HomeProducts.tsx, app/productos/page.tsx y app/productos/[slug]/page.tsx. Mostrar el primer paso antes de comprar y reutilizar CatalogPresentation.
- [ ] **C3.3** Separar instrucciones de servicio, Drive y Mis compras en DigitalProductCheckout y carrito, asociarlas a cada artículo y corregir espacios.
- [ ] **C3.4** Comparar ficha y comprador simulado. Si los derechos difieren, aislar la incidencia y detener publicación del artículo.
- [ ] **C4.1** Programa con imagen y acceso lector simulado. Mantener categoría anual e indicar cuenta sin prometer descarga.
- [ ] **C4.2** Bono al contado y en cuotas en ficha, carrito y resumen. Validar duración, vigencia y total por plan y moneda.
- [ ] **C4.3** Audio como visitante y comprador de prueba. Entender qué se envía, a quién, cómo llega y para qué se usa la cuenta.
- [ ] **C4.4** Descarga simple, gratis, adquirido, borrador y combinación permitida. Sin duplicar compras, filtrar enlaces ni perder acceso.

Implementar primero una oferta tras confirmar C1 y C2. Adjuntar revisión editorial y pruebas de digital-products y catalog-presentation. Si falla, revertir presentación en Preview preservando pedidos, cuentas y permisos.

## A · Academia

- [x] **A1.1** Ficha directa y desde catálogo en COP y USD. Registrar precio y resumen tras recarga y vuelta al listado.
- [x] **A1.2** Revisar formatPrice, CourseCard, CourseSidebar y CourseDetailClient. Contrastar el estado de moneda y separar errores de importes.
- [x] **A1.3** Código de moneda en el bloque y nombre accesible, con formato regional, sin duplicados y también en el tachado.
- [x] **A2.1** Entrada directa sin selección en COP. Referencia 5.200.000 COP.
- [x] **A2.2** Seleccionar USD y pasar de ficha a carrito de prueba conservando el precio USD del catálogo.
- [x] **A2.3** Gratis explícito y curso de pago sin precio en la moneda. Evitar oferta confusa o intento inválido.
- [ ] **A2.4** Visitante sin permiso, oculto y alumno de prueba. Preservar privacidad y acceso adquirido.
- [ ] **A3.1** Determinar si es autónomo, en directo o mixto. Confirmar fechas y zona horaria o inicio, dedicación y acceso, según corresponda.
- [ ] **A3.2** Revisar teclado y lector a ambas dimensiones. Adjuntar course-catalog-agreements y course-private-catalog.

Caso principal: /academia/formacion-canaliza-tu-luz. Preservar reglas de cobro.

## M · Comparar planes y recuperar la carga

- [ ] **M1.1** Validar nombre, frecuencia, prueba, primer cargo y renovación. Corregir «Escencia» y aclarar cadencia al confirmarla.
- [x] **M1.2** En pricing-section y pricing-card, resumir ambos niveles antes de descripciones. Mostrar diferencia, precio, periodo, divisa, prueba y renovación con el selector existente.
- [x] **M1.3** Comparar doce mensualidades con anual en unidades exactas. Acordar presentación del ahorro y ocultarlo cuando no proceda.
- [x] **M1.4** Comparar en móvil sin pasar por beneficios largos. Nombres de botones accesibles y retorno autenticado simulado conservando nivel, periodo y moneda.
- [x] **M2.1** Simular espera en app/membresia/page.tsx. Empezar con 10 s configurables y ajustar por latencia.
- [x] **M2.2** Cancelar al vencer y ofrecer reintento. Distinguir desmontaje, limpiar temporizador y descartar respuestas anteriores.
- [x] **M2.3** Éxito, vacío, 500/503, JSON inesperado, respuesta tardía y reintento exitoso. Solo gobierna el intento actual. Anuncio accesible y reintento con teclado.

Ejemplos 22/239 y 33/357 USD dan 25 y 39 USD de ahorro. Datos configurables, sin altas reales. Adjuntar membership-flow y membership-billing.

## T · Testimonios

- [ ] **T1.1** Inventario por ID en Sanity y estáticos con experiencia, ubicación, atribución, vigencia y responsable. Permisos en registro restringido.
- [ ] **T1.2** Confirmados, pendientes y retirados. Aleyda decide sobre pendientes y ausencia de citas. No inferir permisos.
- [x] **T1.3** Coherencia de servicio y país en portada y listado. Omitir localización si no está autorizada.
- [x] **T2.1** Revisar app/page y lib/sanity/queries/testimonials. Localizar FALLBACK_TESTIMONIALS, respetar vacío y proponer salida neutral ante error.
- [x] **T2.2** Revisar etiqueta testimonials, caché y listado. La última retirada debe reflejarse tras invalidación sin afectar otros bloques.
- [x] **T2.3** Señal agregada de error y vacío si falta. Excluir identidad, citas y autorizaciones.
- [x] **T3.1** Casos 0, 1, 2 y 4 entradas elegibles. Hasta tres en portada y sin citas de relleno.
- [ ] **T3.2** Publicar y retirar última entrada sintética en Preview. Validar portada y listado tras invalidación, error y demora.

Adjuntar ID y capturas sin nombres reales. Si reaparece material retirado, ocultar el bloque del candidato hasta corregirlo.

## H y D · Experimento y medición

- [x] **H1.1** Línea base de portada, menú, Sesiones, Membresía, Eventos, Academia y Productos. Medir reserva y orientación con el mismo contenido.
- [ ] **H1.2** Probar accesos breves a formación y recursos. Conservar reserva, club, eventos y meditación. Distinguir enlaces y excluir ofertas privadas.
- [ ] **H1.3** Cinco participantes, alternar orden, tareas equivalentes de formación, audio, encuentro y reserva. Anotar destino inicial, éxito sin ayuda, dudas y retrocesos.
- [ ] **D1.1** Reutilizar medición autorizada. Acordar finalidad, acceso, retención y consentimiento antes de eventos. Excluir identidad, texto libre y parámetros privados. Sin permisos, estudio cualitativo.
- [ ] **D1.2** Comparar periodos equivalentes. Ampliar si mejora formación y recursos sin obstaculizar reserva. En duda, mantener base. Cinco participantes no estiman ventas.

| Indicador | Cálculo |
| --- | --- |
| Primera elección | Primer destino correcto / intentos válidos por intención. |
| Descubrimiento | Sesiones de portada que abren categoría / sesiones elegibles, sin clics repetidos. |
| Compra | Compras confirmadas únicas / inicios únicos de misma cohorte y ventana, con pendientes y pruebas aparte. |
| Club | Errores y vencimientos / intentos. Contar vacíos aparte. |

## Q · Integración, decisión y recuperación

- [ ] **Q1.1** Tras B, preparar C y A en superficies separadas. Iniciar T1 y D1 en primer lote general. Coordinar cambios de portada.
- [ ] **Q1.2** Probar aisladamente e integrado. Excluir H si no supera H1.
- [ ] **Q2.1** 375 × 667 y luego 1280 × 800. Foco, ampliación, contraste, formularios, desbordes y objetivo táctil de 44 × 44.
- [ ] **Q2.2** Curso directo, carrito, tres fichas y Club en sandbox. Conservar oferta, importe, moneda, periodo y derechos.
- [ ] **Q2.3** Menú, sesión, eventos, regalo, testimonios, cuenta y privados. Revisar cambios, tipos, lint, pruebas y build. Documentar bloqueos. Sin filtración, pagos ni envíos reales.
- [ ] **Q3.1** Actualizar AUTONOMY_STATUS con objetivo, rama, SHA, cambios, pruebas, incidencias y reanudación. Por tarea, informe, responsable, URL, ID, navegador, dimensiones y evidencia.
- [ ] **Q3.2** Conservar candidato estable y reversión. Bloquear promoción por problemas de acceso, divisa, autorización o cobro y repetir regresión.
- [ ] **Q3.3** Presentar a Xavier SHA exacto, Preview, riesgos, pruebas y recuperación. Producción y su reversión requieren aprobación específica. Tras autorización, cotejar rutas públicas en lectura.

## Evidencia para continuar

- **F-03.** Volver a ti figuraba como Imagen en portada y su ficha describe Drive. Un viaje de regreso a ti incluye diez consultas virtuales de 90 minutos y 365 días de vigencia. Un mensaje de luz y amor ofrece audio personalizado. Comprobar servicio, materiales y primer paso por separado.
- **F-01.** Los planes aparecieron tras la carga. La espera prolongada y la comparación mensual/anual corresponden a M.
- **F-04 y F-05.** Portada puede conservar citas estáticas si Sanity devuelve vacío o falla. Verificar despliegue y autorizaciones sin cambiar citas reales.
- **F-02.** Ya existe una comparación de sesión y membresía. Medir la línea base antes de cambiar la portada.
- Tras la primera entrega, continuar C2–C4 con datos confirmados, M, T y H con D. Ejecutar Q por lote y reutilizar evidencia válida de la misma versión.
- **Requisito de cierre del plan (Xavier, 06/12/2026):** al finalizar el plan completo de Auditoría v2, elaborar un resumen consolidado de todas las mejoras entregadas y verificadas.

Ver [registro de la primera entrega](primera-entrega.md) para evidencia, estados parciales y decisiones.
