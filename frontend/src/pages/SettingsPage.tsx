import { useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, MonitorCog, Moon, RefreshCw, Sun } from "lucide-react";
import { ApiError, api } from "../lib/api";
import type { IntegrationStatus, ProviderStatus } from "../types/api";

function ProviderPill({ status }: { status: ProviderStatus["status"] }) {
  const connected = status === "connected";
  const pending = status === "not_configured" || status === "not_verified" || status === "configuration_pending";
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${connected ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" : pending ? "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300" : "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300"}`}>{connected ? <CheckCircle2 size={14} /> : <CircleAlert size={14} />}{status.replaceAll("_", " ")}</span>;
}

export function SettingsPage({ dark, setDark, online }: { dark: boolean; setDark: (value: boolean) => void; online: boolean }) {
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState<"gemini" | "adzuna" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadIntegrations = async () => {
    setLoading(true);
    try { setIntegrations(await api.integrations()); setError(null); }
    catch (requestError) { setError(requestError instanceof ApiError ? requestError.message : "Could not read integration status."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void loadIntegrations(); }, []);
  const testProvider = async (provider: "gemini" | "adzuna") => {
    setTesting(provider);
    try {
      const result = provider === "gemini" ? await api.testGemini() : await api.testAdzuna();
      setIntegrations((current) => current ? { ...current, [provider]: result } : null);
      setError(null);
    } catch (requestError) { setError(requestError instanceof ApiError ? requestError.message : "Connection test could not start."); }
    finally { setTesting(null); }
  };
  const providerRow = (name: string, provider: "gemini" | "adzuna", status: ProviderStatus, buttonLabel: string, disabled: boolean) => <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-medium text-slate-900 dark:text-white">{name}</h3><ProviderPill status={status.status} /></div><p className="mt-1 text-sm text-slate-500">{status.message}</p>{status.model && <p className="mt-1 text-xs text-slate-500">Selected model: {status.model}</p>}{typeof status.api_calls === "number" && <p className="mt-1 text-xs text-slate-500">Recorded Adzuna API calls: {status.api_calls}</p>}</div><button onClick={() => void testProvider(provider)} disabled={testing !== null || disabled} className="rounded-md bg-blue-700 px-3 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">{testing === provider ? "Testing…" : buttonLabel}</button></div>;
  return <div className="mx-auto max-w-3xl space-y-6"><header><p className="text-sm font-medium text-blue-700 dark:text-blue-400">Settings</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">Application preferences</h1></header><section className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900"><div className="flex items-center justify-between gap-6 p-5"><div className="flex gap-3"><div className="rounded-md bg-slate-100 p-2 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{dark ? <Moon size={18} /> : <Sun size={18} />}</div><div><h2 className="font-medium text-slate-900 dark:text-white">Appearance</h2><p className="mt-1 text-sm text-slate-500">Saved locally in this browser.</p></div></div><button onClick={() => setDark(!dark)} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-700">Use {dark ? "light" : "dark"} mode</button></div><div className="flex items-center justify-between gap-6 p-5"><div className="flex gap-3"><div className="rounded-md bg-slate-100 p-2 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><MonitorCog size={18} /></div><div><h2 className="font-medium text-slate-900 dark:text-white">Backend connection</h2><p className="mt-1 text-sm text-slate-500">{online ? "Connected to FastAPI at 127.0.0.1:8000." : "Not connected. Start the backend before research."}</p></div></div><span className={`text-sm font-medium ${online ? "text-emerald-600" : "text-rose-600"}`}>{online ? "Connected" : "Unavailable"}</span></div><div className="space-y-4 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-medium text-slate-900 dark:text-white">API integrations</h2><p className="mt-1 text-sm text-slate-500">Tests run only from the backend. Keys are never sent to or shown in this browser.</p></div><button onClick={() => void loadIntegrations()} disabled={loading} className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-60 dark:border-slate-700"><RefreshCw size={16} className={loading ? "animate-spin" : ""} />Refresh</button></div>{error && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}{integrations && <div className="divide-y divide-slate-100 rounded-md border border-slate-200 dark:divide-slate-800 dark:border-slate-800">{providerRow("Google Gemini", "gemini", integrations.gemini, "Test connection", integrations.gemini.status === "not_configured")}{providerRow("Adzuna Jobs API", "adzuna", integrations.adzuna, "Run one-request test", integrations.adzuna.status === "configuration_pending")}</div>}<p className="text-xs text-slate-500">The Adzuna test uses one cached query; repeated testing should not consume another call while cache is valid.</p><p className="text-xs text-slate-500">MarketScout frontend v0.3.0</p></div></section></div>;
}
