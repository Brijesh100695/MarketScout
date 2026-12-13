import type {
  DashboardSummary,
  ExecutionTrace,
  HistorySession,
  IntegrationStatus,
  ProviderStatus,
  ReportResponse,
  ResearchResponse,
} from "../types/api";

const baseUrl = (
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000"
).replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const timeout = new AbortController();
  const timer = window.setTimeout(() => timeout.abort(), 20_000);
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      signal: timeout.signal,
      headers: { "Content-Type": "application/json", ...init?.headers },
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = payload?.detail;
      throw new ApiError(
        typeof detail === "string"
          ? detail
          : "The request could not be completed.",
        response.status,
      );
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("The backend request timed out. Please try again.");
    }
    throw new ApiError(
      "Cannot reach the backend. Confirm that FastAPI is running on port 8000.",
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export const api = {
  health: () => request<{ status: string; service: string }>("/health"),
  startResearch: (researchRequest: string) =>
    request<ResearchResponse>("/api/research/start", {
      method: "POST",
      body: JSON.stringify({ request: researchRequest }),
    }),
  resumeResearch: (threadId: string, responses: Record<string, unknown>) =>
    request<ResearchResponse>(
      `/api/research/${encodeURIComponent(threadId)}/resume`,
      {
        method: "POST",
        body: JSON.stringify({ responses }),
      },
    ),
  getStatus: async (threadId: string) => {
    const response = await request<ResearchResponse>(
      `/api/research/${encodeURIComponent(threadId)}/status`,
    );
    return {
      ...response,
      thread_id: response.thread_id || threadId,
      interrupts: response.interrupts ?? [],
    };
  },
  history: async () => {
    const response = await request<{ sessions: HistorySession[] }>(
      "/api/research/history",
    );
    return response.sessions;
  },
  historyAll: async () => {
    const response = await request<{ sessions: HistorySession[] }>(
      "/api/research/history/all",
    );
    return response.sessions;
  },
  updateSessionMetadata: (
    threadId: string,
    update: { display_name?: string; bookmarked?: boolean; archived?: boolean },
  ) =>
    request<{ session: HistorySession }>(
      `/api/research/${encodeURIComponent(threadId)}/metadata`,
      {
        method: "PATCH",
        body: JSON.stringify(update),
      },
    ),
  dashboard: () => request<DashboardSummary>("/api/research/dashboard"),
  integrations: () => request<IntegrationStatus>("/api/integrations/status"),
  testGemini: () =>
    request<ProviderStatus>("/api/integrations/gemini/test", {
      method: "POST",
    }),
  testAdzuna: () =>
    request<ProviderStatus>("/api/integrations/adzuna/test", {
      method: "POST",
    }),
  getReport: (threadId: string) =>
    request<ReportResponse>(
      `/api/research/${encodeURIComponent(threadId)}/report`,
    ),
  trace: (threadId: string) =>
    request<ExecutionTrace>(
      `/api/research/${encodeURIComponent(threadId)}/trace`,
    ),
  downloadUrl: (threadId: string, format: "json" | "markdown") =>
    `${baseUrl}/api/research/${encodeURIComponent(threadId)}/download/${format}`,
  traceDownloadUrl: (threadId: string) =>
    `${baseUrl}/api/research/${encodeURIComponent(threadId)}/download/trace`,
  assessmentSampleUrl: (threadId: string) =>
    `${baseUrl}/api/research/${encodeURIComponent(threadId)}/download/assessment-sample`,
};
