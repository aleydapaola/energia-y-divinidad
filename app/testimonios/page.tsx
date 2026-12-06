import Link from "next/link";

import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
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
                {testimonials.map((t, index) => {
                  const isBlue = t.accentColor === "blue";
                  const isLastOdd =
                    testimonials.length % 3 !== 0 && index === testimonials.length - 1;
                  return (
                    <div
                      key={t._id}
                      className={`bg-gradient-to-b ${isBlue ? "from-[#eef1fa]/50 border-[#2D4CC7]/5" : "from-[#f8f0f5]/50 border-[#8A4BAF]/5"} to-white rounded-2xl p-6 sm:p-8 shadow-lg border hover:shadow-xl transition-all ${isLastOdd ? "md:col-span-2 lg:col-span-1" : ""}`}
                    >
                      <div className="mb-4">
                        <svg
                          className={`w-8 h-8 ${isBlue ? "text-[#2D4CC7]/30" : "text-[#8A4BAF]/30"}`}
                          width="32"
                          height="32"
                          fill="currentColor"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <path d="M14.017 21v-7.391c0-5.704 3.731-9.57 8.983-10.609l.995 2.151c-2.432.917-3.995 3.638-3.995 5.849h4v10h-9.983zm-14.017 0v-7.391c0-5.704 3.748-9.57 9-10.609l.996 2.151c-2.433.917-3.996 3.638-3.996 5.849h3.983v10h-9.983z" />
                        </svg>
                      </div>
                      <p className="font-dm-sans text-[#4A4A4A] text-base leading-relaxed mb-6 italic">
                        &ldquo;{t.quote}&rdquo;
                      </p>
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 ${isBlue ? "bg-gradient-to-br from-[#2D4CC7] to-[#4944a4]" : "bg-gradient-to-br from-[#8A4BAF] to-[#654177]"} rounded-full flex items-center justify-center text-white font-dm-sans font-semibold text-sm`}
                        >
                          {t.initials}
                        </div>
                        <div>
                          <p
                            className={`font-dm-sans ${isBlue ? "text-[#2D4CC7]" : "text-[#8A4BAF]"} font-semibold text-sm`}
                          >
                            {t.authorName}
                            {t.countryEmoji && (
                              <span className="text-xl ml-1">{t.countryEmoji}</span>
                            )}
                          </p>
                          <p
                            className={`font-dm-sans ${isBlue ? "text-[#4a5a7a]" : "text-[#674c6a]"} text-xs`}
                          >
                            {t.role}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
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
