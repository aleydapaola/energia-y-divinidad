export const COMMERCIAL_POLICY_VERSION = "2026-11-01-commercial-1";

export const COURSE_REFUND_POLICY =
  "Cursos grabados: puedes solicitar el reembolso íntegro durante los 14 días naturales siguientes a la compra. Al devolver el importe, se cancela el acceso al curso.";

export const DIGITAL_REFUND_POLICY =
  "Archivos y productos digitales: puedes solicitar el reembolso íntegro durante los 14 días naturales siguientes a la compra. Una vez reembolsados, finaliza la autorización de uso del contenido.";

export const ANNUAL_ACCOMPANIMENT_REFUND_POLICY =
  "Programa anual de acompañamiento: dispones de los primeros 30 días calendario desde el pago inicial para solicitar la cancelación. Se devolverá el importe efectivamente pagado descontando las consultas realizadas hasta la fecha de solicitud, liquidadas a su valor regular individual de $700.000 COP (sin aplicar los beneficios económicos del paquete). Pasados los 30 días calendario finaliza el período de devolución voluntaria, sin perjuicio de los derechos legales del consumidor.";

export const SESSION_PACKAGE_REFUND_POLICY =
  "Paquete de consultas individuales: dispones de 15 días calendario desde el pago inicial para solicitar la cancelación. Se devolverá el importe efectivamente pagado descontando las consultas realizadas, liquidadas por su valor regular individual de $350.000 COP (sin aplicar los beneficios económicos del paquete). Pasados los 15 días calendario finaliza el período de devolución voluntaria, sin perjuicio de los derechos legales del consumidor.";

export const CUSTOM_AUDIO_REFUND_POLICY =
  "Audio personalizado: dispones de un plazo máximo de 3 horas desde la confirmación del pago para solicitar la cancelación y recibir la devolución del 100 % del importe pagado. Transcurrido este plazo finaliza el período de devolución voluntaria por la naturaleza individual y personalizada del servicio, sin perjuicio de los derechos legales del consumidor.";

export function refundPolicyForProductModality(modality?: string | null): string {
  switch (modality) {
    case "annual_accompaniment":
      return ANNUAL_ACCOMPANIMENT_REFUND_POLICY;
    case "session_package":
      return SESSION_PACKAGE_REFUND_POLICY;
    case "custom_audio":
      return CUSTOM_AUDIO_REFUND_POLICY;
    default:
      return DIGITAL_REFUND_POLICY;
  }
}

export const EVENT_REFUND_POLICY =
  "Talleres y eventos en directo: reembolso íntegro si cancelas con al menos 7 días de antelación. Con menos antelación o si no asistes, no hay reembolso automático; Aleyda valora personalmente las excepciones. Si Aleyda cancela o cambia la fecha, puedes elegir entre el reembolso íntegro y la nueva fecha.";

export const MEMBERSHIP_CANCELLATION_POLICY =
  "Puedes desactivar la renovación de tu membresía antes del siguiente cobro. Mantendrás el acceso hasta el final del período de prueba o del período pagado. La cancelación voluntaria no genera por sí sola una devolución proporcional de un período ya iniciado. Los errores de cobro, cargos duplicados y derechos legales se atienden por separado.";

export const REFUND_REQUEST_POLICY =
  "Solicita cambios o devoluciones a contacto@energiaydivinidad.com e indica el pedido. Aleyda tramita la devolución manualmente, sin descontar comisiones ni imponer créditos. Se utiliza el medio de pago original u otro medio acordado contigo, respetando tu elección cuando la ley lo reconozca. Una cancelación o solicitud no significa que el dinero ya haya sido devuelto.";

export const CONSUMER_RIGHTS_POLICY =
  "Estas garantías comerciales no reducen los derechos obligatorios de retracto, reversión del pago o garantía que correspondan. En Colombia, cuando el retracto resulta aplicable, su plazo general es de 5 días hábiles. En comercio electrónico, la devolución por retracto no puede superar 15 días naturales desde su ejercicio y el cumplimiento de las obligaciones legales de información y devolución que correspondan.";
