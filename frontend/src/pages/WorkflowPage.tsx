import { useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  type ReactFlowInstance,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ChevronDown, ChevronUp, Download, Maximize2, RefreshCw, RotateCcw } from "lucide-react";
import { ApprovalPanel } from "../components/ApprovalPanel";
import { ClarificationPanel } from "../components/ClarificationPanel";
import { ResearchSessionPicker } from "../components/ResearchSessionPicker";
import { Unavailable } from "../components/Unavailable";
import { api } from "../lib/api";
import { isInterrupted } from "../lib/research";
import { classifyExperience, requestedExperience } from "../lib/reporting";
import type {
  ExecutionTrace,
  HistorySession,
  ResearchResponse,
  TraceLevel,
} from "../types/api";

type StageStatus =
  "completed" | "running" | "waiting" | "pending" | "skipped" | "failed";
const nodeCatalog = [
  ["START", "START", "Graph entry"],
  [
    "analyze_request",
    "Understand request",
    "Extract constraints and decide if clarification is needed.",
  ],
  [
    "clarify_requirements",
    "Clarification",
    "Durable Human-in-the-Loop interrupt.",
  ],
  [
    "generate_search_plan",
    "Search planning",
    "Create a bounded Jobs API plan.",
  ],
  [
    "approve_search_plan",
    "Plan approval",
    "Durable approval/edit interrupt before quota use.",
  ],
  ["fetch_jobs", "Fetch postings", "Gemini invokes the bound Adzuna tool."],
  [
    "validate_and_deduplicate_jobs",
    "Validate jobs",
    "Normalize and deduplicate source-backed postings.",
  ],
  [
    "refine_search",
    "Refine & retry",
    "Broaden only within the two-retry limit.",
  ],
  [
    "analyze_market",
    "Market analysis",
    "Calculate observed facts programmatically.",
  ],
  [
    "generate_report",
    "Generate brief",
    "Validate Pydantic report and render Markdown.",
  ],
  ["END", "END", "Terminal graph state"],
] as const;
const edges: Edge[] = [
  ["START", "analyze_request"],
  ["analyze_request", "clarify_requirements", "missing constraints"],
  ["analyze_request", "generate_search_plan", "sufficient constraints"],
  ["clarify_requirements", "generate_search_plan"],
  ["generate_search_plan", "approve_search_plan", "approval required"],
  ["generate_search_plan", "fetch_jobs", "approved / optional"],
  ["approve_search_plan", "fetch_jobs"],
  ["fetch_jobs", "validate_and_deduplicate_jobs"],
  ["validate_and_deduplicate_jobs", "refine_search", "insufficient results"],
  ["refine_search", "fetch_jobs", "max 2 retries"],
  ["validate_and_deduplicate_jobs", "analyze_market", "enough / partial"],
  ["analyze_market", "generate_report"],
  ["generate_report", "END"],
].map(([source, target, label]) => ({
  id: `${source}-${target}`,
  source,
  target,
  label,
  animated: target === "fetch_jobs" && source === "refine_search",
}));
const positions = [
  [0, 160],
  [150, 160],
  [330, 40],
  [330, 280],
  [520, 280],
  [710, 280],
  [900, 280],
  [900, 70],
  [1090, 280],
  [1280, 280],
  [1470, 280],
];
const colors: Record<StageStatus, string> = {
  completed: "#059669",
  running: "#2563eb",
  waiting: "#d97706",
  pending: "#94a3b8",
  skipped: "#64748b",
  failed: "#e11d48",
};
const levelColor: Record<TraceLevel, string> = {
  INFO: "text-slate-500",
  SUCCESS: "text-emerald-600",
  WARNING: "text-amber-600",
  ERROR: "text-rose-600",
  TOOL: "text-blue-600",
  HITL: "text-violet-600",
  RETRY: "text-orange-600",
};

function duration(start?: string | null, end?: string | null) {
  if (!start || !end) return "Not available";
  return `${Math.max(0, new Date(end).getTime() - new Date(start).getTime()) / 1000}s`;
}

