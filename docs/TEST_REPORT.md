# MarketScout live workflow test report

**Audit date:** 13 December 2026 (Asia/Kolkata)
**Scope:** Local FastAPI backend at `127.0.0.1:8000`, Vite frontend at `localhost:5173`, Gemini and Adzuna integrations.
**Rule:** Results below are marked PASS only where an observed test supplied evidence. Mocked checks are explicitly identified.

## Live workflow evidence

| Feature | Test and evidence | Result |
| --- | --- | --- |
| Resume the existing Human-in-the-Loop session | In the browser, thread `6e2237ef-f80e-497b-a922-752d7c657fdf` was waiting for the experience answer. Entered `Entry-level (0–1 years of experience)` and clicked **Continue research**. The same thread advanced to search-plan approval; it did not repeat the question. | PASS |
| Search-plan approval | The same thread showed the generated React-developer / Bengaluru plan. **Approve and continue** resumed the graph rather than starting a new session. | PASS |
| Real retrieval and retry | The approved plan completed with 20 retrieved and 20 unique postings. `retry_count` was 1 and the execution note states that the first insufficient search was retried without the experience keyword. | PASS |
| Analysis and reports | The completed thread has a Pydantic-backed brief and Markdown: 20 source references, 13 companies, and 11 salary-bearing listings. Browser report rendered those values and the API download endpoints returned HTTP 200 for JSON and Markdown. | PASS |
| Clear request routing | `POST /api/research/start` for the requested entry-level Python/Bengaluru query produced `waiting_for_approval`, a `Python developer` / `Bengaluru` plan, and no clarification interrupt. It was deliberately not approved, so it consumed no Jobs API call. | PASS |
| Ambiguous request routing | `POST /api/research/start` for `Analyze the job market for software developers.` produced `waiting_for_clarification` in a distinct thread, with location and experience questions. It was deliberately not resumed. | PASS |
| Refresh/restart recovery | After a backend restart, the completed live thread still returned `completed` with 20 unique jobs from the same SQLite checkpointer. | PASS |
| Job API result quality | The completed report contains real Adzuna source URLs, normalized company/location/description fields, and salary metrics only for the 11 records carrying salary data. | PASS |
| JSON/Markdown consistency | The report’s job count and its first source reference occur in both the validated JSON and generated Markdown response. | PASS |

## Automated and build checks

| Command | Actual result | Type |
| --- | --- | --- |
| `.\\.venv\\Scripts\\python.exe -m pytest -q` | `6 passed` | Mocked/unit and graph coverage; no live quota spent |
| `.\\.venv\\Scripts\\python.exe -m ruff check backend` | `All checks passed` | Static check |
| `npm run lint` | Passed (`eslint` and `tsc --noEmit`) | Static check |
| `npm run build` | Passed; Vite production bundle built successfully | Production build |
| `GET /health` | `ok` after restart | Live backend |
| `POST /api/integrations/gemini/test` | `connected` using `gemini-3.5-flash-lite` | Live Gemini |
| Browser report | Rendered a validated brief, actual skill/company/location counts, source references, and JSON/Markdown links | Browser E2E |

## Bugs fixed during this audit

1. **Completed workflow showed later stages as Pending.** `WorkflowPage` now derives a terminal `reportCompleted` state from the persisted report, so fetching, validation, retry, analysis, and report stages display **Completed** only when the backend has a structured brief.
2. **Clarification submit handling was weak.** `ClarificationPanel` now trims answers, keeps Continue disabled until every field has a non-whitespace value, prevents duplicate submit while busy, and retains answers with a retryable error message if resume fails.
3. **Checkpoint path depended on the launch directory.** `Settings.checkpoint_db_path` is now resolved from `backend/`, so `backend/data/marketscout_checkpoints.sqlite` is used consistently regardless of whether Uvicorn is started at the repository root or from `backend/`. The existing active database was preserved.

## Implementation evidence for the assessment

