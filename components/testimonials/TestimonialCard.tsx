import type { Testimonial } from "@/lib/sanity/queries/testimonials";

interface TestimonialCardProps {
  testimonial: Testimonial;
  spanLastOdd?: boolean;
  elevateOnHover?: boolean;
}

/**
 * Shared testimonial card for Home and /testimonios so attribution, service
 * label, and optional location stay consistent and accessible (T1.3).
 */
export function TestimonialCard({
  testimonial,
  spanLastOdd = false,
  elevateOnHover = false,
}: TestimonialCardProps) {
  const isBlue = testimonial.accentColor === "blue";
  const location = testimonial.countryEmoji?.trim();
  const role = testimonial.role?.trim();

  return (
    <article
      className={`bg-gradient-to-b ${
        isBlue ? "from-[#eef1fa]/50 border-[#2D4CC7]/5" : "from-[#f8f0f5]/50 border-[#8A4BAF]/5"
      } to-white rounded-2xl p-6 sm:p-8 shadow-lg border ${
        elevateOnHover
          ? "hover:shadow-2xl hover:-translate-y-2 transition-all duration-300"
          : "hover:shadow-xl transition-all"
      } ${spanLastOdd ? "md:col-span-2 lg:col-span-1" : ""}`}
    >
      <div className="mb-4" aria-hidden="true">
        <svg
          className={`w-8 h-8 ${isBlue ? "text-[#2D4CC7]/30" : "text-[#8A4BAF]/30"}`}
          width="32"
          height="32"
          fill="currentColor"
          viewBox="0 0 24 24"
        >
          <path d="M14.017 21v-7.391c0-5.704 3.731-9.57 8.983-10.609l.995 2.151c-2.432.917-3.995 3.638-3.995 5.849h4v10h-9.983zm-14.017 0v-7.391c0-5.704 3.748-9.57 9-10.609l.996 2.151c-2.433.917-3.996 3.638-3.996 5.849h3.983v10h-9.983z" />
        </svg>
      </div>
      <blockquote className="font-dm-sans text-[#4A4A4A] text-base leading-relaxed mb-6 italic">
        &ldquo;{testimonial.quote}&rdquo;
      </blockquote>
      <div className="flex items-center gap-3">
        <div
          aria-hidden="true"
          className={`w-10 h-10 shrink-0 ${
            isBlue
              ? "bg-gradient-to-br from-[#2D4CC7] to-[#4944a4]"
              : "bg-gradient-to-br from-[#8A4BAF] to-[#654177]"
          } rounded-full flex items-center justify-center text-white font-dm-sans font-semibold text-sm`}
        >
          {testimonial.initials}
        </div>
        <div className="min-w-0">
          <p
            className={`font-dm-sans ${
              isBlue ? "text-[#2D4CC7]" : "text-[#8A4BAF]"
            } font-semibold text-sm`}
          >
            {testimonial.authorName}
            {location && (
              <span className="text-xl ml-1" aria-hidden="true">
                {location}
              </span>
            )}
          </p>
          {role && (
            <p className={`font-dm-sans ${isBlue ? "text-[#4a5a7a]" : "text-[#674c6a]"} text-xs`}>
              {role}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
