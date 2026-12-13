import { useState } from "react";
import { ArrowRight, MessageSquareMore } from "lucide-react";
import { clarificationQuestions } from "../lib/research";
import type { ResearchResponse } from "../types/api";

export function ClarificationPanel({
  response,
  busy,
  onSubmit,
}: {
  response: ResearchResponse;
  busy: boolean;
  onSubmit: (responses: Record<string, string>) => Promise<void>;
}) {
  const questions = clarificationQuestions(response);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const isComplete = questions.every((question) => (answers[question.field] ?? "").trim().length > 0);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isComplete || busy) return;
    setError(null);
    const normalizedAnswers = Object.fromEntries(
      Object.entries(answers).map(([field, answer]) => [field, answer.trim()]),
    );
    try {
      await onSubmit(normalizedAnswers);
    } catch {
      setError("The research could not be resumed. Check the backend connection and try again; your answers are still here.");
    }
  };

  if (questions.length === 0) {
    return <p className="text-sm text-slate-500">The backend is waiting for input, but did not provide a question payload.</p>;
  }

  return (
    <section className="rounded-lg border border-amber-200 bg-amber-50/70 p-5 dark:border-amber-900/70 dark:bg-amber-950/20">
      <div className="mb-5 flex items-start gap-3">
        <div className="rounded-md bg-amber-100 p-2 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300"><MessageSquareMore size={18} /></div>
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">Waiting for your input</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{response.interrupts[0]?.thread_message ?? "Please complete the research details to continue this same session."}</p>
        </div>
      </div>
      <form onSubmit={submit} className="space-y-4">
        {questions.map((question) => (
          <label key={question.field} className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-800 dark:text-slate-100">{question.question}</span>
            <input
              required
              value={answers[question.field] ?? ""}
              onChange={(event) => {
                setError(null);
                setAnswers((current) => ({ ...current, [question.field]: event.target.value }));
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none ring-blue-600 transition focus:ring-2 dark:border-slate-700 dark:bg-slate-900"
              placeholder={question.field === "experience_level" ? "For example: entry-level" : "Your answer"}
            />
          </label>
        ))}
        {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
        {!isComplete && <p className="text-xs text-slate-500 dark:text-slate-400">Complete each answer before continuing.</p>}
        <button disabled={busy || !isComplete} className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
          {busy ? "Continuing…" : "Continue research"}<ArrowRight size={16} />
        </button>
      </form>
    </section>
  );
}
