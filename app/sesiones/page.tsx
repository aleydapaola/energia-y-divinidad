import { Suspense } from "react";

import { PresentationAction } from "@/components/catalog/CatalogPresentation";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { OfferTestimonialsSection } from "@/components/testimonials/OfferTestimonialsSection";
import { auth } from "@/lib/auth";
import { getBookingSettings, type WeeklySchedule } from "@/lib/sanity/queries/bookingSettings";
import { getSessionPresentationLinks } from "@/lib/sanity/queries/session-presentations";
import { getActiveSession } from "@/lib/sanity/queries/sessionConfig";
import {
  getFeaturedSessions,
  getSessionBySlug,
  getDeliveryMethodLabel,
} from "@/lib/sanity/queries/sessions";
import { getTestimonialsByOfferType } from "@/lib/sanity/queries/testimonials";
import { loadTestimonialsSafely } from "@/lib/testimonials";

import { SesionesPageClient } from "./SesionesPageClient";

// Datos por defecto si no hay sesion configurada en Sanity
const DEFAULT_SESSION = {
  _id: "session-default",
  _type: "session" as const,
  title: "Sesion de Canalizacion",
  slug: { current: "canalizacion" },
  sessionType: "channeling" as const,
  description: [],
  mainImage: { asset: { _ref: "", url: "" } },
  duration: 90,
  deliveryMethod: "video_call" as const,
  price: 350000,
  priceUSD: 100,
  priceEUR: 100,
  memberDiscount: 0,
  availabilitySchedule: {
    monday: [{ start: "09:00", end: "19:00" }],
    tuesday: [{ start: "09:00", end: "19:00" }],
    wednesday: [{ start: "09:00", end: "19:00" }],
    thursday: [{ start: "09:00", end: "19:00" }],
    friday: [{ start: "09:00", end: "19:00" }],
  },
  bookingLeadTime: 24,
  maxAdvanceBooking: 30,
  requiresIntake: false,
  status: "active" as const,
  featured: true,
  displayOrder: 0,
  published: true,
};

// Helper para obtener texto de dias disponibles
function getAvailableDaysText(schedule?: WeeklySchedule): string {
  if (!schedule) {
    return "Consulta el calendario";
  }

  const dayNames: Record<string, string> = {
    monday: "Lunes",
    tuesday: "Martes",
    wednesday: "Miércoles",
    thursday: "Jueves",
    friday: "Viernes",
    saturday: "Sábado",
    sunday: "Domingo",
  };

  const availableDays = Object.entries(schedule)
    .filter(([_, slots]) => Array.isArray(slots) && slots.length > 0)
    .map(([day]) => dayNames[day]);

  if (availableDays.length === 0) {
    return "Consultar disponibilidad";
  }

  // Detectar rangos consecutivos
  const allDays = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
  const withIndex = availableDays
    .map((d) => ({ day: d, index: allDays.indexOf(d) }))
    .sort((a, b) => a.index - b.index);
  const sortedDays = withIndex.map((x) => x.day);
  const indices = withIndex.map((x) => x.index);

  // Si son consecutivos de lunes a viernes
  if (indices.length === 5 && indices[0] === 0 && indices[4] === 4) {
    return "Lunes a viernes";
  }

  // Si son consecutivos
  let isConsecutive = true;
  for (let i = 1; i < indices.length; i++) {
    if (indices[i] !== indices[i - 1] + 1) {
      isConsecutive = false;
      break;
    }
  }

  if (isConsecutive && sortedDays.length > 2) {
    return `${sortedDays[0]} a ${sortedDays[sortedDays.length - 1]}`;
  }

  return sortedDays.join(", ");
}

// Formatear precio
function formatPrice(price: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(price);
}

