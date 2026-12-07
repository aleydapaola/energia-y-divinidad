import type { Testimonial } from "@/lib/sanity/queries/testimonials";

export type TestimonialsLoadState = "ready" | "empty" | "error";
export type TestimonialsSurface = "home" | "testimonials_page" | "offer_detail";

export interface TestimonialsLoadResult {
  items: Testimonial[];
  state: TestimonialsLoadState;
}

export interface TestimonialsSignal {
  surface: TestimonialsSurface;
  state: Exclude<TestimonialsLoadState, "ready">;
  count: 0;
}

function defaultSignalEmitter(signal: TestimonialsSignal): void {
  const payload = JSON.stringify(signal);
  if (signal.state === "error") {
    console.error("[TESTIMONIALS]", payload);
    return;
  }
  console.warn("[TESTIMONIALS]", payload);
}

/**
 * Keeps only eligible published testimonials, never padding with static fallbacks.
 */
export function normalizeEligibleTestimonials(raw: unknown, limit?: number): Testimonial[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const eligible: Testimonial[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const candidate = entry as Partial<Testimonial>;
    if (candidate.published === false) {
      continue;
    }
    if (
      typeof candidate._id !== "string" ||
      candidate._id.trim().length === 0 ||
      typeof candidate.quote !== "string" ||
      candidate.quote.trim().length === 0
    ) {
      continue;
    }
    eligible.push(candidate as Testimonial);
    if (typeof limit === "number" && limit >= 0 && eligible.length >= limit) {
      break;
    }
  }

  return eligible;
}

/**
 * Loads testimonials without static fallback quotes so withdrawals and Sanity
 * outages never resurface removed or unapproved attributions.
 */
export async function loadTestimonialsSafely(
  loader: () => Promise<unknown>,
  options: {
    surface: TestimonialsSurface;
    limit?: number;
    onSignal?: (signal: TestimonialsSignal) => void;
  }
): Promise<TestimonialsLoadResult> {
  const emit = options.onSignal ?? defaultSignalEmitter;

  try {
    const raw = await loader();
    if (!Array.isArray(raw)) {
      emit({ surface: options.surface, state: "error", count: 0 });
      return { items: [], state: "error" };
    }

    const items = normalizeEligibleTestimonials(raw, options.limit);
    if (items.length === 0) {
      if (options.surface !== "offer_detail") {
        emit({ surface: options.surface, state: "empty", count: 0 });
      }
      return { items: [], state: "empty" };
    }

    return { items, state: "ready" };
  } catch {
    emit({ surface: options.surface, state: "error", count: 0 });
    return { items: [], state: "error" };
  }
}
