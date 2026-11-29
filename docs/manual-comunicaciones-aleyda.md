# Manual de Comunicaciones para Aleyda · Energía y Divinidad

Guía práctica para redactar, probar, enviar, programar y consultar correos desde el panel de administración de **energiaydivinidad.com**.

---

## 1. Dónde entrar

1. Inicia sesión con tu cuenta administradora en **energiaydivinidad.com**.
2. Abre **Panel de Administración → Comunicaciones** (`/admin/communications`).
3. Baja hasta la sección **Comunicaciones → Nueva campaña**.

> **Nota sobre el cupo diario de envíos:** El sistema cuenta automáticamente los correos enviados cada día y reserva **30 correos diarios** para avisos automáticos de la web (compras, reservas y verificaciones). **No necesitas introducir cifras manualmente**; el desplegable *Cupo de Resend* es solo un ajuste opcional por si alguna vez quieres consultar o corregir el contador.

---

## 2. Elegir el tipo de correo (obligatorio)

Antes de enviar o programar, selecciona siempre **Tipo de correo**:

- **Newsletter:** para contenido editorial, novedades, promociones o invitaciones.
  - Incluye automáticamente el pie legal y el enlace **«Darme de baja»**.
  - Antes de cada envío, el sistema comprueba en Mailchimp que cada persona siga suscrita; si alguien se dio de baja, **se omite automáticamente**.
- **Aviso operativo:** únicamente para avisos del servicio destinados al grupo afectado (cambios de horario, enlaces de acceso, recordatorios de clase o sesión).
  - Respeta igualmente a las personas que marcaron no recibir ningún correo.
  - **Importante:** si un correo incluye contenido promocional, márcalo siempre como **Newsletter**.

---

## 3. Elegir a quién enviar (Audiencia)

En **Audiencia** puedes elegir:

- **Grupos y usuarios (combinado):** añade uno o varios cursos, membresías o eventos y, si quieres, personas concretas buscándolas por nombre o correo. Si una persona está en dos grupos a la vez, **el sistema la deduplica y solo le envía 1 correo**.
- **Todos los usuarios**, **Alumnos de un curso**, **Miembros de un plan**, **Inscritos de un evento**, **Usuarios seleccionados** o **Direcciones de correo** (para pegar direcciones manuales, una por línea o separadas por comas).

Cuando termines de seleccionar, pulsa **Previsualizar audiencia** para ver el número exacto de destinatarios antes de enviar.

---

## 4. Redactar, añadir enlaces, imágenes y PDF

1. Escribe el **Título interno** (solo lo ves tú en el historial), el **Asunto** (lo que verá la persona en su buzón) y el **Cuerpo** del mensaje.
   - El saludo («Hola [Nombre],») y la firma de **Aleyda Paola** se añaden automáticamente en la plantilla corporativa.
2. **Añadir enlace:** pulsa **Añadir enlace**, escribe el texto visible y pega la dirección web (`https://...`).
3. **Añadir imagen:** pulsa **Añadir imagen**, elige una imagen pública de Sanity y escribe un breve **texto alternativo** (descripción corta por si el correo no carga imágenes).
4. **Guardar borrador:** pulsa **Guardar borrador** siempre que quieras continuar más tarde.
   - Para retomarlo, baja a **Campañas recientes**, filtra por **Borradores** y pulsa el botón **Abrir borrador**. La página subirá automáticamente al editor con todo tu texto y adjuntos.
5. **Adjuntar un PDF (Google Drive gratuito):**
   - Primero pulsa **Guardar borrador** (eso habilita el botón **Adjuntar PDF**).
   - Pulsa **Adjuntar PDF** y elige tu archivo (límite actual: `10 MB`).
   - El PDF se sube directamente a Google Drive gratuito y el correo incluirá un botón **Descargar** que funciona desde cualquier móvil **sin necesidad de tener cuenta de Google**.
   - Recuerda el aviso: cualquier persona con ese enlace podrá descargar el PDF. Si cambias de idea antes de enviar, pulsa **Retirar**.

---

## 5. Comprobar en móvil y enviar una prueba

Antes de enviar a tus alumnas o suscriptoras:

1. Pulsa **Vista previa móvil** para ver exactamente cómo quedará el correo en un teléfono estrecho (`375 px`), incluyendo imágenes, enlaces, PDF y el pie de baja.
2. En el bloque **Prueba** (justo debajo), escribe tu correo y pulsa **Enviar prueba** para recibir una copia real con `[Prueba]` en el asunto.

---

## 6. Enviar ahora o programar para después

En **Cuándo enviar** verás dos botones claros:

- **Enviar ahora:** pone la campaña en cola y comienza el envío inmediatamente.
- **Programar para después:**
  1. Elige la **Fecha y hora de envío**.
  2. Comprueba la **Zona horaria** (por defecto viene **Colombia · Bogotá (`America/Bogota`)**, y puedes elegir España u otra zona en el desplegable).
  3. Asegúrate de haber pulsado **Previsualizar audiencia**.
  4. Pulsa **Programar envío** y acepta la confirmación. Verás un aviso verde confirmando la fecha, hora y número de destinatarios.

> **Nota sobre envíos programados con PDF:** los PDF adjuntos funcionan tanto en pruebas como en **Enviar ahora** y en **Programar para después** (el enlace se verifica automáticamente en Google Drive al programar; procura no borrar ni quitar permisos al archivo en Drive antes de la hora programada).

---

## 7. Reprogramar, cancelar y consultar el historial

En **Campañas recientes** puedes filtrar por **Todas**, **Programadas**, **Enviadas**, **Canceladas** y **Borradores**:

- **Reprogramar:** en una campaña *Programada* (antes de su hora), pulsa **Reprogramar** para elegir otra fecha y hora sin rehacer el correo ni la audiencia.
- **Cancelar envío:** detiene el envío programado antes de que empiece.
- **Ver detalle:** abre la copia exacta de lo que se envió (texto, enlaces, imágenes, PDF) y el estado real de cada destinatario:
  - **Entregado:** el buzón de destino confirmó la entrega.
  - **Aceptado por Resend · entrega desconocida:** Resend aceptó el correo pero aún no ha llegado confirmación de entrega.
  - **Rebotado / Fallido tras la aceptación:** el buzón rechazó el correo o falló la entrega (se muestra el motivo).
  - **Omitido:** la persona estaba dada de baja o la campaña se canceló antes de enviarse.

---

## 8. Consejos rápidos

- **Usa siempre «Guardar borrador»** si vas a adjuntar PDF o escribir un correo largo.
- **Revisa el volumen diario:** con Resend Free el margen automático para campañas es de hasta **70 correos al día** (los otros 30 quedan reservados para avisos automáticos de la web). Si una campaña supera el cupo disponible ese día, las filas restantes se aplazan automáticamente al día siguiente sin duplicar a quienes ya recibieron el correo.
- **Nunca se duplican correos:** aunque pulses dos veces o haya un corte momentáneo de conexión, cada destinatario recibe un único envío.