| Requirement | Source evidence | Status |
| --- | --- | --- |
| Typed LangGraph state | `backend/app/agent/state.py` | PASS (source reviewed) |
| Genuine StateGraph and conditional edges | `backend/app/agent/graph.py:31,44-75` | PASS (source reviewed and live graph exercised) |
| `interrupt()` and same-thread `Command(resume=...)` | `backend/app/agent/nodes.py:177,269`; `backend/app/api/research.py:76` | PASS (browser-resumed live thread) |
| SQLite checkpointer | `backend/app/storage/checkpoints.py` | PASS (restart recovery observed) |
| Adzuna LangChain tool bound to model | `backend/app/services/adzuna.py:220`; `backend/app/agent/nodes.py:327` | PASS (live retrieval completed) |
| Two-at-most retry policy | `backend/app/config.py:31`; `backend/app/agent/routing.py:34` | PARTIAL — the first retry was observed live; the second retry limit is source/unit reviewed, but not exercised against the real API to conserve quota. |
| Pydantic JSON and Markdown reports | `backend/app/agent/schemas.py:90`; `backend/app/services/reporting.py:101,164` | PASS (live report and download responses) |
| Search-plan editing | `frontend/src/components/ApprovalPanel.tsx` | PARTIAL — edit controls were inspected; the approve path was exercised live, not an edited live plan. |

## Quota and safety

- The local SQLite quota tracker reported **6 historical Adzuna calls** at the end of this audit. The live React/Bengaluru workflow performed an initial retrieval and one retry. The tracker retains only an aggregate count, so prior calls cannot be attributed precisely after the fact.
- No further live Adzuna requests were made after that count was observed. Mocked tests were used for automated checks.
- Gemini and Adzuna credentials remain server-side. `.env` and database directories are ignored. No key values were printed in this report.

## Not verified / remaining blockers

- `samples/` contains only `.gitkeep`; two **committed genuine final sample report bundles** (clear and ambiguous) are still required for full submission readiness. The clear/ambiguous routing runs above are real, but neither was completed into a new sample artifact in this audit to avoid unnecessary Jobs API quota consumption.
- Full browser interaction for **Copy** and **Print** was not executed; the visible controls and JSON/Markdown link endpoints were verified. Treat Copy/Print as not independently verified.
- Mobile layout after this code change, malformed Gemini structured-output recovery, network failure UI, concurrent requests, and the maximum second retry were not re-run in this audit. They are not marked PASS.
- The workspace currently uses Python 3.11.9 in `.venv`; that meets the project’s Python 3.11 baseline but differs from the laptop-wide Python 3.12.10 noted in the request.

## Exact local startup

```powershell
cd C:\Users\ADMIN\Documents\ChatGPT\MarketScout
.\start.ps1
```

Or start each service:

```powershell
cd C:\Users\ADMIN\Documents\ChatGPT\MarketScout\backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

cd C:\Users\ADMIN\Documents\ChatGPT\MarketScout\frontend
npm run dev
```

## Interview explanation

The frontend retains the backend `thread_id` in browser storage. A clarification form sends its answers to the resume endpoint, which invokes `Command(resume=...)` against the same SQLite-backed LangGraph checkpoint. Approval is a second interrupt. Once approved, Gemini decides whether to call the bound `search_adzuna_jobs` tool; normalized postings are deduplicated, the graph conditionally refines at most twice, programmatic statistics are calculated, and Gemini contributes only qualitative interpretation to a Pydantic-validated brief rendered in JSON and Markdown.

## Execution-monitoring dashboard update — 13 December 2026

### Root cause and implementation

The sidebar could say **Backend unavailable** even while a historical workflow rendered as completed because the initial frontend bootstrap placed the independent `/health`, history, and dashboard requests in one failure path. A non-health metadata error therefore overwrote a successful health result. Historical checkpoint state was also being confused with the current server connection state.

- `App.tsx` now treats `/health` as the sole connectivity signal, tracks the last successful synchronization, and retries a failed health check with a bounded exponential delay (capped at 30 seconds). History/dashboard failures no longer produce a false offline status.
- `GET /api/research/{thread_id}/trace` reads the actual LangGraph SQLite checkpoint history using `graph.get_state_history()`. It returns sanitized node transitions, timestamps, retry plans/reasons, HITL/approval records, real job counts, warnings, and observed tool evidence. It neither invents events nor exposes descriptions, prompts, credentials, or model reasoning.
- `GET /api/research/{thread_id}/download/trace` exports that same sanitized trace as JSON.
- The Workflow page now presents a React Flow graph (plus the retained list alternative) containing START/END, conditional paths, HITL stops, tool retrieval, validation, retries, analysis, and reporting. React Flow is remounted when a newer checkpoint snapshot arrives so nodes cannot retain stale `pending` styling after trace data loads.
- The page offers per-session selection, persisted thread selection, graph controls/minimap/fullscreen, clickable checkpoint details, search-plan comparison, retry timeline, HITL record, tool evidence, log search/level filtering/auto-scroll, and trace export. Metrics not retained by old checkpoints (per-session API calls, cache hits, token usage) are explicitly shown as unavailable rather than estimated.