export default async function SesionesPage() {
  // Get user session for header
  const userSession = await auth();

  // Cargar datos desde Sanity
  const [sessions, bookingSettings, activeSession, presentations, sessionTestimonials] =
    await Promise.all([
      getFeaturedSessions(1), // Obtener la sesion destacada principal
      getBookingSettings(),
      getActiveSession(),
      getSessionPresentationLinks(),
      loadTestimonialsSafely(() => getTestimonialsByOfferType("sessionConfig"), {
        surface: "offer_detail",
      }),
    ]);

  // Usar la primera sesion destacada, o intentar por slug, o usar default
  let session: Awaited<ReturnType<typeof getSessionBySlug>> = sessions[0] || null;
  if (!session) {
    session = await getSessionBySlug("canalizacion");
    if (!session) {
      session = await getSessionBySlug("sesion-acompanamiento");
    }
  }

  // Preparar datos para el cliente
  const sessionData = session || DEFAULT_SESSION;
  const sessionForCalendar = {
    _id: sessionData._id,
    title: sessionData.title,
    slug: sessionData.slug,
    duration: sessionData.duration,
    price: sessionData.price,
    priceUSD: sessionData.priceUSD || 100,
    priceEUR: sessionData.priceEUR || 100,
    maxAdvanceBooking: sessionData.maxAdvanceBooking || 30,
    availabilitySchedule: activeSession?.weeklySchedule ?? sessionData.availabilitySchedule,
  };

  // Datos de la sesion para mostrar en la UI
  const sessionDetails = {
    duration: activeSession?.duration ?? sessionData.duration,
    deliveryMethod: getDeliveryMethodLabel(
      activeSession?.deliveryMethod ?? sessionData.deliveryMethod
    ),
    availableDays: getAvailableDaysText(
      activeSession?.weeklySchedule ?? sessionData.availabilitySchedule
    ),
    prices: activeSession
      ? [
          activeSession.price > 0 ? `${formatPrice(activeSession.price)} COP` : null,
          activeSession.priceUSD && activeSession.priceUSD > 0
            ? `${formatPrice(activeSession.priceUSD)} USD`
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "",
  };

  // Datos de bookingSettings
  const holidays = bookingSettings?.holidays || [];
  const blockedDates = bookingSettings?.blockedDates || [];
  const timezones = bookingSettings?.availableTimezones || [];
  const timezoneNote =
    bookingSettings?.timezoneNote || "La sesión será en hora de Colombia (GMT-5)";

  return (
    <>
      <Header session={userSession} showSkipLink />
      <main id="contenido-principal" tabIndex={-1}>
        <Suspense fallback={<SesionesPageSkeleton />}>
          <SesionesPageClient
            session={sessionForCalendar}
            sessionDetails={sessionDetails}
            presentationLinks={
              <>
                {presentations?.single && presentations.slug && (
                  <PresentationAction href={`/sesiones/${encodeURIComponent(presentations.slug)}`}>
                    Conocer la sesión individual
                  </PresentationAction>
                )}
                {presentations?.pack && presentations.slug !== "pack" && (
                  <PresentationAction href="/sesiones/pack">Conocer el bono de sesiones</PresentationAction>
                )}
              </>
            }
            holidays={holidays}
            blockedDates={blockedDates}
            timezones={timezones}
            timezoneNote={timezoneNote}
          />
        </Suspense>
        <OfferTestimonialsSection
          testimonials={sessionTestimonials.items}
          heading="Experiencias en sesiones de canalización"
          className="bg-[#f8f0f5]/60 px-4 py-14 sm:py-16"
        />
      </main>
      <Footer />
    </>
  );
}

// Skeleton de carga
function SesionesPageSkeleton() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-[#f8f0f5] to-white">
      <section className="py-16 sm:py-20">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl mx-auto text-center">
            <div className="h-12 bg-gray-200 rounded-lg animate-pulse mb-6 w-3/4 mx-auto" />
            <div className="h-6 bg-gray-200 rounded animate-pulse w-full mb-2" />
            <div className="h-6 bg-gray-200 rounded animate-pulse w-2/3 mx-auto" />
          </div>
        </div>
      </section>
    </div>
  );
}
