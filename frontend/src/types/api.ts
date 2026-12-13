export type ExecutionStatus =
  | "created"
  | "analyzing_request"
  | "waiting_for_clarification"
  | "planning_search"
  | "waiting_for_approval"
  | "fetching_jobs"
  | "retrying_search"
  | "analyzing_market"
  | "generating_report"
  | "configuration_required"
  | "completed"
  | "failed";

export interface ClarifyingQuestion {
  field: "job_role" | "location" | "experience_level";
  question: string;
}

export interface SearchPlan {
  query: string;
  location: string | null;
  country: string;
  experience_keywords: string[];
  results_per_page: number;
  max_pages: number;
}

export interface JobPosting {
  job_id: string;
  title: string;
  company: string | null;
  location: string | null;
  description: string;
  salary_min: number | null;
  salary_max: number | null;
  currency: string | null;
  employment_type: string | null;
  posting_date: string | null;
  source_url: string | null;
  source: "Adzuna";
}

export interface RankedMetric {
  name: string;
  count: number;
}

export interface SalaryStatistics {
  count: number;
  disclosure_percentage?: number;
  average: number | null;
  median: number | null;
  percentile_25?: number | null;
  percentile_75?: number | null;
  minimum: number | null;
  maximum: number | null;
  currency: string | null;
}

export interface MarketAnalysis {
  total_unique_jobs: number;
  companies_identified: number;
  top_skills: RankedMetric[];
  top_companies: RankedMetric[];
  common_titles: RankedMetric[];
  employment_types: RankedMetric[];
  location_distribution: RankedMetric[];
  experience_requirements: RankedMetric[];
  salary_statistics: SalaryStatistics;
}

export interface MarketBrief {
  research_request: string;
  generated_at: string;
  search_plan: SearchPlan;
  observed_analysis: MarketAnalysis;
  market_summary: string | null;
  demand_signals: string[];
  recommendations: string[];
  data_limitations: string[];
  methodology: string;
  source_references: string[];
  warnings: string[];
}

export interface ResearchState {
  session_id?: string;
  original_request?: string;
  extracted_requirements?: Record<string, unknown>;
  job_role?: string | null;
  location?: string | null;
  experience_level?: string | null;
  missing_information?: string[];
  clarifying_questions?: ClarifyingQuestion[];
  clarification_responses?: Record<string, string>;
  search_plan?: SearchPlan | null;
  search_approval_status?:
    "not_requested" | "pending" | "approved" | "rejected";
  retrieved_job_postings?: JobPosting[];
  unique_job_postings?: JobPosting[];
  retry_count?: number;
  structured_market_brief?: MarketBrief | null;
  markdown_report?: string | null;
  analysis_results?: MarketAnalysis | null;
  api_errors?: Array<{ category: string; message: string }>;
  execution_status?: ExecutionStatus;
  warnings?: string[];
}

export interface InterruptPayload {
  kind?: "clarification" | "search_approval";
  questions?: ClarifyingQuestion[];
  thread_message?: string;
  plan?: SearchPlan;
  [key: string]: unknown;
}

export interface ResearchResponse {
  thread_id: string;
  status: ExecutionStatus;
  state: ResearchState;
  interrupts: InterruptPayload[];
}

export interface HistorySession {
  thread_id: string;
  original_request: string;
  status: ExecutionStatus;
  job_count: number;
  retrieved_count?: number;
  report_available?: boolean;
  real_data?: boolean;
  display_name?: string | null;
  bookmarked?: boolean;
  archived?: boolean;
  archived_at?: string | null;
  job_role?: string | null;
  requested_location?: string | null;
  actual_location?: string | null;
  experience_level?: string | null;
  retry_count?: number;
  created_at: string;
  updated_at: string;
}

export interface DashboardSummary {
  total_sessions: number;
  completed_sessions: number;
  pending_clarifications: number;
  pending_approvals: number;
  cumulative_analyzed_postings: number;
  globally_unique_postings: number;
  validated_reports: number;
  latest_report_thread_id: string | null;
  recent_activity: HistorySession[];
}

export type ProviderConnectionStatus =
  | "connected"
  | "not_configured"
  | "not_verified"
  | "invalid_api_key"
  | "rate_limited"
  | "unsupported_model"
  | "network_error"
  | "configuration_pending"
  | "failed";

export interface ProviderStatus {
  status: ProviderConnectionStatus;
  message: string;
  model?: string | null;
  api_calls?: number | null;
}

export interface IntegrationStatus {
  gemini: ProviderStatus;
  adzuna: ProviderStatus;
}

export interface ReportResponse {
  thread_id: string;
  brief: MarketBrief;
  markdown: string;
}

export type TraceLevel =
  "INFO" | "SUCCESS" | "WARNING" | "ERROR" | "TOOL" | "HITL" | "RETRY";

export interface ExecutionTrace {
  thread_id: string;
  status: ExecutionStatus;
  checkpoint_count: number;
  first_checkpoint_at: string | null;
  last_checkpoint_at: string | null;
  original_request?: string;
  original_constraints?: Record<string, unknown>;
  effective_search_plan?: SearchPlan | null;
  clarification_questions: ClarifyingQuestion[];
  clarification_responses: Record<string, string>;
  approval_status?: string;
  retry_count: number;
  retrieved_jobs: number;
  unique_jobs: number;
  tool_calls: Array<{
    tool: string;
    status: string;
    postings_returned: number;
  }>;
  steps: Array<{
    node: string;
    checkpoint_id?: string | null;
    status: string;
    started_at: string | null;
    completed_at: string | null;
    input_summary: Record<string, unknown>;
    output_summary: Record<string, unknown>;
    routing_next?: string[];
  }>;
  events: Array<{
    timestamp: string | null;
    level: TraceLevel;
    node: string;
    message: string;
  }>;
  retry_timeline: Array<{
    attempt: number;
    timestamp: string | null;
    plan: SearchPlan | null;
    retry_count: number;
    reason: string | null;
  }>;
  api_request_count: number | null;
  cache_hits: number | null;
  llm_token_usage: number | null;
  warnings: string[];
  api_errors: Array<{ category: string; message: string }>;
}
