# MarketScout requirement traceability

**Status legend:** Planned, In progress, Verified, Blocked.

This is the working checklist because the repository contains no local assessment PDF. If an official brief is later supplied, it takes precedence and this table must be reconciled before submission.

| ID | Requirement | Implementation evidence to create | Status |
| --- | --- | --- | --- |
| R1 | Genuine LangGraph `StateGraph` workflow | `backend/app/agent/graph.py`, graph tests | Verified — Phase 2 |
| R2 | Typed, JSON-serializable state | `state.py` `TypedDict`; checkpoint test | Verified — Phase 2 |
| R3 | Request analysis and clarification routing | analysis node, `route_after_analysis` test | Verified — Phase 2 |
| R4 | Genuine HITL clarification | `interrupt()`, `Command(resume=...)`, same `thread_id` test | Verified — Phase 2 |
| R5 | SQLite checkpoint persistence | `SqliteSaver`, local `data/` DB, restart/resume test | Verified — Phase 2 |
| R6 | Search plan and optional approval interrupt | plan node and approval UI | Planned |
| R7 | Legitimate public jobs API | Adzuna HTTPX client plus API health check | Planned |
| R8 | Jobs API exposed as LangChain tool | `@tool`, `llm.bind_tools`, tool-call test | Planned |
| R9 | Normalize, validate, deduplicate postings | Pydantic posting schema and unit tests | Planned |
| R10 | Insufficient-results conditional retry | threshold config, at most two retry edges | Planned |
| R11 | Quantitative market analysis | deterministic analysis service and fixtures | Planned |
| R12 | Qualitative LLM interpretation | guarded prompt, structured-output validation/retries | Planned |
| R13 | Equivalent JSON and Markdown reports | `MarketBrief` and renderers, consistency test | Planned |
| R14 | FastAPI research/report/history endpoints | start, resume, status, health, and persisted history endpoints | In progress — report/download endpoints await report graph nodes |
| R15 | React/Vite responsive dashboard | typed API client, responsive React dashboard, production build | In progress — job/report pages remain unavailable until backend support exists |
| R16 | Actual execution status | workflow page derives states from live `status`/`state`/`interrupts` responses | Verified — frontend integration |
| R17 | Two genuine sample runs committed | timestamped real API outputs in `samples/` | Blocked on credentials |
| R18 | Security and secret hygiene | `.gitignore`, `.env.example`, scan command, safe prompts | In progress |
| R19 | README, write-up, demo script | project docs | Planned |
| R20 | Free-tier deployment guidance | Render/Vercel docs and limitations | Planned |

## Requirement conflicts and decisions

1. **Product name resolved:** the application and all user-facing material use **MarketScout**. Earlier project-name references were replaced during the frontend integration.
2. **Search-plan approval:** it is labelled bonus, while the mandatory workflow says “Optional Human Approval.” We will implement it after the mandatory clarification path, behind `require_search_approval`; it remains off by default so a clear request can run without a second pause.
3. **Public API coverage:** Adzuna documents an India (`in`) country route, but coverage and result counts vary by query and time. The report will expose data limitations and never claim an unverified count.
4. **Real sample outputs:** they cannot be generated until valid Adzuna and Gemini credentials are supplied. Automated tests will use clearly labelled HTTP/LLM fixtures; no mocked result will be committed as a genuine sample.
5. **“Actual model-driven tool invocation” versus deterministic reliability:** the graph will bind `search_jobs` to Gemini and execute valid model tool calls. A server-side schema validator constrains final API parameters; no LLM receives API credentials or executes raw HTTP.

## Phase plan for a three-day, 8 GB laptop build

1. Phase 1 — architecture, traceability, security baseline, local prerequisites.
2. Phase 2 — typed state, graph nodes/routing, interruption/resume, SQLite persistence.
3. Phase 3 — Adzuna tool/client, normalization, deduplication and bounded retries.
4. Phase 4 — deterministic metrics, validated brief, Markdown/JSON export.
5. Phase 5 — FastAPI API and focused React/Vite dashboard.
6. Phase 6 — tests, real credential-backed sample runs, documentation and readiness review.
7. Phase 7 — approval, malformed-output recovery, optional memory/parallel analysis.

## Verification gates

- No API key is present in tracked files or Git history.
- A clear request reaches `END` without an interrupt.
- An ambiguous request interrupts, survives process restart, and resumes with the original `thread_id`.
- A jobs response shown in a report is traceable to an API job ID and source URL.
- Retry count never exceeds `MAX_SEARCH_RETRIES` after the initial search.
- `brief.json` validates as `MarketBrief`; `brief.md` is rendered from that exact model.
