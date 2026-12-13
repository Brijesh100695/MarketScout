import { describe, expect, it } from "vitest";
import { clarificationQuestions } from "./research";

describe("clarificationQuestions", () => {
  it("uses the real interrupt payload before graph state", () => {
    const questions = clarificationQuestions({
      thread_id: "thread-1",
      status: "waiting_for_clarification",
      state: { execution_status: "waiting_for_clarification" },
      interrupts: [
        {
          kind: "clarification",
          questions: [{ field: "location", question: "Which location do you prefer?" }],
        },
      ],
    });
    expect(questions).toEqual([{ field: "location", question: "Which location do you prefer?" }]);
  });
});
