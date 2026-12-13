import { useEffect, useMemo, useState } from "react";
import {
  Archive,
  Bookmark,
  CheckCircle2,
  Clipboard,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  History,
  RotateCcw,
  Search,
  Star,
  Workflow,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import type { HistorySession } from "../types/api";

const pageSize = 8;
type Sort = "updated" | "newest" | "oldest" | "jobs";
const isPaused = (status: string) =>
  status === "waiting_for_clarification" || status === "waiting_for_approval";

function Card({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail?: string;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold text-slate-950 dark:text-white">
        {value}
      </p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </section>
  );
}

export function HistoryPage({
  sessions,
  onSelect,
  onRefresh,
}: {
  sessions: HistorySession[];
  onSelect: (threadId: string, destination?: string) => Promise<void>;
  onRefresh: () => Promise<unknown>;
}) {
  const navigate = useNavigate();
  const [allSessions, setAllSessions] = useState<HistorySession[]>(sessions);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [report, setReport] = useState("all");
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [experience, setExperience] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<Sort>("updated");
  const [page, setPage] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = async () => {
    try {
      setAllSessions(await api.historyAll());
      await onRefresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load persisted sessions.",
      );
    }
  };
  useEffect(() => {
    void reload();
  }, []); // The all-history endpoint is read-only and includes archived rows.
  const summary = useMemo(
    () => ({
      total: allSessions.filter((item) => !item.archived).length,
      completed: allSessions.filter(
        (item) => !item.archived && item.status === "completed",
      ).length,
      paused: allSessions.filter(
        (item) => !item.archived && item.status === "waiting_for_clarification",
      ).length,
      approval: allSessions.filter(
        (item) => !item.archived && item.status === "waiting_for_approval",
      ).length,
      failed: allSessions.filter(
        (item) => !item.archived && item.status === "failed",
      ).length,
      partial: allSessions.filter(
        (item) =>
          !item.archived &&
          item.status === "completed" &&
          item.job_count > 0 &&
          item.job_count < 20,
      ).length,
    }),
    [allSessions],
  );
  const filtered = useMemo(
    () =>
      allSessions
        .filter((item) => {
          const date = new Date(item.created_at);
          const haystack =
            `${item.original_request} ${item.display_name ?? ""} ${item.thread_id} ${item.job_role ?? ""} ${item.requested_location ?? ""} ${item.actual_location ?? ""} ${item.experience_level ?? ""}`.toLowerCase();
          return (
            (status === "all" || item.status === status) &&
            (report === "all" ||
              (report === "available"
                ? item.report_available && item.real_data
                : !item.report_available)) &&
            (!role ||
              (item.job_role ?? "")
                .toLowerCase()
                .includes(role.toLowerCase())) &&
            (!location ||
              `${item.requested_location ?? ""} ${item.actual_location ?? ""}`
                .toLowerCase()
                .includes(location.toLowerCase())) &&
            (!experience ||
              (item.experience_level ?? "")
                .toLowerCase()
                .includes(experience.toLowerCase())) &&
            (!from || date >= new Date(`${from}T00:00:00`)) &&
            (!to || date <= new Date(`${to}T23:59:59`)) &&
            haystack.includes(query.toLowerCase())
          );
        })
        .sort((a, b) =>
          sort === "jobs"
            ? b.job_count - a.job_count
            : sort === "newest"
              ? new Date(b.created_at).getTime() -
                new Date(a.created_at).getTime()
              : sort === "oldest"
                ? new Date(a.created_at).getTime() -
                  new Date(b.created_at).getTime()
                : new Date(b.updated_at).getTime() -
                  new Date(a.updated_at).getTime(),
        ),
    [
      allSessions,
      experience,
      from,
      location,
      query,
      report,
      role,
      sort,
      status,
      to,
    ],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice(page * pageSize, page * pageSize + pageSize);
  useEffect(
    () => setPage(0),
    [query, status, report, role, location, experience, from, to, sort],
  );
  const update = async (
    session: HistorySession,
    metadata: {
      display_name?: string;
      bookmarked?: boolean;
      archived?: boolean;
    },
  ) => {
    setBusyId(session.thread_id);
    setError(null);
    try {
      await api.updateSessionMetadata(session.thread_id, metadata);
      await reload();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to update session metadata.",
      );
    } finally {
      setBusyId(null);
    }
  };
  const rename = (session: HistorySession) => {
    const value = window.prompt(
      "Research session display name",
      session.display_name ?? session.original_request,
    );
    if (value !== null) void update(session, { display_name: value });
  };
  const archive = (session: HistorySession) => {
    if (
      window.confirm(
        `Archive “${session.display_name ?? session.original_request}”? The LangGraph checkpoint and reports will be preserved.`,
      )
    )
      void update(session, { archived: true });
  };
  const duplicate = (session: HistorySession) =>
    navigate(
      `/research?prompt=${encodeURIComponent(session.original_request)}`,
    );
  const copy = async (threadId: string) => {
    try {
      await navigator.clipboard.writeText(threadId);
    } catch {
      setError("The browser did not allow copying the thread ID.");
    }
  };
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
            Research session management
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">
            Research history
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">
            A read-only view of persisted LangGraph sessions, plus reversible
            organization metadata. Archiving never deletes a checkpoint or
            report.
          </p>
        </div>
        <Link
          to="/research"
          className="rounded-md bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          New research
        </Link>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <Card label="Active sessions" value={summary.total} />
        <Card label="Completed" value={summary.completed} />
        <Card
          label="Paused"
          value={summary.paused}
          detail="Awaiting clarification"
        />
        <Card label="Awaiting approval" value={summary.approval} />
        <Card label="Failed" value={summary.failed} />
        <Card
          label="Partial / limited"
          value={summary.partial}
          detail="Completed with fewer than 20 jobs"
        />
      </div>
      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="relative xl:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 text-slate-400"
              size={16}
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search request, display name, role, location, or thread ID"
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">All statuses</option>
            <option value="completed">Completed</option>
            <option value="waiting_for_clarification">
              Paused: clarification
            </option>
            <option value="waiting_for_approval">Paused: approval</option>
            <option value="failed">Failed</option>
          </select>
          <select
            value={report}
            onChange={(event) => setReport(event.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">All reports</option>
            <option value="available">Report available</option>
            <option value="missing">No report</option>
          </select>
          <input
            value={role}
            onChange={(event) => setRole(event.target.value)}
            placeholder="Job role"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="Requested or actual location"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            value={experience}
            onChange={(event) => setExperience(event.target.value)}
            placeholder="Experience level"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as Sort)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="updated">Recently updated</option>
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="jobs">Most unique jobs</option>
          </select>
          <label className="text-xs text-slate-500">
            From
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <label className="text-xs text-slate-500">
            To
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-md bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"
          >
            {error}
          </p>
        )}
      </section>
      <section className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white shadow-card dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        {visible.map((session) => (
          <article key={session.thread_id} className="flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate font-semibold text-slate-900 dark:text-white">
                    {session.display_name || session.original_request}
                  </h2>
                  {session.bookmarked && (
                    <Star size={15} className="fill-amber-400 text-amber-500" />
                  )}
                  {session.archived && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      Archived
                    </span>
                  )}
                  <StatusBadge status={session.status} />
                </div>
                {session.display_name && (
                  <p className="mt-1 truncate text-sm text-slate-500">
                    {session.original_request}
                  </p>
                )}
                <p className="mt-2 text-xs text-slate-500">
                  Created {new Date(session.created_at).toLocaleString()} ·
                  Updated {new Date(session.updated_at).toLocaleString()} ·{" "}
                  {session.job_count} unique / {session.retrieved_count ?? 0}{" "}
                  retrieved · Retry count {session.retry_count ?? 0}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Role: {session.job_role ?? "Unavailable"} · Requested:{" "}
                  {session.requested_location ?? "Unavailable"} · Executed:{" "}
                  {session.actual_location ?? "Unavailable"} · Experience:{" "}
                  {session.experience_level ?? "Unavailable"}
                </p>
                {session.real_data && (
                  <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 size={14} />
                    Source-backed validated report
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() =>
                  void onSelect(
                    session.thread_id,
                    `/history/${session.thread_id}`,
                  )
                }
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              >
                <FolderOpen size={16} />
                Details
              </button>
              <button
                onClick={() =>
                  void onSelect(
                    session.thread_id,
                    isPaused(session.status) ? "/workflow" : "/workflow",
                  )
                }
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              >
                <Workflow size={16} />
                {isPaused(session.status) ? "Resume" : "Workflow"}
              </button>
              {session.report_available && (
                <button
                  onClick={() => void onSelect(session.thread_id, "/reports")}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
                >
                  <FileText size={16} />
                  Report
                </button>
              )}
              <button
                disabled={busyId === session.thread_id}
                onClick={() => rename(session)}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700"
              >
                Rename
              </button>
              <button
                disabled={busyId === session.thread_id}
                onClick={() =>
                  void update(session, { bookmarked: !session.bookmarked })
                }
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700"
              >
                <Bookmark
                  size={16}
                  className={
                    session.bookmarked ? "fill-blue-600 text-blue-600" : ""
                  }
                />
                {session.bookmarked ? "Unbookmark" : "Bookmark"}
              </button>
              {session.archived ? (
                <button
                  disabled={busyId === session.thread_id}
                  onClick={() => void update(session, { archived: false })}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700"
                >
                  <RotateCcw size={16} />
                  Restore
                </button>
              ) : (
                <button
                  disabled={busyId === session.thread_id}
                  onClick={() => archive(session)}
                  className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-slate-700"
                >
                  <Archive size={16} />
                  Archive
                </button>
              )}
              <button
                onClick={() => duplicate(session)}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              >
                <Copy size={16} />
                Duplicate
              </button>
              <button
                onClick={() => void copy(session.thread_id)}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              >
                <Clipboard size={16} />
                Copy ID
              </button>
              {session.report_available && (
                <>
                  <a
                    href={api.downloadUrl(session.thread_id, "json")}
                    className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
                  >
                    <Download size={16} />
                    JSON
                  </a>
                  <a
                    href={api.assessmentSampleUrl(session.thread_id)}
                    className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
                  >
                    <ExternalLink size={16} />
                    Sample artifact
                  </a>
                </>
              )}
            </div>
          </article>
        ))}
        {visible.length === 0 && (
          <div className="p-10 text-center">
            <History className="mx-auto mb-3 text-slate-400" />
            <p className="font-medium text-slate-800 dark:text-slate-100">
              No persisted sessions match these filters
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Adjust a filter or start a new research request.
            </p>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-slate-100 p-4 text-sm dark:border-slate-800">
          <span className="text-slate-500">
            {filtered.length} matching sessions
          </span>
          <div className="flex gap-2">
            <button
              disabled={page === 0}
              onClick={() => setPage((current) => current - 1)}
              className="rounded border border-slate-300 px-3 py-1.5 disabled:opacity-50 dark:border-slate-700"
            >
              Previous
            </button>
            <span className="px-2 py-1.5 text-slate-500">
              {page + 1} / {pages}
            </span>
            <button
              disabled={page >= pages - 1}
              onClick={() => setPage((current) => current + 1)}
              className="rounded border border-slate-300 px-3 py-1.5 disabled:opacity-50 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
