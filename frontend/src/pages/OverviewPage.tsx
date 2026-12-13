import { Activity, CircleCheck, Clock3, Database, Files, Plus, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusBadge } from "../components/StatusBadge";
import type { DashboardSummary, HistorySession } from "../types/api";

const examples = [
  "Analyze React developer jobs in Bengaluru.",
  "Compare Python and Java developer demand.",
  "Research AI Engineer jobs in London.",
  "Find the most demanded skills for backend developers.",
];

export function OverviewPage({
  sessions,
  dashboard,
  online,
  onSelect,
}: {
  sessions: HistorySession[];
  dashboard: DashboardSummary | null;
  online: boolean;
  onSelect: (threadId: string, destination?: string) => Promise<void>;
}) {
  const stats = dashboard
    ? [
        { label: "Research sessions", value: dashboard.total_sessions, icon: Activity },
        { label: "Validated reports", value: dashboard.validated_reports, icon: CircleCheck },
        { label: "Needs input", value: dashboard.pending_clarifications + dashboard.pending_approvals, icon: Clock3 },
        { label: "Cumulative analyzed", value: dashboard.cumulative_analyzed_postings, icon: Database },
      ]
    : [];
  const latestReport = dashboard?.latest_report_thread_id;
  return <div className="space-y-7">
    <section className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-7 sm:flex-row sm:items-end dark:border-slate-800">
      <div><p className="text-sm font-medium text-blue-700 dark:text-blue-400">MarketScout</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">Understand the market. Make informed decisions.</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500 dark:text-slate-400">Research job-market questions through a persistent, human-in-the-loop workflow.</p></div>
      <Link to="/research" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"><Plus size={16} />Start new research</Link>
    </section>
    {!dashboard ? <p className="rounded-md border border-dashed border-slate-300 p-5 text-sm text-slate-500 dark:border-slate-700">Loading persisted research activity…</p> : <>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stats.map(({ label, value, icon: Icon }) => <article key={label} className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between"><p className="text-sm text-slate-500 dark:text-slate-400">{label}</p><Icon size={18} className="text-slate-400" /></div><p className="mt-4 text-3xl font-semibold text-slate-950 dark:text-white">{value}</p></article>)}</section>
      <section className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
        <article className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900"><div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-slate-900 dark:text-white">Recent research</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Only source-backed sessions are counted in market totals.</p></div><Link to="/history" className="text-sm font-medium text-blue-700 hover:text-blue-800 dark:text-blue-400">View history</Link></div>{sessions.length === 0 ? <p className="rounded-md border border-dashed border-slate-300 p-5 text-sm text-slate-500 dark:border-slate-700">No research sessions yet. Start with a question to create your first session.</p> : <div className="divide-y divide-slate-100 dark:divide-slate-800">{sessions.slice(0, 5).map((session) => <button type="button" onClick={() => void onSelect(session.thread_id, session.report_available ? "/reports" : "/workflow")} key={session.thread_id} className="flex w-full gap-3 py-3 text-left"><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{session.original_request}</p><p className="mt-1 text-xs text-slate-500">{new Date(session.updated_at).toLocaleString()} · {session.job_count} unique jobs{session.real_data ? " · validated" : ""}</p></div><StatusBadge status={session.status} /></button>)}</div>}</article>
        <aside className="space-y-5 rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900"><div><div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900 dark:text-white">Connection</h2><span className={`h-2.5 w-2.5 rounded-full ${online ? "bg-emerald-500" : "bg-rose-500"}`} /></div><p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{online ? "FastAPI backend is reachable." : "Backend unavailable. Start it with .\\start.ps1."}</p></div><div className="rounded-md bg-slate-50 p-3 dark:bg-slate-800/60"><div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100"><Files size={16} />Globally unique postings</div><p className="mt-1 text-2xl font-semibold">{dashboard.globally_unique_postings}</p><p className="mt-1 text-xs text-slate-500">Deduplicated across validated sessions; cumulative total may be higher.</p></div><div className="rounded-md border border-slate-200 p-3 dark:border-slate-700"><div className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100"><ShieldCheck size={16} />Latest validated report</div>{latestReport ? <button type="button" onClick={() => void onSelect(latestReport, "/reports")} className="mt-2 text-sm font-medium text-blue-700 hover:text-blue-800 dark:text-blue-400">Open report</button> : <p className="mt-2 text-sm text-slate-500">No validated report is available yet.</p>}</div><div><h3 className="text-sm font-semibold text-slate-900 dark:text-white">Try a question</h3><div className="mt-3 space-y-2">{examples.map((example) => <Link key={example} to={`/research?prompt=${encodeURIComponent(example)}`} className="block rounded-md border border-slate-200 px-3 py-2 text-sm leading-5 text-slate-600 hover:border-blue-300 hover:text-blue-700 dark:border-slate-700 dark:text-slate-300">{example}</Link>)}</div></div></aside>
      </section>
    </>}
  </div>;
}