### Evidence collected

| Test | Actual evidence | Result |
| --- | --- | --- |
| Live backend health | `GET /health` returned `{"status":"ok","service":"marketscout"}`. | PASS |
| Actual execution trace | `GET /api/research/59e818cf-d06b-4abd-a98d-c9d7ebb10426/trace` returned a completed trace with 16 checkpoints, all workflow stages, 20 retrieved/20 unique jobs, two retries, HITL/approval records, and observed `search_adzuna_jobs` evidence. | PASS |
| Trace download | The trace download endpoint returned HTTP 200 for the selected thread. | PASS |
| Browser execution monitor | The browser rendered the real completed graph, conditional edge labels, 20/20 counts, 2 retries, 21.771-second checkpoint duration, actual retry reasons, and timestamped checkpoint-derived log entries. | PASS |
| Node inspection | Selecting `analyze_request` displayed its completed state, start timestamp, duration, and collapsible sanitized input/output summaries. | PASS |
| Graph status refresh | After the React Flow keyed-remount change, the browser graph labels showed `completed` for START, all observed nodes, and END—not stale `pending` values. | PASS |
| Backend test suite | `C:\\Users\\ADMIN\\Documents\\ChatGPT\\MarketScout\\.venv\\Scripts\\python.exe -m pytest -q` produced `6 passed in 7.14s`. | PASS (mocked/unit coverage) |
| Backend static check | `python -m ruff check backend` produced `All checks passed!`. | PASS |
| Frontend static check | `npm run lint` completed successfully (`eslint` plus `tsc --noEmit`). | PASS |
| Frontend unit test | `npm test -- --run` completed: `1 passed` (`src/lib/research.test.ts`). | PASS (mocked/unit coverage) |
| Frontend production build | `npm run build` completed successfully; the Workflow chunk was built with React Flow. | PASS |
| New Adzuna usage | No live Adzuna request was made for this update; existing cached/checkpoint data powered all monitor tests. Local historical call counter remains 6. | PASS |

### Not passed / deliberately not claimed

- A controlled stop/restart of the currently running backend was attempted for the browser reconnection test, but the local execution safety policy rejected the process-stop command before it ran. No server or session was interrupted. The bounded reconnect logic is implemented and health polling is live, but an actual offline-to-online browser transition is **BLOCKED**, not PASS.
- Per-session API request count, cache-hit count, and Gemini token usage were not historically persisted. The dashboard correctly displays them as unavailable. Persisting those fields for newly executed nodes is a follow-up, not evidence available for old sessions.
- Mobile visual regression, explicit failed-node rendering, malformed model output, and a fresh clear/ambiguous execution were not repeated in this update to protect the Adzuna quota. Earlier verified results above remain the available evidence.

### Assessment position after this update

The mandatory LangGraph StateGraph, typed state, conditional routing, SQLite checkpointing, `interrupt()`/`Command(resume=...)`, bound public-jobs tool, capped retries, and Pydantic JSON/Markdown brief remain evidenced by the earlier live audit and source inspection. The execution monitor makes those checkpoints and transitions inspectable without simulating progress. Final submission is still blocked on committed genuine `samples/` bundles and any desired re-test of the explicitly blocked cases above.

## Reports dashboard update — 13 December 2026

### Implementation

