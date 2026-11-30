# Acuerdos e invitaciones de Academia · guía de Preview

Estado: candidato en implementación, no autorizado para Production. Plan de referencia: [plan maestro](plan-maestro-academia-pagos-y-formaciones-privadas.md).

## Operación administrativa

1. En Administración → Formaciones, abre la formación y el panel de acuerdos. Selecciona alumno, moneda, total acordado y cuotas con importe y vencimiento. La suma debe coincidir exactamente con el total.
2. Para renegociar, modifica solo las pendientes. El total incluye lo ya abonado. Las cuotas pagadas permanecen intactas y las pendientes sustituidas se conservan canceladas en el historial. No se puede editar un acuerdo con cobros pendientes de conciliación.
3. Un acuerdo previo impide comprar esa misma formación por el checkout general. Una compra o plan anterior impide crear otra obligación sin conciliarla primero. No se migran automáticamente acuerdos históricos ni pagos anteriores.
4. El alumno paga en Mi cuenta → Cuotas mediante el método compatible con la moneda del acuerdo. El servidor usa los importes persistidos. PayPal ambiguo conserva su reserva; usa Conciliar y, si falta el identificador fuera de la ventana de recuperación, revisa el proveedor. Bre-B sigue el circuito administrativo de confirmación de importe y referencia.
5. Suspender/restaurar acceso es independiente del pago. No borra matrícula, progreso ni deuda. Para conceder acceso inicial utiliza el gestor de acceso existente. La morosidad de un acuerdo personalizado no suspende automáticamente.
6. Para una formación privada, autoriza el correo de cada alumno con una invitación individual. Copia el enlace y compártelo manualmente por el canal acordado. Caduca a los siete días si no se ha utilizado; una invitación no utilizada se puede revocar. La cuenta debe tener ese correo verificado. Aceptar una invitación de pago autoriza la matrícula/compra; no equivale a pagar.

## Contenidos privados

El dataset Sanity debe ser privado y Vercel Preview debe tener PREVIEW_SANITY_READ_TOKEN limitado al dataset de prueba. Studio bloquea la publicación privada si el dataset sigue público o la comprobación falla. La validación de Studio no sustituye los controles de permisos del Content Lake ni protege escrituras que eviten Studio.

Usa Portada protegida y Archivo protegido en videos de lección, bloques de video/audio/imagen y recursos. Se reutiliza el Blob privado de Preview. Las descargas pasan por autorización del servidor, respetan suspensión y desbloqueo de lecciones, no redirigen al almacenamiento y usan respuestas privadas sin caché. Los videos/audio permiten solicitudes de rangos.

Los archivos antiguos de Sanity y videos externos no se vuelven privados al cambiar la visibilidad del curso o del dataset. Sustituye esos medios por cargas protegidas y elimina las referencias públicas de los documentos antes de publicar como privado. No se han eliminado assets originales: si existieron URLs públicas, su retirada debe planificarse sin afectar contenidos compartidos. Las imágenes dentro de texto enriquecido pueden sustituirse por bloques de imagen protegida. Los enlaces/medios externos confidenciales requieren un mecanismo de autorización propio y no se admiten como sustituto de un archivo protegido en esta validación.

## Preparación y reversión

- Usar únicamente Neon, Sanity, Blob y pagos de Preview. No copiar credenciales de Production. No enviar correos reales durante QA.
- Migración aditiva aplicada en Neon Preview: 20261130210000_course_agreements. Preservar el historial de migraciones preexistente; no ejecutar reset ni resolver migraciones antiguas ajenas a esta ampliación.
- Configurar lectura autenticada antes de cerrar el dataset. Verificar catálogo público renderizado por servidor, Studio, invitaciones, cuotas, acceso, imágenes, descargas y regresión de compras independientes. Comprobar primero 375 px y luego escritorio.
- No habilitar contenido privado hasta comprobar consultas anónimas rechazadas, URLs públicas sin contenido privado, cachés y acceso cruzado denegado.
- Ensayar pagos sandbox, webhooks y confirmación Bre-B sin comunicaciones reales. La aprobación personal de PayPal, cuando se solicite, corresponde al usuario.
- Ante incidencias, conservar pagos, órdenes, auditoría y progreso. No volver a una versión que ignore suspensiones/visibilidad una vez utilizados estos controles; preferir corrección hacia delante. No eliminar las tablas aditivas para revertir código.
- Production requiere aprobación explícita del SHA final y sus evidencias. Esta guía no concede autorización de publicación.
