export type DripMode = "immediate" | "offset" | "fixed";

export interface LessonWithDrip {
  _id: string;
  order?: number;
  isFreePreview?: boolean;
  dripMode?: DripMode;
  dripOffsetDays?: number;
  availableAt?: string;
}

export interface CourseWithDrip {
  _id: string;
  dripEnabled?: boolean;
  defaultDripDays?: number;
}

/**
 * Calculate drip availability date for a lesson
 */
export function calculateDripAvailability(
  lesson: LessonWithDrip,
  course: CourseWithDrip,
  startedAt: Date,
  globalLessonIndex: number
): Date | null {
  // If drip is not enabled, lesson is immediately available
  if (!course.dripEnabled) {
    return null;
  }

  const dripMode = lesson.dripMode || "immediate";

  switch (dripMode) {
    case "immediate":
      return null;

    case "fixed":
      if (lesson.availableAt) {
        return new Date(lesson.availableAt);
      }
      return null;

    case "offset":
      if (lesson.dripOffsetDays !== undefined && lesson.dripOffsetDays !== null) {
        const availableDate = new Date(startedAt);
        availableDate.setDate(availableDate.getDate() + lesson.dripOffsetDays);
        return availableDate;
      }
      // Fallback to default drip days based on lesson order
      if (course.defaultDripDays) {
        const availableDate = new Date(startedAt);
        availableDate.setDate(availableDate.getDate() + course.defaultDripDays * globalLessonIndex);
        return availableDate;
      }
      return null;

    default:
      // If no dripMode is set but drip is enabled, use default days
      if (course.defaultDripDays) {
        const availableDate = new Date(startedAt);
        availableDate.setDate(availableDate.getDate() + course.defaultDripDays * globalLessonIndex);
        return availableDate;
      }
      return null;
  }
}