- Replaced the Markdown-only Reports page with a responsive dashboard backed exclusively by the selected session's checkpointed `MarketBrief` and normalized `unique_job_postings`.
- Added typed frontend models for the Pydantic brief, analysis, salary statistics, and normalized job postings. The existing backend report endpoints were retained unchanged.
- Added KPI cards, responsive Recharts views, ten functional report tabs, research-session selection, comparison, searchable/sortable/paginated listings, source links, CSV export, client-side formatted PDF export, copy, and print layout.
- Added trace-backed transparency: original request, executed scope, retry count, clarifications, approval state, query timeline, warnings, and limitations.
- Added conservative experience classification. It prioritizes title evidence, then supported description evidence; a missing signal remains `unknown`. Senior, lead, principal, staff, architect, manager, and director listings are not presented as entry-level. Target-only salary cards exclude every other band and unknown records.

### Evidence collected

| Test | Actual result | Result |
| --- | --- | --- |
| Existing JSON export | `GET /api/research/59e818cf-d06b-4abd-a98d-c9d7ebb10426/download/json` returned HTTP 200. | PASS |
| Existing Markdown export | The corresponding Markdown endpoint returned HTTP 200. | PASS |
| Browser report dashboard | Loaded persisted AI Engineer report with 20 unique postings, 17 companies, five salary records, 25% salary coverage, timestamps, final broadened scope, and two retries. | PASS |
| Browser charts and tabs | Executive, experience, and job-listing tabs rendered. Charts use returned records; no unavailable values were substituted. | PASS |
| Report dark theme | The live Reports page switched to dark mode successfully; the global toggle changed to `Light mode`. | PASS |
| Experience classification | The live listing table displayed senior, lead, and unknown values separately. The experience tab showed 1 mid-level, 7 senior, 2 lead, and 10 unknown; none were incorrectly labelled entry-level. | PASS |
| Entry-level salary safeguard | Selected persisted entry-level software-engineering session: the broadened all-market result contained 20 jobs, but the dashboard showed 0 conservatively matching entry-level jobs and 0 target salary records. It did not present the mixed senior/lead market salaries as entry-level salaries. | PASS |
| Job listings | Rendered 20 persisted postings over two pages with search/sort controls, available/unavailable salaries, posting dates, and original Adzuna links. | PASS |
| Frontend unit tests | `npm test -- --run`: 2 files, 4 tests passed. New tests cover unknown-role safety, title precedence, and mixed-currency salary refusal. | PASS (mocked/unit) |
| Frontend lint/build | `npm run lint` passed; `npm run build` passed after the dashboard changes. | PASS |
| Backend suite/static check | `pytest -q`: 6 passed. `ruff check backend`: all checks passed. | PASS |
| Live Jobs API use | No request was made. Existing checkpointed Adzuna records were used; historical counter remains unchanged at 6. | PASS |

### Not independently verified

- Browser-triggered PDF, CSV, Copy, and Print actions were implemented and visible but their download/clipboard/print dialogs were not automated in this pass. Marked **NOT VERIFIED** rather than PASS.
- The requested committed clear and ambiguous sample bundles still do not exist in `samples/`; no new live research was started in order to conserve quota. Their JSON/Markdown consistency is therefore **BLOCKED** for submission evidence, although the existing validated report endpoints were verified above.
- Mobile viewport visual verification and cross-report comparison selection were not rerun in this update. The layout uses responsive overflow and grids, but these checks are **NOT VERIFIED**.
- The PDF is a formatted summary made from the same validated brief and observed KPI values. It does not reproduce full job descriptions; JSON/Markdown remain the canonical complete exports. CSV exports only the persisted, normalized listing fields with source attribution, subject to the user's Adzuna terms.

## Research session management center update — 13 December 2026

### Implementation

- Added a backward-compatible SQLite registry migration for `display_name`, `bookmarked`, `archived`, and `archived_at`. These fields are presentation metadata only: LangGraph state, the SQLite checkpointer, reports, and job records are not modified or deleted.
- Added read-only enriched history fields for role, requested and executed location, experience level, and retry count. They are derived from persisted graph state on each history request.
- Added API endpoints for archived-inclusive history, safe PATCH metadata changes, and opt-in assessment-artifact ZIP export. The ZIP packages the existing validated brief, matching Markdown, sanitized trace, and input metadata; it excludes full job descriptions and never reruns research.
- Replaced the simple History page with management summary cards, combined filters, sorting, pagination, session actions, and a dedicated `/history/:threadId` detail page. Duplicate fills the New Research prompt but does not start it or consume an API call.
- The details page displays checkpoint-derived constraints, HITL records, approval, plan/retry history, counts, provenance, duration when recorded, errors/warnings, and actual node timeline.

