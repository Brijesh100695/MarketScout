import type { HistorySession } from "../types/api";

export function ResearchSessionPicker({
  sessions,
  selectedThreadId,
  onSelect,
}: {
  sessions: HistorySession[];
  selectedThreadId?: string;
  onSelect: (threadId: string) => void;
}) {
  const reports = sessions.filter((session) => session.report_available && session.real_data);
  if (reports.length === 0) return <p className="text-sm text-slate-500">No source-backed completed report is available yet.</p>;
  return <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Research session<select value={selectedThreadId && reports.some((item) => item.thread_id === selectedThreadId) ? selectedThreadId : reports[0].thread_id} onChange={(event) => onSelect(event.target.value)} className="mt-1 block w-full max-w-xl rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900">{reports.map((session) => <option key={session.thread_id} value={session.thread_id}>{session.original_request} · {session.job_count} jobs · {new Date(session.updated_at).toLocaleDateString()}</option>)}</select></label>;
}
