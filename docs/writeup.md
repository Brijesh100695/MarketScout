# MarketScout technical write-up

## 1. Architecture

MarketScout is a lightweight talent-market research application. Its React and TypeScript frontend provides research, clarification, approval, history, workflow, insight, and report views, while FastAPI is the only browser-facing backend; provider credentials never enter frontend code. FastAPI compiles a LangGraph `StateGraph` around a JSON-serializable `TypedDict` containing requirements, search plan, postings, retry count, warnings, analysis, and report fields.

The graph has explicit nodes and conditional edges for request understanding, clarification, planning, approval, retrieval, validation, refinement, analysis, and reporting. LangChain uses Gemini for structured extraction, plan generation, tool selection, and qualitative interpretation. Adzuna is a real LangChain `@tool` bound to Gemini before retrieval. Its adapter normalizes records, caches identical requests, tracks outbound calls, and retains source URLs. SQLite `SqliteSaver` persists checkpoints by `thread_id`; a separate registry stores presentation metadata. Python computes numerical facts, then Pydantic validates a single `MarketBrief` used for both JSON and Markdown.

## 2. Human-in-the-loop

For vague requests, intake identifies missing role, location, or experience information and creates at most three targeted questions. The clarification node calls LangGraph `interrupt()`, creating a durable pause rather than frontend-only state. FastAPI resumes the same checkpoint with `Command(resume=...)` and the original `thread_id`, so refreshes and backend recreation recover the session. Blank answers route back to clarification instead of silently producing a broad plan.

MarketScout also pauses before external retrieval when approval is enabled. Users may approve or submit a constrained plan edit, making expected API usage visible before quota is consumed. Completed sessions cannot be resumed accidentally.

## 3. Failure modes

The workflow is bounded. When validated postings are below the configured threshold, conditional routing refines the plan at most twice: first by removing the experience keyword, then by broadening location with a warning. If results remain limited, it returns a transparent partial report. Network failures, invalid credentials, rate limits, malformed tool responses, and unavailable Gemini structured output become sanitized errors or warnings rather than leaked provider messages.

Records are deduplicated by job ID or source URL and checked against confirmed role, location, and experience evidence. Confirmed mismatches are excluded; uncertain records are identified. Missing salaries are never inferred. Disclosure percentage is always shown, but average, median, P25, P75, and a recommended salary band require a single known currency and pay period; unknown or mixed periods make those values unavailable. The brief includes deterministic insights with High, Medium, or Low confidence and supporting-posting counts. It emits exactly one directional hiring outlook, explicitly limited to advertised demand rather than candidate supply or time-to-hire. Boundary-aware skill matching merges Postgres and PostgreSQL without counting Java inside JavaScript. Job descriptions are untrusted Gemini input.

## 4. What's next

The next assessment-focused improvement is analysis for datasets above 200 postings, using tested LangGraph `Send` aggregation while retaining correct deduplication and global percentiles. Production deployment would replace local SQLite with managed durable persistence, retain cache and rate-limit controls, add observability, and use environment-specific CORS and secrets management. Future capabilities include richer skill ontologies, posting-recency analysis, reliable pay-period normalization where a source supports it, preference memory, and comparable-session analysis.
