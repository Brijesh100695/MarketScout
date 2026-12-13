import { useEffect, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  History,
  LoaderCircle,
  Workflow,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { Unavailable } from "../components/Unavailable";
import type { HistorySession, ResearchResponse } from "../types/api";

function Value({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 break-words text-sm text-slate-800 dark:text-slate-100">
        {children}
      </dd>
    </div>
  );
}

export function SessionDetailsPage({
  active,
  sessions,
  onLoad,
  onSelect,
}: {
  active: ResearchResponse | null;
  sessions: HistorySession[];
  onLoad: (threadId: string) => Promise<void>;
  onSelect: (threadId: string, destination?: string) => Promise<void>;
}) {
  const { threadId } = useParams();
  const [trace, setTrace] = useState<Awaited<
    ReturnType<typeof api.trace>
  > | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (threadId && active?.thread_id !== threadId)
      void onLoad(threadId).catch(() =>
        setError("This research session could not be loaded."),
      );
  }, [active?.thread_id, onLoad, threadId]);
  useEffect(() => {
    if (!threadId) return;
    void api
      .trace(threadId)
      .then(setTrace)
      .catch(() => setTrace(null));
  }, [threadId]);
  if (error) return <Unavailable feature="Research session" detail={error} />;
  if (!active || active.thread_id !== threadId)
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <LoaderCircle size={16} className="animate-spin" />
        Loading persisted checkpoint…
      </div>
    );
  const state = active.state;
  const session = sessions.find((item) => item.thread_id === active.thread_id);
  const isPaused =
    active.status === "waiting_for_clarification" ||
    active.status === "waiting_for_approval";
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/history"
            className="text-sm font-medium text-blue-700 dark:text-blue-400"
          >
            Research history
          </Link>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">
            Session details
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">
            Checkpoint-derived state and sanitized execution metadata. No
            historical research is rerun when this page opens.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={active.status} />
          {isPaused && (
            <button
              onClick={() => void onSelect(active.thread_id, "/workflow")}
              className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white"
            >
              Resume in workflow
            </button>
          )}
          {session?.report_available && (
            <button
              onClick={() => void onSelect(active.thread_id, "/reports")}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"
            >
              <FileText size={16} />
              View report
            </button>
          )}
          <button
            onClick={() => void onSelect(active.thread_id, "/workflow")}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"
          >
            <Workflow size={16} />
            Workflow
          </button>
        </div>
      </header>
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <dl className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <Value label="Original request">
            {state.original_request ??
              session?.original_request ??
              "Unavailable"}
          </Value>
          <Value label="Thread ID">
            <code className="text-xs">{active.thread_id}</code>
          </Value>
          <Value label="Created">
            {session
              ? new Date(session.created_at).toLocaleString()
              : "Unavailable"}
          </Value>
          <Value label="Last update">
            {session
              ? new Date(session.updated_at).toLocaleString()
              : "Unavailable"}
          </Value>
          <Value label="Retrieved / unique">
            {trace
              ? `${trace.retrieved_jobs} / ${trace.unique_jobs}`
              : `${state.retrieved_job_postings?.length ?? 0} / ${state.unique_job_postings?.length ?? 0}`}
          </Value>
          <Value label="Retries">
            {trace?.retry_count ?? state.retry_count ?? 0}
          </Value>
          <Value label="Execution duration">
            {trace?.first_checkpoint_at && trace?.last_checkpoint_at
              ? `${((new Date(trace.last_checkpoint_at).getTime() - new Date(trace.first_checkpoint_at).getTime()) / 1000).toFixed(2)} seconds`
              : "Not recorded"}
          </Value>
          <Value label="Data provenance">
            {session?.real_data
              ? "Source-backed persisted Adzuna data"
              : "Checkpoint state; no validated report yet"}
          </Value>
        </dl>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Original constraints</h2>
          <pre className="mt-3 overflow-x-auto rounded bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-200">
            {JSON.stringify(
              trace?.original_constraints ?? state.extracted_requirements ?? {},
              null,
              2,
            )}
          </pre>
          <h3 className="mt-5 font-medium">Approved search plan</h3>
          <pre className="mt-3 overflow-x-auto rounded bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-200">
            {JSON.stringify(
              trace?.effective_search_plan ?? state.search_plan ?? {},
              null,
              2,
            )}
          </pre>
        </section>
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Human-in-the-loop record</h2>
          {trace?.clarification_questions.length ? (
            <dl className="mt-3 space-y-3 text-sm">
              {trace.clarification_questions.map((question) => (
                <div key={question.field}>
                  <dt className="font-medium text-slate-800 dark:text-slate-100">
                    {question.question}
                  </dt>
                  <dd className="mt-1 text-slate-600 dark:text-slate-300">
                    {trace.clarification_responses[question.field] ??
                      "Awaiting answer"}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-3 text-sm text-slate-500">
              No clarification interrupt was recorded.
            </p>
          )}
          <p className="mt-5 text-sm">
            <span className="text-slate-500">Search-plan approval:</span>{" "}
            <b>
              {trace?.approval_status ??
                state.search_approval_status ??
                "Not recorded"}
            </b>
          </p>
          <h3 className="mt-5 font-medium">Warnings and sanitized errors</h3>
          <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
            {[
              ...(trace?.warnings ?? state.warnings ?? []),
              ...(trace?.api_errors ?? state.api_errors ?? []).map(
                (item) => `${item.category}: ${item.message}`,
              ),
            ].map((item, index) => (
              <li key={`${item}-${index}`}>{item}</li>
            ))}
            {!(
              trace?.warnings?.length ||
              state.warnings?.length ||
              trace?.api_errors?.length ||
              state.api_errors?.length
            ) && <li>No warnings or errors recorded.</li>}
          </ul>
        </section>
      </div>
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <GitBranch size={18} className="text-blue-700" />
          <h2 className="font-semibold">Persisted execution timeline</h2>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Clarification and approval entries are genuine LangGraph interrupts;
          events are reconstructed from checkpoint history.
        </p>
        <ol className="mt-5 space-y-3 border-l border-slate-200 pl-5 dark:border-slate-700">
          {trace?.steps.map((step, index) => (
            <li className="relative" key={`${step.node}-${index}`}>
              <span
                className={`absolute -left-[25px] top-1 h-3 w-3 rounded-full ${step.status === "completed" ? "bg-emerald-500" : step.status === "waiting" ? "bg-amber-500" : step.status === "running" ? "bg-blue-500" : "bg-slate-400"}`}
              />
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-sm">{step.node}</b>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs dark:bg-slate-800">
                  {step.status}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {step.started_at
                  ? new Date(step.started_at).toLocaleString()
                  : "Timestamp unavailable"}
                {step.completed_at
                  ? ` → ${new Date(step.completed_at).toLocaleString()}`
                  : ""}
              </p>
            </li>
          ))}
          {!trace?.steps.length && (
            <li className="text-sm text-slate-500">
              Checkpoint timeline is not available for this session.
            </li>
          )}
        </ol>
        {trace?.retry_timeline.length ? (
          <div className="mt-5 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <b>Search broadening history</b>
            {trace.retry_timeline.map((attempt) => (
              <p key={attempt.attempt} className="mt-1">
                Attempt {attempt.attempt}:{" "}
                {attempt.plan?.query ?? "Unavailable"} ·{" "}
                {attempt.plan?.location ?? "all locations"} —{" "}
                {attempt.reason ?? "No refinement reason recorded"}
              </p>
            ))}
          </div>
        ) : null}
      </section>
      <section className="flex flex-wrap gap-3 rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <a
          href={api.traceDownloadUrl(active.thread_id)}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
        >
          <Download size={16} />
          Execution trace
        </a>
        {session?.report_available && (
          <>
            <a
              href={api.downloadUrl(active.thread_id, "json")}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
            >
              <Download size={16} />
              Validated JSON
            </a>
            <a
              href={api.downloadUrl(active.thread_id, "markdown")}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
            >
              <Download size={16} />
              Markdown
            </a>
            <a
              href={api.assessmentSampleUrl(active.thread_id)}
              className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
            >
              <History size={16} />
              Assessment artifact
            </a>
          </>
        )}
        <a
          href={`#${active.thread_id}`}
          onClick={(event) => {
            event.preventDefault();
            void navigator.clipboard.writeText(active.thread_id);
          }}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
        >
          <ExternalLink size={16} />
          Copy thread ID
        </a>
      </section>
    </div>
  );
}
