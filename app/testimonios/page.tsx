import Link from "next/link";

import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { TestimonialCard } from "@/components/testimonials/TestimonialCard";
import { auth } from "@/lib/auth";
import { getPublishedTestimonials } from "@/lib/sanity/queries/testimonials";
import { loadTestimonialsSafely } from "@/lib/testimonials";

export const metadata = {
  title: "Testimonios | Energía y Divinidad",
  description:
    "Conoce las experiencias de quienes han vivido sesiones de canalización, sanación y acompañamiento espiritual con Aleyda Paola Vargas.",
};

export default async function TestimoniosPage() {
  const session = await auth();

  const { items: testimonials, state: testimonialsState } = await loadTestimonialsSafely(
    () => getPublishedTestimonials(),
    { surface: "testimonials_page" }
  );

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <Header session={session} />

      {/* Hero */}
      <section className="relative py-16 sm:py-20 lg:py-24 bg-gradient-to-b from-[#f8f0f5] to-white overflow-hidden">
        <div className="absolute top-0 left-0 w-72 h-72 bg-[#8A4BAF]/5 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2" />
        <div className="absolute bottom-0 right-0 w-96 h-96 bg-[#654177]/5 rounded-full blur-3xl translate-x-1/3 translate-y-1/3" />

        <div className="container mx-auto px-4 relative">
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="font-gazeta text-4xl sm:text-5xl lg:text-6xl text-[#4b316c] mb-6">
              Testimonios
            </h1>
            <p className="font-dm-sans text-lg sm:text-xl text-[#674c6a] leading-relaxed">
              Estas son las experiencias de quienes han confiado en el proceso y han vivido una
              transformación.
            </p>
          </div>
        </div>
      </section>

      {/* Testimonials grid */}
      <section className="relative py-16 sm:py-20 bg-white overflow-hidden flex-1">
        <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-[#f8f0f5]/50 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-72 h-72 bg-[#eef1fa]/50 rounded-full blur-3xl" />

        <div className="relative container mx-auto px-4">
          <div className="max-w-6xl mx-auto">
            {testimonials.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
                {testimonials.map((t, index) => (
                  <TestimonialCard
                    key={t._id}
                    testimonial={t}
                    spanLastOdd={testimonials.length % 3 !== 0 && index === testimonials.length - 1}
                  />
                ))}
              </div>
            ) : (
              <div
                role="status"
                className="max-w-xl mx-auto rounded-2xl border border-[#8A4BAF]/15 bg-[#f8f0f5]/50 p-8 text-center"
              >
                <p className="font-dm-sans text-base text-[#4b316c] leading-relaxed">
                  {testimonialsState === "error"
                    ? "En este momento no pudimos cargar los testimonios. Puedes volver a intentarlo más tarde."
                    : "Aún no hay testimonios publicados en este momento."}
                </p>
                <Link
                  href="/sesiones"
                  className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#4944a4] px-6 py-3 font-dm-sans text-sm font-semibold text-white transition-colors hover:bg-[#3d3a8a]"
                >
                  Conocer las sesiones
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
