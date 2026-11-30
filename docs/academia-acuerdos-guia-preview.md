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

Alternativa en validación sin contratar planes: documentos de Academia con ID `academy.<UUID>`, protegidos por las reglas nativas de Sanity aunque el dataset sea público. El proyecto aislado `cuokjftc` (`other`) dispone del dataset `preview` (vacío) y un token de solo lectura (`viewer`, ID `siszuB24y1t0Jf`) verificado sin acceso de escritura ni acceso al proyecto principal `81jpalr2`. No cerrar ni modificar el dataset del proyecto principal.

La activación requiere `NEXT_PUBLIC_ACADEMIA_PROTECTED_DOCUMENTS=true` en el candidato, `NEXT_PUBLIC_SANITY_PROJECT_ID=cuokjftc` y `PREVIEW_SANITY_READ_TOKEN` de solo lectura perteneciente al proyecto aislado. En Vercel, estas tres variables se han configurado exclusivamente en `Preview` para la rama `feat/academia-acuerdos-privados` (`preview` y `main`/Production permanecen intactos). Studio independiente usa `SANITY_STUDIO_PROJECT_ID`, `SANITY_STUDIO_DATASET` y `SANITY_STUDIO_ACADEMIA_PROTECTED_DOCUMENTS`; el editor integrado utiliza las variables `NEXT_PUBLIC_*`.

Crear/duplicar cursos, módulos, lecciones, quizzes y certificados asigna IDs protegidos; una validación adicional bloquea publicación con IDs públicos nuevos o referencias de Academia sin protección. Los cursos públicos antiguos siguen editables; convertirlos a privados requiere una migración aún pendiente que preserve identidad, matrículas, progreso e historial. No cambiar IDs ni copiar/borrar cursos existentes manualmente. El editor valida; las reglas nativas del proveedor protegen los IDs. Escrituras administrativas directas que usen IDs raíz pueden exponer datos y deben respetar este contrato.

Usa Portada protegida y Archivo protegido en videos de lección, bloques de video/audio/imagen y recursos. Se reutiliza **Google Drive privado gratuito** (la misma infraestructura OAuth ya configurada en Preview y Production, sin almacenamiento de Vercel Blob ni migraciones nuevas). Cada curso o lección guarda sus archivos en una carpeta privada exclusiva del propietario (cero enlaces públicos, cero lectores externos en Drive). Las descargas pasan por autorización del servidor, verifican integridad SHA-256 y permisos exclusivos en Drive, respetan suspensión y desbloqueo de lecciones, no redirigen a Drive y usan respuestas privadas sin caché con soporte de rangos (`206`) para audio/video.

Los archivos antiguos de Sanity y videos externos no se vuelven privados al cambiar la visibilidad del curso o del dataset. Sustituye esos medios por cargas protegidas y elimina las referencias públicas de los documentos antes de publicar como privado. No se han eliminado assets originales: si existieron URLs públicas, su retirada debe planificarse sin afectar contenidos compartidos. Las imágenes dentro de texto enriquecido pueden sustituirse por bloques de imagen protegida. Los enlaces/medios externos confidenciales requieren un mecanismo de autorización propio y no se admiten como sustituto de un archivo protegido en esta validación.

## Preparación y reversión

- Usar únicamente Neon, Sanity, Google Drive privado y pagos de Preview. No copiar credenciales de Production. No enviar correos reales durante QA.
- Migración aditiva aplicada en Neon Preview: 20261130210000_course_agreements. Preservar el historial de migraciones preexistente; no ejecutar reset ni resolver migraciones antiguas ajenas a esta ampliación.
- Configurar lectura autenticada y verificar IDs protegidos antes de activar la alternativa. Verificar catálogo público renderizado por servidor, Studio, invitaciones, cuotas, acceso, imágenes, descargas y regresión de compras independientes. Comprobar primero 375 px y luego escritorio.
- No habilitar contenido privado hasta comprobar consultas anónimas rechazadas, URLs públicas sin contenido privado, cachés y acceso cruzado denegado.
- Ensayar pagos sandbox, webhooks y confirmación Bre-B sin comunicaciones reales. La aprobación personal de PayPal, cuando se solicite, corresponde al usuario.
- Ante incidencias, conservar pagos, órdenes, auditoría y progreso. No volver a una versión que ignore suspensiones/visibilidad una vez utilizados estos controles; preferir corrección hacia delante. No eliminar las tablas aditivas para revertir código.
- Production requiere aprobación explícita del SHA final y sus evidencias. Esta guía no concede autorización de publicación.
