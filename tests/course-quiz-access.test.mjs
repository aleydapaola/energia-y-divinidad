import assert from "node:assert/strict";
import { test } from "node:test";

import { loadMembership as load } from "./helpers/membership-loader.mjs";

test("a purchased course cannot authorize a quiz from another course", async () => {
  const { courseContainsQuiz } = load("lib/course-quiz-access.ts", {
    "@/sanity/lib/client": {
      client: {
        withConfig: () => ({
          fetch: async () => ({
            finalQuizId: "final",
            simpleLesson: { id: "simple", quizId: "simple-quiz" },
            modules: [{ lessons: [{ id: "lesson", quizId: "lesson-quiz" }] }],
          }),
        }),
      },
    },
  });
  assert.equal(await courseContainsQuiz("course", "unrelated-private-quiz"), false);
  assert.equal(await courseContainsQuiz("course", "final"), true);
  assert.equal(await courseContainsQuiz("course", "simple-quiz", "simple"), true);
  assert.equal(await courseContainsQuiz("course", "lesson-quiz", "lesson"), true);
  assert.equal(await courseContainsQuiz("course", "lesson-quiz", "unrelated-lesson"), false);
  assert.equal(await courseContainsQuiz("course", "final", "lesson"), false);
});
