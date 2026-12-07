import Link from "next/link";

import { TestimonialCard } from "@/components/testimonials/TestimonialCard";
import { normalizeEligibleTestimonials } from "@/lib/testimonials";

import type { Testimonial } from "@/lib/sanity/queries/testimonials";

export function OfferTestimonialsSection({
  testimonials,
  heading = "Experiencias de quienes ya vivieron este proceso",
  subtitle = "Testimonios reales compartidos por personas que han pasado por este espacio.",
  className = "py-12 px-4 sm:py-16",
}: {
  testimonials: readonly Testimonial[] | null | undefined;
  heading?: string;
  subtitle?: string;
  className?: string;
}) {
  const eligible = normalizeEligibleTestimonials(testimonials);
  if (eligible.length === 0) {
    return null;
  }

  let gridCols = "max-w-6xl mx-auto grid-cols-1 md:grid-cols-2 lg:grid-cols-3";
  if (eligible.length === 1) {
    gridCols = "max-w-xl mx-auto grid-cols-1";
  } else if (eligible.length === 2) {
    gridCols = "max-w-4xl mx-auto grid-cols-1 md:grid-cols-2";
  }

  return (
    <section aria-labelledby="testimonios-oferta" className={className}>
      <div className="mx-auto max-w-6xl">
        <div className="mb-8 text-center">
          <h2 id="testimonios-oferta" className="font-gazeta text-2xl sm:text-3xl text-[#654177]">
            {heading}
          </h2>
          {subtitle && (
            <p className="mx-auto mt-2 max-w-2xl text-sm sm:text-base text-[#674c6a]">{subtitle}</p>
          )}
        </div>
        <div className={`grid gap-6 ${gridCols}`}>
          {eligible.map((testimonial) => (
            <TestimonialCard key={testimonial._id} testimonial={testimonial} />
          ))}
        </div>
        <div className="mt-8 text-center">
          <Link
            href="/testimonios"
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-[#654177]/30 px-5 py-2.5 text-sm font-semibold text-[#654177] transition-colors hover:bg-[#f8f0f5]"
          >
            Ver más testimonios
          </Link>
        </div>
      </div>
    </section>
  );
}
