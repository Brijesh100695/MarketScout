import type { ClarifyingQuestion, ResearchResponse } from "../types/api";

export function clarificationQuestions(response: ResearchResponse | null): ClarifyingQuestion[] {
  if (!response) return [];
  const fromInterrupt = response.interrupts.flatMap((item) => item.questions ?? []);
  return fromInterrupt.length > 0 ? fromInterrupt : response.state.clarifying_questions ?? [];
}

export function isInterrupted(response: ResearchResponse | null): boolean {
  return response?.status === "waiting_for_clarification" || response?.status === "waiting_for_approval";
}