### Test evidence

| Test | Actual result | Result |
| --- | --- | --- |
| SQLite metadata migration/unit test | New isolated `SessionRegistry` test renamed, bookmarked, archived, and restored a temporary session. It verified original request and job count stayed intact and archived sessions are hidden by default, not deleted. | PASS |
| Backend test suite | `pytest -q` returned `7 passed in 6.59s`. | PASS |
| Backend static check | `ruff check backend` returned `All checks passed!`. | PASS |
| Frontend test suite | `npm test -- --run` returned 4 passing tests. | PASS |
| Frontend lint/type check | `npm run lint` completed successfully. | PASS |
| Frontend production build | `npm run build` completed successfully, including lazy History and Session Details bundles. | PASS |
| Live Jobs API use | No Adzuna request was made. | PASS |

### Live-browser blocker

The server listening on port 8000 is an already-running non-reload Uvicorn process from before this update. A live request to `/api/research/history/all` returned 404, which correctly proves it has not loaded the new router code. The environment prevented force-stopping that process, so no server/session was interrupted. Restart the backend once before testing browser actions:

```powershell
cd C:\Users\ADMIN\Documents\ChatGPT\MarketScout
.\start.ps1
```

Or stop only the existing backend terminal manually, then run:

```powershell
cd C:\Users\ADMIN\Documents\ChatGPT\MarketScout\backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

After the restart, browser verification is still required for rename/bookmark/archive/restore, the details route, assessment ZIP download, comparison, and pause/resume controls. Those are **NOT VERIFIED**, not marked passed.

## Persisted-report navigation update — 13 December 2026

### Root cause and fix

Completed sessions were present in the SQLite LangGraph checkpointer, but the React pages depended solely on an in-memory `active` response. Direct sidebar navigation could therefore render Reports, Insights, or Workflow with `active === null`, even while completed source-backed reports existed. This was a selection/persistence issue, not missing report data.

- Added `GET /api/research/dashboard`, which reads existing checkpoints only (no Jobs API request) and calculates source-backed report metadata, cumulative postings, globally unique postings, pending states, and the latest usable report.
- History responses now derive `report_available` and `real_data` from the checkpoint. A session is considered real/reportable only if it has a brief, Markdown, non-empty postings, and source URLs.
- The frontend restores the selected thread from local storage, otherwise selects the latest validated report. Reports and Insights now provide a persisted-session selector.
- Added history search, status filter, pagination, and source-backed badges.
- Fixed a SQLite race found during browser testing by serializing metadata access with a lock. Read-only history/dashboard requests no longer modify `updated_at`.

### Additional verification

| Test | Actual outcome | Result |
| --- | --- | --- |
| `GET /api/research/dashboard` | 21 total sessions, 6 validated source-backed reports, 130 cumulative analyzed postings, 45 globally unique postings, 5 pending user actions | PASS |
| Eight parallel dashboard reads | HTTP 200 for all requests after the SQLite lock fix | PASS |
| Direct browser navigation to Reports | Loaded persisted completed React/Bengaluru brief, JSON/Markdown links, and 20 source references | PASS |
| Direct browser navigation to Market Insights | Loaded actual skills, company, location, employment, experience, salary coverage, Gemini interpretation, and limitations | PASS |
| Browser History | Loaded 21 persisted records with filtering/pagination and source-backed report markers | PASS |
| Jobs API use | No additional Adzuna request made | PASS |

### Scope still pending

- Rename/delete/export-management actions, a graph-library visualization, PDF export, System theme, API timeout preference UI, LangGraph Send parallel analysis, and LangGraph Store memory were not implemented in this update.
- These are not mandatory for the core StateGraph/HITL/tool/report requirements. Delete functionality remains intentionally absent because it is destructive and needs a separately reviewed retention design.

## Agent workflow monitor verification — 13 December 2026

### Root cause and fix

At compact viewport widths, the React Flow canvas had a computed height of
zero. The page used a `flex-1` child inside a column whose main-axis size was
automatic, so the child flex basis won over the intended height utility. This
made the node panel appear immediately after the graph toggle and left the
topology invisible.

- `WorkflowPage.tsx` now gives the graph container an explicit responsive
  `clamp(420px, 70vh, 560px)` height and `flex: 1 0 auto`; React Flow can no
  longer collapse it to zero.
- Switching a session, opening Graph mode, or receiving a newer checkpoint
  calls `fitView`. Native React Flow zoom, pan, minimap, and fit controls are
  retained; the page adds Reset View and Fullscreen controls.
- The graph keeps the documented StateGraph topology visible, but colors an
  edge only when adjacent persisted checkpoints prove that transition. It
  includes the conditional clarification route and retry loop.
- Node details are responsive (below the graph on compact viewports),
  collapsible, selectable from the graph/list/accessible selector, and expose
  only persisted checkpoint summaries. Missing checkpoint IDs and routing
  fields are explicitly shown as unavailable.
- Log filtering by level, node, and free text operates on chronological,
  persisted trace events. Trace JSON remains a sanitized backend download.
- Original constraints and effective constraints are shown separately. The
  entry-level relevance card is deliberately a conservative UI classification
  from persisted title/description evidence, not a fabricated stored metric.

### Test evidence

| Test | Actual outcome | Result |
| --- | --- | --- |
| Backend automated tests | `.\\.venv\\Scripts\\python.exe -m pytest -q` returned `7 passed in 14.39s`. | PASS |
| Backend static analysis | `.\\.venv\\Scripts\\python.exe -m ruff check backend` returned `All checks passed!`. | PASS |
| Frontend lint/type check | `npm --prefix frontend run lint` completed successfully. | PASS |
| Frontend production build | `npm --prefix frontend run build` completed successfully (`2273 modules transformed`). | PASS |
| Graph canvas at compact viewport | Browser inspection initially measured `0px`; after the fix, the persisted workflow rendered a `420px` canvas at the compact desktop viewport. | PASS |
| Mobile layout | At a 390×844 viewport the live workflow graph measured `537px` high by `299px` wide, and the details panel was below the graph. | PASS |
| Session switch + automatic fitting | Switched from thread `03daeece-…` to `bd96f241-…`; the visible thread changed and the new trace loaded. React Flow Fit View is called on that state change. | PASS |
| Node inspection | Selected `fetch_jobs` for the 20-posting persisted thread. The panel showed completed status, start/duration, sanitized state sections, unavailable checkpoint ID/routing fields, and observed `search_adzuna_jobs (20 postings)`. | PASS |
| Actual path/HITL/retry evidence | The persisted entry-level thread showed clarification answer `noida`, approval `approved`, two attempts, the recorded removal of the experience keyword, 20 observed tool postings, and one retry. | PASS |
| Trace export and log filters | The browser exposed the backend `/download/trace` link plus level/node/text filters. Download-file bytes were not captured by browser automation. | PARTIAL |
| Live checkpoint ID/routing metadata | Source now serializes those fields when the server reloads. The currently running old Uvicorn process returned legacy checkpoints, so the UI correctly displayed `Not exposed by this checkpoint`. | NOT VERIFIED live |
| Live Jobs API use | No live Adzuna request was made; the historical local count remains 6. | PASS |

### Assessment matrix for this workflow slice

| Requirement | Status | Evidence / limitation |
| --- | --- | --- |
| StateGraph topology and conditional paths visible | PASS | `frontend/src/pages/WorkflowPage.tsx` topology and checkpoint-observed edge highlighting. |
| Checkpoint-derived status, HITL, same thread evidence | PASS | Persisted threads show clarification, approval, resume path, and execution events. |
| `interrupt()`/`Command(resume=...)` live recreation | NOT VERIFIED in this pass | Existing historical checkpoints were inspected; no new run was started to preserve the API quota. |
| Actual tool-call evidence | PASS | Persisted trace records `search_adzuna_jobs` and source-backed posting counts. |
| Maximum two retry display | PASS | UI displays `retry_count / 2` and recorded retry timeline; it does not infer unrecorded attempts. |
| Node checkpoint ID and routing decision | PARTIAL | Serialization added in `backend/app/api/research.py`; needs one backend restart to verify against a freshly served trace. |
| Sensitive-data-safe trace export | PASS | Frontend exports backend-provided sanitized trace; UI never renders provider keys or chain-of-thought. |