export function WorkflowPage({
  active,
  busy,
  onResume,
}: {
  active: ResearchResponse | null;
  busy: boolean;
  onResume: (answers: Record<string, unknown>) => Promise<void>;
}) {
  const [trace, setTrace] = useState<ExecutionTrace | null>(null);
  const [sessions, setSessions] = useState<HistorySession[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [listView, setListView] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [flowInstance, setFlowInstance] = useState<ReactFlowInstance | null>(null);
  const [filter, setFilter] = useState<"all" | TraceLevel>("all");
  const [nodeFilter, setNodeFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const graphRef = useRef<HTMLDivElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const threadId = active?.thread_id;
  const waiting = isInterrupted(active);
  const loadTrace = async () => {
    if (!threadId) return;
    try {
      const result = await api.trace(threadId);
      setTrace(result);
      setLastSynced(new Date());
      setError(null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Execution trace could not be loaded.",
      );
    }
  };
  useEffect(() => {
    void api
      .history()
      .then(setSessions)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    void loadTrace();
  }, [threadId]);
  useEffect(() => {
    if (!flowInstance || listView) return;
    const frame = window.requestAnimationFrame(() => {
      flowInstance.fitView({ padding: 0.2, duration: 220, maxZoom: 1.05 });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [flowInstance, listView, threadId, trace?.last_checkpoint_at]);
  useEffect(() => {
    if (
      !threadId ||
      !active ||
      ["completed", "failed", "configuration_required"].includes(active.status)
    )
      return;
    const timer = window.setInterval(() => void loadTrace(), 6_000);
    return () => window.clearInterval(timer);
  }, [threadId, active?.status]);
  const stage = (id: string): StageStatus => {
    if (id === "START") return "completed";
    if (id === "END")
      return active?.status === "completed" ? "completed" : "pending";
    const actual = trace?.steps.filter((step) => step.node === id).at(-1);
    if (actual?.status === "waiting") return "waiting";
    if (actual?.status === "running") return "running";
    if (actual) return "completed";
    if (active?.status === "failed" && id === "fetch_jobs") return "failed";
    return "pending";
  };
  const observedTransitions = useMemo(() => {
    const transitions = new Set<string>();
    const executed =
      trace?.steps.map((step) =>
        step.node === "__start__" ? "START" : step.node,
      ) ?? [];
    for (let index = 0; index < executed.length - 1; index += 1) {
      transitions.add(`${executed[index]}-${executed[index + 1]}`);
    }
    return transitions;
  }, [trace?.steps]);
  const flowEdges = edges.map((edge) => ({
    ...edge,
    style: observedTransitions.has(edge.id)
      ? { stroke: colors.completed, strokeWidth: 2.5 }
      : { stroke: "#94a3b8", strokeWidth: 1.2 },
    labelStyle: { fill: "#475569", fontSize: 10 },
  }));
  const flowNodes: Node[] = nodeCatalog.map(([id, label, purpose], index) => ({
    id,
    position: { x: positions[index][0], y: positions[index][1] },
    data: {
      label: (
        <div>
          <strong>{label}</strong>
          <br />
          <span className="text-[10px]">{stage(id)}</span>
        </div>
      ),
      purpose,
    },
    style: {
      border: `2px solid ${colors[stage(id)]}`,
      borderRadius: 8,
      minWidth: 156,
      background: stage(id) === "completed" ? "#ecfdf5" : stage(id) === "waiting" ? "#fffbeb" : "#ffffff",
      color: "#0f172a",
      fontSize: 12,
    },
  }));
  const selected = selectedNode
    ? trace?.steps.filter((item) => item.node === selectedNode).at(-1)
    : undefined;
  const originalExperience = typeof trace?.original_constraints?.experience_level === "string" ? trace.original_constraints.experience_level : active?.state.experience_level;
  const requestedBand = requestedExperience(originalExperience);
  const relevance = useMemo(() => {
    const postings = active?.state.unique_job_postings ?? [];
    if (!requestedBand) return { relevant: null, uncertain: null, rejected: null };
    let relevant = 0; let uncertain = 0; let rejected = 0;
    postings.forEach((posting) => {
      const band = classifyExperience(posting);
      if (band === requestedBand) relevant += 1;
      else if (band === "unknown") uncertain += 1;
      else if (requestedBand === "entry-level" && (band === "senior" || band === "lead")) rejected += 1;
      else rejected += 1;
    });
    return { relevant, uncertain, rejected };
  }, [active?.state.unique_job_postings, requestedBand]);
  const filteredEvents = (trace?.events ?? []).filter(
    (event) =>
      (filter === "all" || event.level === filter) &&
      (nodeFilter === "all" || event.node === nodeFilter) &&
      `${event.node} ${event.message}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [filteredEvents.length]);
  const pickSession = (id: string) => {
    localStorage.setItem("marketscout.activeThreadId", id);
    window.location.reload();
  };
  if (!active)
    return (
      <Unavailable
        feature="Agent workflow"
        detail="No persisted research session is selected yet. Open Research History to choose one."
      />
    );
  const fullscreen = () => {
    void graphRef.current?.requestFullscreen?.();
  };
  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
            LangGraph execution monitor
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">
            Agent workflow
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Thread <code>{active.thread_id}</code> · historical checkpoint state
            is separate from live backend health.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void loadTrace()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
          >
            <RefreshCw size={16} />
            Sync
          </button>
          <a
            href={api.traceDownloadUrl(active.thread_id)}
            className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-3 py-2 text-sm font-medium text-white"
          >
            <Download size={16} />
            Trace JSON
          </a>
        </div>
      </header>
      <ResearchSessionPicker
        sessions={sessions}
        selectedThreadId={active.thread_id}
        onSelect={pickSession}
      />
      {error && (
        <p
          role="alert"
          className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
        >
          {error}
        </p>
      )}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        {[
          ["Retrieved", trace?.retrieved_jobs ?? "—"],
          ["Unique", trace?.unique_jobs ?? "—"],
          ["Relevant", relevance.relevant ?? "Not scoped"],
          ["Uncertain", relevance.uncertain ?? "Not scoped"],
          ["Rejected", relevance.rejected ?? "Not scoped"],
          ["Retries", `${trace?.retry_count ?? 0} / 2`],
          [
            "Duration",
            duration(trace?.first_checkpoint_at, trace?.last_checkpoint_at),
          ],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-lg border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-lg font-semibold">{value}</p>
          </div>
        ))}
      </section>
      <p className="text-xs text-slate-500">
        Last synchronization:{" "}
        {lastSynced ? lastSynced.toLocaleTimeString() : "not yet synchronized"}.
        Per-session API requests, cache hits, and token usage are unavailable in
        existing checkpoints and are intentionally not estimated.
        {requestedBand ? ` Relevance is a conservative ${requestedBand} classification from persisted posting evidence; it is not a stored graph field.` : " Relevance is not scoped because the original request did not contain a recognized experience band."}
      </p>
      {waiting && active.status === "waiting_for_clarification" && (
        <ClarificationPanel response={active} busy={busy} onSubmit={onResume} />
      )}
      {waiting && active.status === "waiting_for_approval" && (
        <ApprovalPanel response={active} busy={busy} onSubmit={onResume} />
      )}
      <div className="flex gap-2">
        <button
          onClick={() => setListView(false)}
          className={`rounded-md px-3 py-2 text-sm ${!listView ? "bg-blue-700 text-white" : "border"}`}
        >
          Graph
        </button>
        <button
          onClick={() => setListView(true)}
          className={`rounded-md px-3 py-2 text-sm ${listView ? "bg-blue-700 text-white" : "border"}`}
        >
          List
        </button>
      </div>
      {!listView ? (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-col xl:flex-row">
            <div
              ref={graphRef}
              className="min-w-0"
              style={{
                height: "clamp(420px, 70vh, 560px)",
                flex: "1 0 auto",
              }}
            >
              <ReactFlow
                key={trace?.last_checkpoint_at ?? "unloaded"}
                nodes={flowNodes}
                edges={flowEdges}
                fitView
                fitViewOptions={{ padding: 0.2, maxZoom: 1.05 }}
                onInit={setFlowInstance}
                onNodeClick={(_, node) => setSelectedNode(node.id)}
              >
                <MiniMap />
                <Controls />
                <Background />
              </ReactFlow>
            </div>
            <aside className="border-t border-slate-200 bg-white text-sm dark:border-slate-800 dark:bg-slate-900 xl:w-80 xl:overflow-y-auto xl:border-l xl:border-t-0">
              <div className="flex items-center justify-between">
                <button onClick={() => setDetailsOpen((value) => !value)} className="flex flex-1 items-center justify-between p-4 text-left font-semibold" aria-expanded={detailsOpen}>
                  Node details {detailsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                <div className="flex gap-1 pr-3"><button onClick={() => flowInstance?.fitView({ padding: 0.2, duration: 180, maxZoom: 1.05 })} aria-label="Reset graph view" className="rounded p-2 hover:bg-slate-100 dark:hover:bg-slate-800"><RotateCcw size={16} /></button><button onClick={fullscreen} aria-label="Fullscreen graph" className="rounded p-2 hover:bg-slate-100 dark:hover:bg-slate-800"><Maximize2 size={16} /></button></div>
              </div>
              {detailsOpen && (
                <div className="px-4 pb-3">
                  <label className="sr-only" htmlFor="workflow-node-inspector">
                    Inspect graph node
                  </label>
                  <select
                    id="workflow-node-inspector"
                    aria-label="Inspect graph node"
                    value={selectedNode ?? ""}
                    onChange={(event) => setSelectedNode(event.target.value || null)}
                    className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="">Select a node</option>
                    {nodeCatalog.slice(1, -1).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {detailsOpen && (selected ? (
                <div className="space-y-3 p-4 pt-0">
                  <p className="font-medium">{nodeCatalog.find(([id]) => id === selected.node)?.[1] ?? selected.node}</p>
                  <p className="text-xs text-slate-500">{nodeCatalog.find(([id]) => id === selected.node)?.[2] ?? "No catalog purpose is available."}</p>
                  <p>
                    Status: <b>{selected.status}</b>
                  </p>
                  <p>Checkpoint: <code className="break-all text-xs">{selected.checkpoint_id ?? "Not exposed by this checkpoint"}</code></p>
                  <p>
                    Started:{" "}
                    {selected.started_at
                      ? new Date(selected.started_at).toLocaleString()
                      : "Not available"}
                  </p>
                  <p>
                    Duration:{" "}
                    {duration(selected.started_at, selected.completed_at)}
                  </p>
                  <details>
                    <summary>Sanitized input</summary>
                    <pre className="mt-2 overflow-auto text-xs">
                      {JSON.stringify(selected.input_summary, null, 2)}
                    </pre>
                  </details>
                  <details>
                    <summary>Output summary</summary>
                    <pre className="mt-2 overflow-auto text-xs">
                      {JSON.stringify(selected.output_summary, null, 2)}
                    </pre>
                  </details>
                  <p>Route next: <b>{selected.routing_next?.join(", ") || "Not recorded"}</b></p>
                  {selected.node === "fetch_jobs" && <p>Tool result: <b>{trace?.tool_calls.map((tool) => `${tool.tool} (${tool.postings_returned} postings)`).join(", ") || "Not recorded"}</b></p>}
                  {selected.node === "refine_search" && <p>Retry reason: <b>{trace?.warnings.find((warning) => /retry|insufficient/i.test(warning)) ?? "Not recorded"}</b></p>}
                </div>
              ) : (
                <p className="mt-4 text-slate-500">
                  Select a node to inspect its checkpoint-derived details.
                </p>
              ))}
            </aside>
          </div>
        </section>
      ) : (
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <ol className="space-y-3">
            {nodeCatalog.slice(1, -1).map(([id, label, purpose]) => (
              <li key={id} className="flex items-center gap-3">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ background: colors[stage(id)] }}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{label}</p>
                  <p className="text-xs text-slate-500">{purpose}</p>
                </div>
                <button
                  onClick={() => setSelectedNode(id)}
                  className="rounded border border-slate-200 px-2 py-1 text-xs capitalize dark:border-slate-700"
                >
                  {stage(id)}
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Search-plan comparison</h2>
          <p className="mt-3 text-sm text-slate-500">Original constraints</p>
          <pre className="mt-1 overflow-auto text-xs">
            {JSON.stringify(trace?.original_constraints ?? {}, null, 2)}
          </pre>
          <p className="mt-3 text-sm text-slate-500">Effective constraints</p>
          <pre className="mt-1 overflow-auto text-xs">
            {JSON.stringify(trace?.effective_search_plan ?? {}, null, 2)}
          </pre>
          {trace?.retry_timeline.map((attempt) => (
            <div key={attempt.attempt} className="mt-3 border-t pt-3 text-sm">
              <b>Attempt {attempt.attempt}</b> · {attempt.plan?.query} ·{" "}
              {attempt.plan?.location ?? "all locations"}
              <br />
              <span className="text-slate-500">
                {attempt.reason ?? "Original approved constraints"}
              </span>
            </div>
          ))}
        </section>
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Human-in-the-loop record</h2>
          <p className="mt-3 text-sm">
            Approval: <b>{trace?.approval_status ?? "Not available"}</b>
          </p>
          {trace?.clarification_questions.map((question) => (
            <div key={question.field} className="mt-3 text-sm">
              <p className="font-medium">{question.question}</p>
              <p className="text-slate-500">
                Answer:{" "}
                {trace.clarification_responses[question.field] ??
                  "Not answered"}
              </p>
            </div>
          ))}
          <h3 className="mt-5 font-medium">Tool evidence</h3>
          {trace?.tool_calls.map((tool) => (
            <p key={tool.tool} className="mt-2 text-sm">
              {tool.tool}: {tool.status} · {tool.postings_returned} postings
            </p>
          ))}
        </section>
      </section>
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Checkpoint-derived execution log</h2>
            <p className="mt-1 text-xs text-slate-500">
              Persisted checkpoint summaries are historical. New events appear
              only after a backend synchronization.
            </p>
          </div>
          <div className="flex gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search logs"
              className="rounded border px-2 py-1 text-sm dark:bg-slate-950"
            />
            <select
              value={filter}
              onChange={(event) =>
                setFilter(event.target.value as "all" | TraceLevel)
              }
              className="rounded border px-2 py-1 text-sm dark:bg-slate-950"
            >
              <option value="all">All levels</option>
              {(
                [
                  "INFO",
                  "SUCCESS",
                  "WARNING",
                  "ERROR",
                  "TOOL",
                  "HITL",
                  "RETRY",
                ] as TraceLevel[]
              ).map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
            <select
              value={nodeFilter}
              onChange={(event) => setNodeFilter(event.target.value)}
              className="max-w-40 rounded border px-2 py-1 text-sm dark:bg-slate-950"
              aria-label="Filter logs by node"
            >
              <option value="all">All nodes</option>
              {nodeCatalog.slice(1, -1).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div
          ref={logRef}
          className="mt-4 max-h-72 space-y-2 overflow-auto font-mono text-xs"
        >
          {filteredEvents.map((event, index) => (
            <p key={`${event.timestamp}-${index}`}>
              <span className="text-slate-400">
                {event.timestamp
                  ? new Date(event.timestamp).toLocaleTimeString()
                  : "checkpoint summary"}
              </span>{" "}
              <span className={levelColor[event.level]}>[{event.level}]</span>{" "}
              <b>{event.node}</b> {event.message}
            </p>
          ))}
          {filteredEvents.length === 0 && (
            <p className="text-slate-500">
              No persisted execution events match the filter.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
