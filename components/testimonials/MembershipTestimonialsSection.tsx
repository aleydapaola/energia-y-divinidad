"use client";

import { useEffect, useState } from "react";

import { OfferTestimonialsSection } from "@/components/testimonials/OfferTestimonialsSection";

import type { Testimonial } from "@/lib/sanity/queries/testimonials";

export function MembershipTestimonialsSection() {
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch("/api/sanity/testimonials?offerType=membershipTier", {
          signal: controller.signal,
        });
        if (!response.ok) {
          return;
        }
        const data = (await response.json()) as { testimonials?: Testimonial[] };
        if (!controller.signal.aborted && Array.isArray(data?.testimonials)) {
          setTestimonials(data.testimonials);
        }
      } catch {
        // Silent neutral omission when testimonials fail or abort
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  return (
    <OfferTestimonialsSection
      testimonials={testimonials}
      heading="Experiencias en el Club del Despertar Espiritual"
      className="py-16 px-6 bg-[#f8f0f5]"
    />
  );
}
