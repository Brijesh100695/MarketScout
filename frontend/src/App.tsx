import { lazy, Suspense, useEffect, useState } from "react";
import {
  NavLink,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import {
  Activity,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  FileText,
  History,
  Info,
  LayoutDashboard,
  Menu,
  PlusCircle,
  Settings,
  Workflow,
} from "lucide-react";
import { Logo } from "./components/Logo";
import { api } from "./lib/api";
import { NewResearchPage } from "./pages/NewResearchPage";
import { OverviewPage } from "./pages/OverviewPage";
import type {
  DashboardSummary,
  HistorySession,
  ResearchResponse,
} from "./types/api";

const AboutPage = lazy(() =>
  import("./pages/AboutPage").then((module) => ({ default: module.AboutPage })),
);
const HistoryPage = lazy(() =>
  import("./pages/HistoryPage").then((module) => ({
    default: module.HistoryPage,
  })),
);
const SessionDetailsPage = lazy(() =>
  import("./pages/SessionDetailsPage").then((module) => ({
    default: module.SessionDetailsPage,
  })),
);
const InsightsPage = lazy(() =>
  import("./pages/InsightsPage").then((module) => ({
    default: module.InsightsPage,
  })),
);
const ReportsPage = lazy(() =>
  import("./pages/ReportsPage").then((module) => ({
    default: module.ReportsPage,
  })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((module) => ({
    default: module.SettingsPage,
  })),
);
const WorkflowPage = lazy(() =>
  import("./pages/WorkflowPage").then((module) => ({
    default: module.WorkflowPage,
  })),
);

const navigation = [
  ["Overview", "/", LayoutDashboard],
  ["New research", "/research", PlusCircle],
  ["Research history", "/history", History],
  ["Market insights", "/insights", BarChart3],
  ["Agent workflow", "/workflow", Workflow],
  ["Reports", "/reports", FileText],
  ["Settings", "/settings", Settings],
  ["About MarketScout", "/about", Info],
] as const;
const recentKey = "marketscout.activeThreadId";
const themeKey = "marketscout.theme";

export default function App() {
  const navigate = useNavigate();
  const [active, setActive] = useState<ResearchResponse | null>(null);
  const [sessions, setSessions] = useState<HistorySession[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [dark, setDark] = useState(
    () => localStorage.getItem(themeKey) === "dark",
  );
  const refreshPersistedData = async () => {
    const [nextSessions, nextDashboard] = await Promise.all([
      api.history(),
      api.dashboard(),
    ]);
    setSessions(nextSessions);
    setDashboard(nextDashboard);
    return { nextSessions, nextDashboard };
  };
  const loadSession = async (threadId: string) => {
    const response = await api.getStatus(threadId);
    setActive(response);
    localStorage.setItem(recentKey, threadId);
    return response;
  };
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem(themeKey, dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    let stopped = false;
    let failures = 0;
    let firstSync = true;
    let timer: number | undefined;
    const synchronize = async () => {
      try {
        await api.health();
        if (stopped) return;
        setOnline(true);
        failures = 0;
        try {
          const { nextDashboard } = await refreshPersistedData();
          if (firstSync) {
            const saved = localStorage.getItem(recentKey);
            const threadId = saved || nextDashboard.latest_report_thread_id;
            if (threadId) await loadSession(threadId);
            firstSync = false;
          }
        } catch {
          /* Health is independent of dashboard metadata. */
        }
      } catch {
        if (!stopped) setOnline(false);
        failures += 1;
      } finally {
        if (!stopped)
          timer = window.setTimeout(
            synchronize,
            failures ? Math.min(30_000, 1_000 * 2 ** failures) : 15_000,
          );
      }
    };
    void synchronize();
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
    };
  }, []);
  const start = async (request: string) => {
    setBusy(true);
    try {
      const response = await api.startResearch(request);
      setActive(response);
      localStorage.setItem(recentKey, response.thread_id);
      await refreshPersistedData();
      navigate("/workflow");
    } finally {
      setBusy(false);
    }
  };
  const resume = async (answers: Record<string, unknown>) => {
    if (!active) return;
    setBusy(true);
    try {
      setActive(await api.resumeResearch(active.thread_id, answers));
      await refreshPersistedData();
    } finally {
      setBusy(false);
    }
  };
  const selectSession = async (threadId: string, destination = "/workflow") => {
    try {
      await loadSession(threadId);
      navigate(destination);
    } catch {
      setOnline(false);
    }
  };
  const side = (
    <aside
      className={`fixed inset-y-0 left-0 z-30 flex flex-col bg-navy transition-all duration-200 ${collapsed ? "w-[72px]" : "w-64"} ${mobileNav ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
    >
      <div className="flex h-16 items-center border-b border-white/10 px-4">
        <Logo compact={collapsed} />
      </div>
      <nav className="flex-1 space-y-1 p-3">
        {navigation.map(([label, to, Icon]) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setMobileNav(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition ${isActive ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"}`
            }
          >
            <Icon size={18} />
            <span className={collapsed ? "hidden" : ""}>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div
          className={`flex items-center gap-3 rounded-md px-3 py-2 text-xs ${online ? "text-emerald-300" : "text-rose-300"}`}
        >
          <span
            className={`h-2 w-2 rounded-full ${online ? "bg-emerald-400" : "bg-rose-400"}`}
          />
          <span className={collapsed ? "hidden" : ""}>
            {online ? "Backend connected" : "Backend unavailable"}
          </span>
        </div>
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="hidden w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm text-slate-300 hover:bg-white/5 lg:flex"
        >
          {collapsed ? (
            <ChevronRight size={18} />
          ) : (
            <>
              <ChevronLeft size={18} />
              Collapse sidebar
            </>
          )}
        </button>
      </div>
    </aside>
  );
  return (
    <div className="min-h-screen bg-canvas text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {side}
      {mobileNav && (
        <button
          aria-label="Close navigation"
          onClick={() => setMobileNav(false)}
          className="fixed inset-0 z-20 bg-slate-950/40 lg:hidden"
        />
      )}
      <main
        className={`min-h-screen transition-[margin] duration-200 ${collapsed ? "lg:ml-[72px]" : "lg:ml-64"}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 dark:border-slate-800 dark:bg-slate-900 lg:px-8">
          <button
            onClick={() => setMobileNav(true)}
            className="rounded-md p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 lg:hidden"
          >
            <Menu size={20} />
          </button>
          <div className="hidden items-center gap-2 text-sm text-slate-500 lg:flex">
            <Activity size={16} />
            Persistent LangGraph research
          </div>
          <button
            onClick={() => setDark(!dark)}
            className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            {dark ? "Light mode" : "Dark mode"}
          </button>
        </div>
        <div className="mx-auto max-w-7xl p-5 sm:p-8">
          <Suspense
            fallback={<p className="text-sm text-slate-500">Loading page…</p>}
          >
            <Routes>
              <Route
                path="/"
                element={
                  <OverviewPage
                    sessions={sessions}
                    dashboard={dashboard}
                    online={online}
                    onSelect={selectSession}
                  />
                }
              />
              <Route
                path="/research"
                element={<NewResearchPage active={active} onStart={start} />}
              />
              <Route
                path="/history"
                element={
                  <HistoryPage
                    sessions={sessions}
                    onSelect={selectSession}
                    onRefresh={refreshPersistedData}
                  />
                }
              />
              <Route
                path="/history/:threadId"
                element={
                  <SessionDetailsPage
                    active={active}
                    sessions={sessions}
                    onLoad={async (threadId) => {
                      await loadSession(threadId);
                    }}
                    onSelect={selectSession}
                  />
                }
              />
              <Route
                path="/insights"
                element={
                  <InsightsPage
                    active={active}
                    sessions={sessions}
                    onSelect={selectSession}
                  />
                }
              />
              <Route
                path="/workflow"
                element={
                  <WorkflowPage active={active} busy={busy} onResume={resume} />
                }
              />
              <Route
                path="/reports"
                element={
                  <ReportsPage
                    active={active}
                    sessions={sessions}
                    onSelect={selectSession}
                  />
                }
              />
              <Route
                path="/settings"
                element={
                  <SettingsPage dark={dark} setDark={setDark} online={online} />
                }
              />
              <Route path="/about" element={<AboutPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </div>
      </main>
    </div>
  );
}
