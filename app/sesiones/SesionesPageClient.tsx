"use client";

import { Calendar, Clock, Video, Heart, Sparkles, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { BookingCalendar } from "@/components/booking/booking-calendar";
import { SessionPolicy } from "@/components/booking/SessionPolicy";
import { calendarDateKey } from "@/lib/booking-time";

import type { Holiday, BlockedDateRange, Timezone } from "@/lib/sanity/queries/bookingSettings";

interface SessionForCalendar {
  _id: string;
  title: string;
  slug: { current: string };
  duration: number;
  price: number;
  priceUSD: number;
  maxAdvanceBooking: number;
  availabilitySchedule?: {
    monday?: Array<{ start: string; end: string }>;
    tuesday?: Array<{ start: string; end: string }>;
    wednesday?: Array<{ start: string; end: string }>;
    thursday?: Array<{ start: string; end: string }>;
    friday?: Array<{ start: string; end: string }>;
    saturday?: Array<{ start: string; end: string }>;
    sunday?: Array<{ start: string; end: string }>;
  };
}

interface SessionDetails {
  duration: number;
  deliveryMethod: string;
  availableDays: string;
  prices: string;
}

interface SesionesPageClientProps {
  session: SessionForCalendar;
  sessionDetails: SessionDetails;
  presentationLinks?: ReactNode;
  holidays: Holiday[];
  blockedDates: BlockedDateRange[];
  timezones: Timezone[];
  timezoneNote: string;
}

export function SesionesPageClient({
  session,
  sessionDetails,
  presentationLinks,
  holidays,
  blockedDates,
  timezones,
  timezoneNote,
}: SesionesPageClientProps) {
  const router = useRouter();
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedTime, setSelectedTime] = useState<string | null>(null);

  const handlePaymentClick = (type: "single" | "pack") => {
    // Build checkout URL with booking data
    const params = new URLSearchParams();
    params.set("type", type);

    if (type === "single" && selectedDate && selectedTime) {
      params.set("date", calendarDateKey(selectedDate));
      params.set("time", selectedTime);
    }

    // Redirect to dedicated checkout page
    router.push(`/checkout/sesion?${params.toString()}`);
  };

  return (
    <>
      <div className="min-h-screen bg-gradient-to-b from-[#f8f0f5] to-white">
        {/* Hero Section */}
        <section className="py-9 sm:py-14">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto text-center">
              <h1 className="font-gazeta text-4xl sm:text-5xl lg:text-6xl text-[#4b316c] mb-6">
                Sesiones Individuales
              </h1>
              <p className="font-dm-sans text-[#654177]/80 text-lg leading-relaxed max-w-2xl mx-auto">
                Un espacio sagrado de acompañamiento personalizado donde juntas exploramos lo que
                necesitas en este momento de tu camino. Cada sesión es única y se adapta a ti.
              </p>
            </div>
          </div>
        </section>

        {/* Main Content - Calendar and Info */}
        <section className="pb-16 sm:pb-20">
          <div className="container mx-auto px-4">
            <div className="mx-auto mb-6 max-w-6xl rounded-2xl border border-[#8A4BAF]/15 bg-white p-5">
              <h2 className="font-gazeta text-xl text-[#654177]">Detalles de la sesión</h2>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-700">
                <li className="flex items-center gap-2">
                  <Clock aria-hidden="true" className="h-4 w-4 text-[#654177]" />
                  {sessionDetails.duration} minutos
                </li>
                <li className="flex items-center gap-2">
                  <Video aria-hidden="true" className="h-4 w-4 text-[#654177]" />
                  {sessionDetails.deliveryMethod}
                </li>
                <li className="flex items-center gap-2">
                  <Calendar aria-hidden="true" className="h-4 w-4 text-[#654177]" />
                  {sessionDetails.availableDays}
                </li>
              </ul>
              <p className="mt-3 font-semibold text-[#654177]">
                {sessionDetails.prices || "Precio disponible en el siguiente paso"}
              </p>
            </div>
            {presentationLinks && (
              <div className="mx-auto flex max-w-6xl flex-wrap gap-3 empty:hidden">{presentationLinks}</div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8 lg:gap-12 max-w-6xl mx-auto">
              {/* Booking calendar */}
              <div id="agenda" className="scroll-mt-24 lg:self-start">
                <div className="mb-4 sm:mb-6">
                  <h2 className="font-gazeta text-2xl sm:text-3xl md:text-4xl lg:text-5xl text-[#8A4BAF] mb-2 sm:mb-3">
                    Agenda tu sesión
                  </h2>
                  <p className="font-dm-sans text-gray-600">
                    Selecciona la fecha y hora que mejor te funcione
                  </p>
                </div>

                <BookingCalendar
                  session={session}
                  selectedDate={selectedDate}
                  selectedTime={selectedTime}
                  onDateChange={setSelectedDate}
                  onTimeChange={setSelectedTime}
                  holidays={holidays}
                  blockedDates={blockedDates}
                  timezones={timezones}
                  timezoneNote={timezoneNote}
                  showTimezoneSelector={true}
                />

                {/* Continue Button */}
                {selectedDate && selectedTime && (
                  <div className="mt-6">
                    <button
                      onClick={() => handlePaymentClick("single")}
                      className="w-full bg-[#4944a4] text-white py-4 rounded-xl font-dm-sans font-semibold text-lg hover:bg-[#3d3a8a] transition-colors shadow-lg"
                    >
                      Continuar al pago
                    </button>
                    <p className="text-center text-sm text-gray-500 mt-3 font-dm-sans">
                      Elige el método de pago en el siguiente paso para ver el importe y la moneda.
                    </p>
                  </div>
                )}
              </div>
              {/* What to expect */}
              <div className="space-y-6 sm:space-y-8">
                {/* What to Expect */}
                <div className="bg-white rounded-2xl p-6 md:p-8 shadow-lg border border-[#8A4BAF]/10">
                  <h2 className="font-gazeta text-2xl text-[#8A4BAF] mb-6">¿Qué puedes esperar?</h2>

                  <div className="space-y-4">
                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 bg-[#8A4BAF]/10 rounded-full flex items-center justify-center flex-shrink-0">
                        <Heart className="w-5 h-5 text-[#8A4BAF]" />
                      </div>
                      <div>
                        <h3 className="font-gazeta text-lg text-[#654177] mb-1">
                          Escucha profunda
                        </h3>
                        <p className="font-dm-sans text-sm text-gray-600">
                          Un espacio seguro donde ser escuchada sin juicios, con presencia amorosa.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 bg-[#8A4BAF]/10 rounded-full flex items-center justify-center flex-shrink-0">
                        <Sparkles className="w-5 h-5 text-[#8A4BAF]" />
                      </div>
                      <div>
                        <h3 className="font-gazeta text-lg text-[#654177] mb-1">
                          Sanación energética
                        </h3>
                        <p className="font-dm-sans text-sm text-gray-600">
                          Trabajo con tu campo energetico para liberar bloqueos y restaurar el flujo
                          vital.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 bg-[#8A4BAF]/10 rounded-full flex items-center justify-center flex-shrink-0">
                        <MessageCircle className="w-5 h-5 text-[#8A4BAF]" />
                      </div>
                      <div>
                        <h3 className="font-gazeta text-lg text-[#654177] mb-1">
                          Mensajes canalizados
                        </h3>
                        <p className="font-dm-sans text-sm text-gray-600">
                          Recibe guía y claridad a través de mensajes de tus guías espirituales.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it Works */}
        <section className="py-16 sm:py-20 bg-white">
          <div className="container mx-auto px-4">
            <div className="max-w-4xl mx-auto">
              <h2 className="font-gazeta text-3xl sm:text-4xl md:text-5xl text-[#8A4BAF] mb-12 text-center">
                Cómo funciona
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                <div className="text-center">
                  <div className="w-16 h-16 bg-[#8A4BAF] text-white rounded-full flex items-center justify-center text-2xl font-gazeta mx-auto mb-4">
                    1
                  </div>
                  <h3 className="font-gazeta text-xl text-[#654177] mb-3">Elige tu horario</h3>
                  <p className="font-dm-sans text-gray-600 leading-relaxed">
                    Usa el calendario para seleccionar la fecha y hora que mejor te funcione.
                  </p>
                </div>

                <div className="text-center">
                  <div className="w-16 h-16 bg-[#8A4BAF] text-white rounded-full flex items-center justify-center text-2xl font-gazeta mx-auto mb-4">
                    2
                  </div>
                  <h3 className="font-gazeta text-xl text-[#654177] mb-3">Realiza el pago</h3>
                  <p className="font-dm-sans text-gray-600 leading-relaxed">
                    Si pagas por PayPal, la reserva se confirma al completarse el pago. Con Bre-B o
                    Global66, primero verificamos la transferencia.
                  </p>
                </div>

                <div className="text-center">
                  <div className="w-16 h-16 bg-[#8A4BAF] text-white rounded-full flex items-center justify-center text-2xl font-gazeta mx-auto mb-4">
                    3
                  </div>
                  <h3 className="font-gazeta text-xl text-[#654177] mb-3">Conéctate y recibe</h3>
                  <p className="font-dm-sans text-gray-600 leading-relaxed">
                    Cuando tu reserva esté confirmada, recibirás por correo el enlace de Zoom y las
                    indicaciones para prepararte.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section className="py-16 sm:py-20 bg-[#f8f0f5]">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto">
              <h2 className="font-gazeta text-3xl sm:text-4xl md:text-5xl text-[#8A4BAF] mb-12 text-center">
                Preguntas Frecuentes
              </h2>

              <div className="space-y-4">
                <details className="bg-white rounded-xl shadow-md p-6 group">
                  <summary className="font-gazeta text-lg text-[#654177] cursor-pointer list-none flex items-center justify-between">
                    <span>¿Cómo son las sesiones en línea?</span>
                    <svg
                      className="w-5 h-5 text-[#8A4BAF] transition-transform group-open:rotate-180"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </summary>
                  <p className="mt-4 font-dm-sans text-gray-600 leading-relaxed">
                    Las sesiones online se realizan a través de videollamada (Zoom). Recibiras el
                    enlace por email antes de la sesión. Solo necesitas una conexión a internet
                    estable y un espacio tranquilo donde puedas relajarte.
                  </p>
                </details>

                <details className="bg-white rounded-xl shadow-md p-6 group">
                  <summary className="font-gazeta text-lg text-[#654177] cursor-pointer list-none flex items-center justify-between">
                    <span>¿Puedo cancelar o reprogramar mi sesión?</span>
                    <svg
                      className="w-5 h-5 text-[#8A4BAF] transition-transform group-open:rotate-180"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </summary>
                  <div className="mt-4 leading-relaxed">
                    <SessionPolicy />
                  </div>
                </details>

                <details className="bg-white rounded-xl shadow-md p-6 group">
                  <summary className="font-gazeta text-lg text-[#654177] cursor-pointer list-none flex items-center justify-between">
                    <span>¿Cómo me preparo para la sesión?</span>
                    <svg
                      className="w-5 h-5 text-[#8A4BAF] transition-transform group-open:rotate-180"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </summary>
                  <p className="mt-4 font-dm-sans text-gray-600 leading-relaxed">
                    Ven con mente abierta y corazón receptivo. Busca un espacio cómodo y tranquilo.
                    Te enviaré instrucciones más específicas por email después de tu reserva.
                  </p>
                </details>

                <details className="bg-white rounded-xl shadow-md p-6 group">
                  <summary className="font-gazeta text-lg text-[#654177] cursor-pointer list-none flex items-center justify-between">
                    <span>¿Las sesiones quedan grabadas?</span>
                    <svg
                      className="w-5 h-5 text-[#8A4BAF] transition-transform group-open:rotate-180"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </summary>
                  <p className="mt-4 font-dm-sans text-gray-600 leading-relaxed">
                    Sí, con tu autorización puedo grabar la sesión para que puedas revisarla
                    después. La grabación es confidencial y solo tú tendrás acceso a ella.
                  </p>
                </details>

                <details id="bono" className="scroll-mt-24 bg-white rounded-xl shadow-md p-6 group">
                  <summary className="font-gazeta text-lg text-[#654177] cursor-pointer list-none flex items-center justify-between">
                    <span>¿Qué incluye el pack de 8 sesiones?</span>
                    <svg
                      className="w-5 h-5 text-[#8A4BAF] transition-transform group-open:rotate-180"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </summary>
                  <p className="mt-4 font-dm-sans text-gray-600 leading-relaxed">
                    El pack incluye 8 sesiones individuales de {sessionDetails.duration} minutos
                    (pagas 7, la octava es gratis). Al comprar recibirás un código único que te
                    permite reservar cada sesión cuando quieras. El código tiene validez de 1 año
                    desde la compra.
                  </p>
                </details>
              </div>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
