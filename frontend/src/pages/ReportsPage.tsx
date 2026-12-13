import { useEffect, useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import {
  BarChart3,
  Check,
  Clipboard,
  Download,
  FileDown,
  Printer,
  Search,
  TableProperties,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../lib/api";
import { Unavailable } from "../components/Unavailable";
import { ResearchSessionPicker } from "../components/ResearchSessionPicker";
import {
  classifyExperience,
  countBands,
  csvEscape,
  requestedExperience,
  salaryHistogram,
  salaryStatistics,
} from "../lib/reporting";
import type {
  HistorySession,
  MarketBrief,
  ResearchResponse,
} from "../types/api";

type TabId =
  | "summary"
  | "salary"
  | "skills"
  | "companies"
  | "experience"
  | "locations"
  | "listings"
  | "recommendations"
  | "methodology"
  | "sources";
const tabs: Array<[TabId, string]> = [
  ["summary", "Executive summary"],
  ["salary", "Salary analysis"],
  ["skills", "Skills"],
  ["companies", "Hiring companies"],
  ["experience", "Experience"],
  ["locations", "Locations"],
  ["listings", "Job listings"],
  ["recommendations", "AI recommendations"],
  ["methodology", "Methodology"],
  ["sources", "Sources"],
];
const chartPalette = [
  "#2563eb",
  "#0f766e",
  "#7c3aed",
  "#d97706",
  "#db2777",
  "#64748b",
];
const money = (value: number | null, currency: string | null) =>
  value === null
    ? "Not available"
    : `${currency ?? ""} ${Math.round(value).toLocaleString()}`.trim();

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail?: string;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
        {value}
      </p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </section>
  );
}
function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex h-64 items-center justify-center rounded border border-dashed border-slate-300 text-center text-sm text-slate-500 dark:border-slate-700">
      {label}
    </div>
  );
}
function RankedChart({
  title,
  data,
  sampleLabel,
}: {
  title: string;
  data: Array<{ name: string; count: number }>;
  sampleLabel?: string;
}) {
  if (!data.length)
    return (
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-semibold">{title}</h2>
        <EmptyChart label="No observed records are available for this chart." />
      </section>
    );
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4">
        <h2 className="font-semibold text-slate-900 dark:text-white">
          {title}
        </h2>
        {sampleLabel && (
          <p className="mt-1 text-xs text-slate-500">{sampleLabel}</p>
        )}
      </div>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data.slice(0, 10)}
            layout="vertical"
            margin={{ left: 8, right: 16 }}
          >
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis type="number" allowDecimals={false} />
            <YAxis
              dataKey="name"
              type="category"
              width={105}
              tick={{ fontSize: 11 }}
            />
            <Tooltip />
            <Bar dataKey="count" fill="#2563eb" radius={[3, 3, 3, 3]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
function BulletList({
  values,
  empty = "Not available",
}: {
  values: string[];
  empty?: string;
}) {
  return values.length ? (
    <ul className="space-y-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
      {values.map((value, index) => (
        <li key={`${value}-${index}`} className="flex gap-2">
          <Check size={16} className="mt-1 shrink-0 text-emerald-600" />
          {value}
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-slate-500">{empty}</p>
  );
}

export function ReportsPage({
  active,
  sessions,
  onSelect,
}: {
  active: ResearchResponse | null;
  sessions: HistorySession[];
  onSelect: (threadId: string, destination?: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<TabId>("summary");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<
    "title" | "company" | "experience" | "salary"
  >("title");
  const [page, setPage] = useState(0);
  const [comparisonId, setComparisonId] = useState("");
  const [comparison, setComparison] = useState<MarketBrief | null>(null);
  const [trace, setTrace] = useState<Awaited<
    ReturnType<typeof api.trace>
  > | null>(null);
  const [copied, setCopied] = useState(false);
  const brief = active?.state.structured_market_brief;
  const postings = active?.state.unique_job_postings ?? [];
  const target =
    requestedExperience(active?.state.experience_level) ??
    requestedExperience(brief?.search_plan.experience_keywords.join(" "));
  const classified = useMemo(
    () =>
      postings.map((posting) => ({
        posting,
        experience: classifyExperience(posting),
      })),
    [postings],
  );
  const targetPostings = target
    ? classified
        .filter((item) => item.experience === target)
        .map((item) => item.posting)
    : postings;
  const allSalary = useMemo(() => salaryStatistics(postings), [postings]);
  const targetSalary = useMemo(
    () => salaryStatistics(targetPostings),
    [targetPostings],
  );
  const experienceData = useMemo(() => countBands(postings), [postings]);
  const scopeWasBroadened =
    Boolean(
      brief?.warnings.some((warning) => /broaden|retry|partial/i.test(warning)),
    ) ||
    Boolean(
      trace?.retry_timeline.some(
        (item) =>
          item.plan?.location !== active?.state.location ||
          item.plan?.experience_keywords.length === 0,
      ),
    );
  const picker = (
    <ResearchSessionPicker
      sessions={sessions}
      selectedThreadId={active?.thread_id}
      onSelect={(threadId) => void onSelect(threadId, "/reports")}
    />
  );
  useEffect(() => {
    setPage(0);
    setTab("summary");
    if (!active?.thread_id) {
      setTrace(null);
      return;
    }
    void api
      .trace(active.thread_id)
      .then(setTrace)
      .catch(() => setTrace(null));
  }, [active?.thread_id]);
  useEffect(() => {
    if (!comparisonId) {
      setComparison(null);
      return;
    }
    void api
      .getReport(comparisonId)
      .then((response) => setComparison(response.brief))
      .catch(() => setComparison(null));
  }, [comparisonId]);
  if (!active || !brief || !active.state.markdown_report)
    return (
      <div className="space-y-6">
        <header>
          <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
            Market reports
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">
            Report library
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Choose a source-backed completed session to view its validated
            brief.
          </p>
        </header>
        {picker}
        <Unavailable
          feature="Market reports"
          detail="The selected session has no validated source-backed report. Choose a completed report above; no placeholder report is shown."
        />
      </div>
    );
  const analysis = brief.observed_analysis;
  const salaryCoverage = analysis.total_unique_jobs
    ? Math.round((allSalary.count / analysis.total_unique_jobs) * 100)
    : 0;
  const listed = classified
    .filter(({ posting, experience }) =>
      `${posting.title} ${posting.company ?? ""} ${posting.location ?? ""} ${experience}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "experience"
        ? a.experience.localeCompare(b.experience)
        : sort === "salary"
          ? (b.posting.salary_min ?? b.posting.salary_max ?? -1) -
            (a.posting.salary_min ?? a.posting.salary_max ?? -1)
          : String(a.posting[sort] ?? "").localeCompare(
              String(b.posting[sort] ?? ""),
            ),
    );
  const perPage = 10;
  const visible = listed.slice(page * perPage, page * perPage + perPage);
  const downloadCsv = () => {
    const rows = [
      [
        "Title",
        "Company",
        "Location",
        "Experience classification",
        "Employment type",
        "Salary min",
        "Salary max",
        "Currency",
        "Posting date",
        "Source",
        "Original job link",
      ],
      ...classified.map(({ posting, experience }) =>
        [
          posting.title,
          posting.company,
          posting.location,
          experience,
          posting.employment_type,
          posting.salary_min,
          posting.salary_max,
          posting.currency,
          posting.posting_date,
          posting.source,
          posting.source_url,
        ].map(csvEscape),
      ),
    ];
    const blob = new Blob([rows.map((row) => row.join(",")).join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `marketscout-${active.thread_id}-job-data.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const downloadPdf = () => {
    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    const lines = [
      "MarketScout market research report",
      `Generated: ${new Date(brief.generated_at).toLocaleString()}`,
      "",
      `Research request: ${brief.research_request}`,
      `Search scope: ${brief.search_plan.query} | ${brief.search_plan.location ?? "all locations"} | ${brief.search_plan.country}`,
      "",
      `Unique jobs analyzed: ${analysis.total_unique_jobs}`,
      `Companies identified: ${analysis.companies_identified}`,
      `Reported salary records: ${allSalary.count} (${salaryCoverage}% coverage)`,
      `Average reported salary: ${money(allSalary.average, allSalary.currency)}`,
      "",
      "Observed top skills:",
      ...analysis.top_skills.map((item) => `• ${item.name}: ${item.count}`),
      "",
      "Data limitations:",
      ...brief.data_limitations.map((item) => `• ${item}`),
      "",
      "Source references are available in the JSON/Markdown exports and dashboard.",
    ];
    pdf.text(pdf.splitTextToSize(lines.join("\n"), 500), 48, 54);
    pdf.save(`marketscout-${active.thread_id}-report.pdf`);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(active.state.markdown_report ?? "");
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const comparisonWarning =
    comparison &&
    (comparison.search_plan.country !== brief.search_plan.country ||
      comparison.search_plan.location !== brief.search_plan.location ||
      comparison.search_plan.experience_keywords.join("|") !==
        brief.search_plan.experience_keywords.join("|") ||
      comparison.observed_analysis.salary_statistics.currency !==
        analysis.salary_statistics.currency);
  return (
    <div className="space-y-6 print:space-y-4">
      <style>{`@media print { .no-print { display: none !important; } main { margin: 0 !important; } }`}</style>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
            Validated market report
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">
            Job market research dashboard
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-500">
            Observed metrics are calculated from persisted, validated Adzuna
            postings. Gemini content is labelled as interpretation.
          </p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <a
            href={api.downloadUrl(active.thread_id, "json")}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"
          >
            <Download size={16} />
            JSON
          </a>
          <a
            href={api.downloadUrl(active.thread_id, "markdown")}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"
          >
            <Download size={16} />
            Markdown
          </a>
          <button
            onClick={downloadCsv}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"
          >
            <TableProperties size={16} />
            CSV
          </button>
          <button
            onClick={downloadPdf}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"
          >
            <FileDown size={16} />
            PDF
          </button>
          <button
            onClick={() => void copy()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"
          >
            <Clipboard size={16} />
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700"
          >
            <Printer size={16} />
            Print
          </button>
        </div>
      </header>
      <div className="no-print">{picker}</div>
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Original request
            </p>
            <p className="mt-1 font-medium text-slate-900 dark:text-white">
              {brief.research_request}
            </p>
            <p className="mt-4 text-xs font-medium uppercase tracking-wide text-slate-500">
              Final executed scope
            </p>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
              {brief.search_plan.query} ·{" "}
              {brief.search_plan.location ?? "All locations"} ·{" "}
              {brief.search_plan.country} ·{" "}
              {brief.search_plan.experience_keywords.join(", ") ||
                "No experience keyword"}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-slate-500">Generated</dt>
              <dd className="mt-1 font-medium">
                {new Date(brief.generated_at).toLocaleString()}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Status</dt>
              <dd className="mt-1 font-medium capitalize">
                {active.status.replaceAll("_", " ")}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Retrieved / unique</dt>
              <dd className="mt-1 font-medium">
                {active.state.retrieved_job_postings?.length ?? postings.length}{" "}
                / {postings.length}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Retries</dt>
              <dd className="mt-1 font-medium">
                {active.state.retry_count ?? trace?.retry_count ?? 0}
              </dd>
            </div>
          </dl>
        </div>
        {scopeWasBroadened && (
          <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            Search retries broadened at least one soft constraint.
            Target-specific figures below use only conservatively classified{" "}
            {target ?? "matching"} postings; broader market figures retain all
            returned jobs.
          </p>
        )}
      </section>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Unique jobs"
          value={analysis.total_unique_jobs}
          detail="Validated, deduplicated postings"
        />
        <Metric label="Companies" value={analysis.companies_identified} />
        <Metric
          label="Salary records"
          value={allSalary.count}
          detail={`${salaryCoverage}% of unique postings`}
        />
        <Metric
          label="Average reported salary"
          value={money(allSalary.average, allSalary.currency)}
          detail="All-experience market sample"
        />
        <Metric
          label="Median salary"
          value={money(allSalary.median, allSalary.currency)}
        />
        <Metric
          label="Salary range"
          value={
            allSalary.minimum === null
              ? "Not available"
              : `${money(allSalary.minimum, allSalary.currency)} – ${money(allSalary.maximum, allSalary.currency)}`
          }
        />
        <Metric
          label="Target-matching jobs"
          value={target ? targetPostings.length : "Not scoped"}
          detail={
            target
              ? `${target} classification only`
              : "No explicit experience target"
          }
        />
        <Metric
          label="Target salary records"
          value={target ? targetSalary.count : "Not scoped"}
          detail={
            target ? "Not mixed with other levels" : "No target requested"
          }
        />
      </div>
      <nav
        className="no-print flex gap-2 overflow-x-auto border-b border-slate-200 pb-3 dark:border-slate-800"
        aria-label="Report sections"
      >
        {tabs.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium ${tab === id ? "bg-blue-700 text-white" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "summary" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">
              Executive summary{" "}
              <span className="text-xs font-normal text-slate-500">
                Gemini interpretation
              </span>
            </h2>
            <p className="mt-3 text-sm leading-7 text-slate-600 dark:text-slate-300">
              {brief.market_summary ??
                "Gemini interpretation was unavailable for this report. Observed statistics remain available in the other sections."}
            </p>
          </section>
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">Observed demand signals</h2>
            <div className="mt-3">
              <BulletList
                values={brief.demand_signals}
                empty="No qualitative demand signals were generated."
              />
            </div>
          </section>
          <RankedChart
            title="Top technical skills"
            data={analysis.top_skills}
            sampleLabel={`Observed across ${analysis.total_unique_jobs} unique postings`}
          />
          <RankedChart
            title="Top hiring companies"
            data={analysis.top_companies}
            sampleLabel="Company names present in the returned records"
          />
        </div>
      )}
      {tab === "salary" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <RankedChart
            title="Reported salary distribution"
            data={salaryHistogram(postings)}
            sampleLabel={`${allSalary.count} records; bins contain midpoint values only. ${allSalary.currency ?? "Currency unavailable"}.`}
          />
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">Target-specific salary guardrail</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
              {target
                ? `Only ${targetPostings.length} conservatively classified ${target} postings are included below. Unknown, senior, lead, and mid-level roles are excluded.`
                : "No explicit experience target was detected, so this report presents the broader market sample only."}
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-slate-500">Target average</dt>
                <dd className="mt-1 font-semibold">
                  {target
                    ? money(targetSalary.average, targetSalary.currency)
                    : "Not scoped"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Target median</dt>
                <dd className="mt-1 font-semibold">
                  {target
                    ? money(targetSalary.median, targetSalary.currency)
                    : "Not scoped"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Target range</dt>
                <dd className="mt-1 font-semibold">
                  {target && targetSalary.minimum !== null
                    ? `${money(targetSalary.minimum, targetSalary.currency)} – ${money(targetSalary.maximum, targetSalary.currency)}`
                    : "Not available"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Coverage</dt>
                <dd className="mt-1 font-semibold">
                  {target
                    ? `${targetPostings.length ? Math.round((targetSalary.count / targetPostings.length) * 100) : 0}%`
                    : "Not scoped"}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}
      {tab === "skills" && (
        <RankedChart
          title="Technical skill frequency"
          data={analysis.top_skills}
          sampleLabel="Programmatic keyword frequency from validated title and description text."
        />
      )}
      {tab === "companies" && (
        <RankedChart
          title="Hiring company distribution"
          data={analysis.top_companies}
          sampleLabel="Only postings with a named company are counted."
        />
      )}
      {tab === "experience" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">
              Conservative experience classification
            </h2>
            <div className="mt-4 h-72">
              {experienceData.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={experienceData}
                      dataKey="count"
                      nameKey="name"
                      outerRadius={95}
                      label
                    >
                      {experienceData.map((item, index) => (
                        <Cell
                          key={item.name}
                          fill={chartPalette[index % chartPalette.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart label="No classifiable experience evidence." />
              )}
            </div>
          </section>
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">Accuracy note</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
              Classification uses role titles first and only supported
              description evidence second. A missing or ambiguous signal remains{" "}
              <b>unknown</b>; it is never counted as entry-level. Lead includes
              principal, staff, architect, manager, and director roles.
            </p>
            <div className="mt-5 space-y-2">
              {experienceData.map((item) => (
                <div className="flex justify-between text-sm" key={item.name}>
                  <span className="capitalize">{item.name}</span>
                  <b>{item.count}</b>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
      {tab === "locations" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <RankedChart
            title="Geographic distribution"
            data={analysis.location_distribution}
            sampleLabel="Exact locations returned by Adzuna."
          />
          <RankedChart
            title="Employment types"
            data={analysis.employment_types}
            sampleLabel="Only where the API supplied an employment type."
          />
        </div>
      )}
      {tab === "listings" && (
        <section className="rounded-lg border border-slate-200 bg-white shadow-card dark:border-slate-800 dark:bg-slate-900">
          <div className="no-print flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row dark:border-slate-800">
            <label className="relative flex-1">
              <Search
                size={16}
                className="absolute left-3 top-2.5 text-slate-400"
              />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(0);
                }}
                placeholder="Search title, company, location, or experience"
                className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="title">Sort: title</option>
              <option value="company">Sort: company</option>
              <option value="experience">Sort: experience</option>
              <option value="salary">Sort: salary</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-950">
                <tr>
                  {[
                    "Job title",
                    "Company",
                    "Location",
                    "Experience",
                    "Type",
                    "Reported salary",
                    "Posted",
                    "Source",
                  ].map((heading) => (
                    <th className="px-4 py-3" key={heading}>
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visible.map(({ posting, experience }) => (
                  <tr key={posting.job_id}>
                    <td className="max-w-56 px-4 py-3 font-medium text-slate-900 dark:text-white">
                      {posting.title}
                    </td>
                    <td className="px-4 py-3">
                      {posting.company ?? "Unavailable"}
                    </td>
                    <td className="px-4 py-3">
                      {posting.location ?? "Unavailable"}
                    </td>
                    <td className="px-4 py-3 capitalize">{experience}</td>
                    <td className="px-4 py-3">
                      {posting.employment_type ?? "Unavailable"}
                    </td>
                    <td className="px-4 py-3">
                      {posting.salary_min === null &&
                      posting.salary_max === null
                        ? "Unavailable"
                        : `${money(posting.salary_min, posting.currency)}${posting.salary_max !== null ? ` – ${money(posting.salary_max, posting.currency)}` : ""}`}
                    </td>
                    <td className="px-4 py-3">
                      {posting.posting_date
                        ? new Date(posting.posting_date).toLocaleDateString()
                        : "Unavailable"}
                    </td>
                    <td className="px-4 py-3">
                      {posting.source_url ? (
                        <a
                          className="text-blue-700 underline dark:text-blue-300"
                          href={posting.source_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Adzuna
                        </a>
                      ) : (
                        "Unavailable"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="no-print flex items-center justify-between p-4 text-sm">
            <span className="text-slate-500">
              {listed.length} matching persisted postings
            </span>
            <div className="flex gap-2">
              <button
                disabled={page === 0}
                onClick={() => setPage((current) => current - 1)}
                className="rounded border border-slate-300 px-3 py-1.5 disabled:opacity-50 dark:border-slate-700"
              >
                Previous
              </button>
              <span className="px-2 py-1.5">
                {page + 1} / {Math.max(1, Math.ceil(listed.length / perPage))}
              </span>
              <button
                disabled={(page + 1) * perPage >= listed.length}
                onClick={() => setPage((current) => current + 1)}
                className="rounded border border-slate-300 px-3 py-1.5 disabled:opacity-50 dark:border-slate-700"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      )}
      {tab === "recommendations" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">AI recommendations</h2>
            <div className="mt-4">
              <BulletList
                values={brief.recommendations}
                empty="No Gemini recommendations were generated for this report."
              />
            </div>
          </section>
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">Observed versus interpretation</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
              Counts, distributions, salaries, and source references are
              calculated from listings. The summary, demand signals, and
              recommendations are Gemini interpretation constrained to those
              observed statistics.
            </p>
          </section>
        </div>
      )}
      {tab === "methodology" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">Methodology</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
              {brief.methodology}
            </p>
            <h3 className="mt-5 font-medium">Transparency</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div>
                <dt className="text-slate-500">Clarifications</dt>
                <dd>
                  {Object.keys(active.state.clarification_responses ?? {})
                    .length
                    ? Object.entries(active.state.clarification_responses ?? {})
                        .map(([key, value]) => `${key}: ${value}`)
                        .join(" · ")
                    : "None recorded"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Approved plan</dt>
                <dd>
                  {active.state.search_approval_status ?? "Not available"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Executed queries</dt>
                <dd>
                  {trace?.retry_timeline
                    .map((item) => item.plan?.query)
                    .filter(Boolean)
                    .join(" → ") ?? brief.search_plan.query}
                </dd>
              </div>
            </dl>
          </section>
          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-semibold">Limitations and warnings</h2>
            <div className="mt-4">
              <BulletList
                values={[
                  ...brief.data_limitations,
                  ...brief.warnings,
                  ...(active.state.warnings ?? []),
                ]}
                empty="No additional limitations were recorded."
              />
            </div>
          </section>
        </div>
      )}
      {tab === "sources" && (
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-semibold">Source references</h2>
          <p className="mt-1 text-sm text-slate-500">
            Adzuna listing URLs recorded with the validated report. Open links
            may change as source listings expire.
          </p>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm">
            {brief.source_references.map((url) => (
              <li key={url} className="break-all">
                <a
                  className="text-blue-700 underline dark:text-blue-300"
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {url}
                </a>
              </li>
            ))}
          </ol>
          {!brief.source_references.length && (
            <p className="mt-4 text-sm text-slate-500">
              No source URLs were returned for this report.
            </p>
          )}
        </section>
      )}
      <section className="no-print rounded-lg border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-blue-700 dark:text-blue-400">
              Report comparison
            </p>
            <h2 className="mt-1 font-semibold">
              Compare two validated research sessions
            </h2>
          </div>
          <BarChart3 className="text-slate-400" />
        </div>
        <select
          value={comparisonId}
          onChange={(event) => setComparisonId(event.target.value)}
          className="mt-4 w-full max-w-xl rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">Select another completed report</option>
          {sessions
            .filter(
              (session) =>
                session.real_data && session.thread_id !== active.thread_id,
            )
            .map((session) => (
              <option value={session.thread_id} key={session.thread_id}>
                {session.original_request} ·{" "}
                {new Date(session.updated_at).toLocaleDateString()}
              </option>
            ))}
        </select>
        {comparison && (
          <div className="mt-5">
            {comparisonWarning && (
              <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
                These samples are not directly comparable: scope, experience
                filters, location/country, date, or currency differs. Treat the
                comparison as directional only.
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label="Current jobs" value={analysis.total_unique_jobs} />
              <Metric
                label="Compared jobs"
                value={comparison.observed_analysis.total_unique_jobs}
              />
              <Metric
                label="Current avg salary"
                value={money(allSalary.average, allSalary.currency)}
              />
              <Metric
                label="Compared avg salary"
                value={money(
                  comparison.observed_analysis.salary_statistics.average,
                  comparison.observed_analysis.salary_statistics.currency,
                )}
              />
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <RankedChart
                title="Current top skills"
                data={analysis.top_skills}
              />
              <RankedChart
                title="Compared top skills"
                data={comparison.observed_analysis.top_skills}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
