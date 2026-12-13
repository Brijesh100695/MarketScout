import type { ExecutionStatus } from "../types/api";

const labels: Partial<Record<ExecutionStatus, string>> = {
  completed: "Completed",
  waiting_for_clarification: "Waiting for your input",
  waiting_for_approval: "Waiting for approval",
  failed: "Failed",
  planning_search: "Planning search",
  fetching_jobs: "Fetching jobs",
  retrying_search: "Retrying search",
  analyzing_market: "Analyzing market",
  generating_report: "Generating report",
  configuration_required: "Configuration required",
};

export function StatusBadge({ status }: { status?: ExecutionStatus }) {
  const styles: Partial<Record<ExecutionStatus, string>> = {
    completed: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300",
    waiting_for_clarification: "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300",
    waiting_for_approval: "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300",
    failed: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-400/10 dark:text-rose-300",
    configuration_required: "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${styles[status ?? "created"] ?? "bg-slate-100 text-slate-600 ring-slate-500/15 dark:bg-slate-800 dark:text-slate-300"}`}>
      {labels[status ?? "created"] ?? "In progress"}
    </span>
  );
}
