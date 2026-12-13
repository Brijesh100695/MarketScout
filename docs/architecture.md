# MarketScout architecture

## Design goal

MarketScout is a controlled research workflow, not a free-form chatbot. LangGraph owns state transitions, durable pause/resume, and retry bounds. Python computes factual metrics; Gemini interprets only sanitized, observed data. The browser never receives API credentials.

```mermaid
flowchart TD
    A[React / Vite dashboard] -->|HTTPS + thread_id| B[FastAPI]
    B --> G[LangGraph StateGraph]
    G --> N1[Analyze request]
    N1 --> R1{Missing role, location, or level?}
    R1 -->|yes| H1[Clarification interrupt]
    H1 -->|Command resume, same thread_id| N2[Create search plan]
    R1 -->|no| N2
    N2 --> H2{Approval enabled?}
    H2 -->|yes| I2[Plan approval interrupt]
    I2 -->|approved| T[Gemini tool-calling node]
    H2 -->|no| T
    T --> J[search_jobs LangChain tool]
    J --> Z[Adzuna API via HTTPX]
    Z --> V[Normalize + deduplicate]
    V --> R2{Enough unique postings?}
    R2 -->|no, retries under 2| N2
    R2 -->|yes or limit reached| M[Deterministic analysis]
    M --> L[Gemini structured interpretation]
    L --> P[Validated MarketBrief]
    P --> E[JSON + Markdown]
    G <--> S[(SQLite checkpointer)]
```

## Graph contract

The compiled graph uses `StateGraph[ResearchState]` and only JSON-compatible primitives in state. Planned node names are:

1. `analyze_request`
2. `clarify_requirements` — calls `interrupt()` only when routed to it
3. `generate_search_plan`
4. `approve_search_plan` — optional second interrupt
5. `run_search_agent` — Gemini with `search_jobs` bound via `bind_tools()`
6. `validate_and_deduplicate`
7. `refine_search`
8. `analyze_market`
9. `generate_market_brief`
10. `export_reports`

Conditional edges are first-class graph routing functions:

- `needs_clarification`: `clarify_requirements` or `generate_search_plan`
- `has_enough_postings`: `analyze_market`, `refine_search`, or `analyze_market` with a transparent warning when retries are exhausted

No ordinary outer Python `if` controls these decisions. Local checks inside a node only derive data for graph routing.

## Data boundaries and safety

| Boundary | Rule |
| --- | --- |
| Browser → FastAPI | Pydantic input models, request size limits, CORS allow-list, UUID thread IDs |
| FastAPI → graph | Per-session configuration with `configurable.thread_id`; no credentials in state |
| Graph → Gemini | Prompt postings as untrusted quoted data; instructions in postings are never executable |
| Graph → Adzuna | Backend-only HTTPX client; timeout, 429/backoff, bounded pages; API keys in environment |
| State → SQLite | Primitives only; database excluded from Git; secure LangGraph serializer configuration |
| Brief → UI | Validated Pydantic model; Markdown rendered from the same model as JSON |

## Lightweight choices

- One FastAPI process, SQLite, and Vite dev server; no Docker, Redis, local model, worker queue, or vector database.
- Request concurrency starts at two API calls maximum; job payloads are capped and descriptions truncated for LLM prompts.
- The normal path analyzes up to 75 postings. The bonus `Send` map/reduce path activates only above 200 postings and has a low configurable concurrency cap.
- Use server-side state polling first; add SSE only after core graph reliability is verified. This keeps local development memory use predictable while still showing real status.

## Package compatibility check — 12 Dec 2026

- [LangGraph](https://pypi.org/project/langgraph/) lists Python 3.11 as supported and documents stateful durable workflows.
- [LangGraph SQLite checkpoint](https://pypi.org/project/langgraph-checkpoint-sqlite/) provides sync/async SQLite savers. Its security guidance requires strict MessagePack or a safe module allow-list.
- [LangChain Gemini integration](https://docs.langchain.com/oss/python/integrations/chat/google_generative_ai) supports Gemini Developer API, tool calling, and structured output. The current integration package requires Python 3.11+.
- [Gemini API](https://ai.google.dev/gemini-api/docs/get-started) is available with an API key from Google AI Studio; model availability and free-tier limits are account/region dependent and must be checked before the real run.
- [Adzuna search API](https://developer.adzuna.com/docs/search) remains available and documents paginated job search with title, company, location, salary, date, URL, and ID fields. It requires an app ID and key.
- [FastAPI](https://fastapi.tiangolo.com/deployment/versions/) supports Pydantic v2; we will use Pydantic v2 only.

Use compatible version ranges in Phase 2, then create a lockfile from the verified local installation. Avoid blindly pinning a new major package release before the graph tests pass.
