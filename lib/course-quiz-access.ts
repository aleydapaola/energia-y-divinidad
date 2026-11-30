import { client } from "@/sanity/lib/client";

type LessonQuiz = { id: string; quizId?: string };

/** Resolve quiz ownership through the effective course/module assignments. */
export async function courseContainsQuiz(courseId: string, quizId: string, lessonId?: string) {
  const course = await client.withConfig({ useCdn: false }).fetch<{
    finalQuizId?: string;
    simpleLesson?: LessonQuiz;
    modules?: { lessons?: LessonQuiz[] }[];
  } | null>(
    `*[_type == "course" && _id == $id][0]{
    "finalQuizId":finalQuiz._ref,
    "simpleLesson":simpleLesson->{"id":_id,"quizId":quiz._ref},
    "modules":modules[]{
      ...select(
        _type == "reference" => @->{"lessons":lessons[]->{"id":_id,"quizId":quiz._ref}},
        _type == "courseModuleAssignment" => {"lessons":select(
          count(lessons)>0 => lessons[]{"id":lesson._ref,"quizId":lesson->quiz._ref},
          module->lessons[]->{"id":_id,"quizId":quiz._ref}
        )}
      )
    }
  }`,
    { id: courseId }
  );
  if (!course) {
    return false;
  }
  if (!lessonId && course.finalQuizId === quizId) {
    return true;
  }
  const lessons = [
    course.simpleLesson,
    ...(course.modules ?? []).flatMap((module) => module.lessons ?? []),
  ];
  return lessons.some(
    (lesson) => lesson?.quizId === quizId && (!lessonId || lesson.id === lessonId)
  );
}
