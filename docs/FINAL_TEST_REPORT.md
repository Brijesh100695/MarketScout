# MarketScout final test report

Date: 13 December 2026
Scope: quota-safe audit of the existing local application. No new Adzuna or
Gemini request was made during this audit.

## Executive summary

The application builds and its existing automated suite passes after three
confirmed correctness/security fixes. The durable LangGraph workflow,
checkpointing, interruption/resume, conditional routing, model-bound Jobs
tool, source-backed cached reports, and browser dashboard are operational from
the evidence collected. It is **not submission-ready under the strictest
assessment rubric**: no verified clear-request sample artifact exists, large
dataset batching is not implemented, and the final Pydantic brief does not yet
contain the requested confidence/evidence/outlook fields.

## Initial condition

- Live backend health endpoint returned HTTP 200.
- The read-only history endpoint returned 25 sessions; 13 were completed.
- Existing source-backed reports and trace endpoints were available. No
  sessions, reports, checkpoints, or cache records were removed.
- Gemini and Adzuna credentials were detected without printing their values.
- Historical Adzuna counter was not changed by this audit.

## Confirmed bugs fixed

| Severity | Bug and root cause | Fix | Regression evidence |
| --- | --- | --- | --- |
| High | A blank clarification reply returned `planning_search`; the static edge then allowed a broad fallback plan. | `clarify_requirements` keeps `waiting_for_clarification` and a new `route_after_clarification` condition re-enters the real LangGraph interrupt until required fields exist. | `test_blank_clarification_re_interrupts_instead_of_creating_a_broad_plan` passed. |
| High | Salary averages/median could combine INR and GBP records and label the result with the most frequent currency. | Salary aggregates now require one known currency across every disclosed record. Mixed/unknown-currency aggregates are unavailable; disclosure percentage and p25/p75 are calculated only for comparable values. | `test_analysis_refuses_mixed_currency_salary_aggregation_and_normalizes_skills` passed. |
| Medium | Substring skill matching counted `java` inside `javascript` and did not merge Postgres/PostgreSQL. | Boundary-aware canonical skill patterns now count each canonical skill once per posting. | Same reporting regression test passed. |
| Medium | A completed thread could be passed to the resume endpoint. | `resume_research` now returns HTTP 409 unless a persisted task has an active interrupt. | `test_resume_completed_session_returns_conflict_without_invoking_graph` passed. |
| High (runtime dependency) | `jspdf` 2.x pulled a vulnerable DOMPurify chain. | Upgraded the existing export dependency to `jspdf` 4.2.1 and rebuilt. | `npm audit --omit=dev --audit-level=high`: 0 vulnerabilities; lint/tests/build passed. |

## Automated and endpoint results

| Test | Actual result | Status |
| --- | --- | --- |
| Python unit/integration tests | `python -m pytest -q`: **12 passed**. Tests use isolated SQLite fixtures and mocked jobs responses. | PASS |
| Python static analysis | `python -m ruff check backend`: passed. | PASS |
| Frontend unit tests | `npm --prefix frontend test -- --run`: **4 passed**. | PASS |
| Frontend lint/type check | `npm --prefix frontend run lint`: passed. | PASS |
| Production build | `npm --prefix frontend run build`: passed; 2,294 modules transformed. | PASS |
| Health | `GET /health`: HTTP 200. | PASS |
| Existing session endpoints | Status, report, JSON, Markdown, trace, history, and dashboard returned HTTP 200 for a persisted thread. | PASS |
| Invalid thread handling | Invalid status/report returned HTTP 404. | PASS |
| Invalid start validation | Request shorter than 3 characters returned HTTP 422. | PASS |
| CORS preflight | Local Vite origin allowed; GET/POST advertised. | PASS |
| JSON/Markdown consistency | Persisted report’s request and unique-job count appeared in the matching Markdown response. | PASS |
| Jobs API live call | None made. Existing source-backed cache/checkpoints only. | PASS (quota-safe) |

## Browser evidence

| Area | Actual result | Status |
| --- | --- | --- |
| Page smoke test | Overview, New Research, Research History, Market Insights, Agent Workflow, Reports, Settings, and About each rendered a primary heading. | PASS |
| Session-backed insights | Market Insights displayed 25 unique jobs, 23 companies, 13 salary records, source references, charts, interpretation, and limitations from a persisted report. | PASS |
| Input validation | Empty New Research submission displayed “Enter at least 3 characters to start research.” No request was started. | PASS |
| Theme persistence | Dark mode persisted through a browser reload and was restored to the previous theme after the test. | PASS |
| Workflow monitor | Existing test evidence confirms responsive graph, node inspection, session switching, HITL, retry trace, and sanitized trace link. | PASS |
| Browser console | No console errors recorded on the final page smoke test. | PASS |
| Browser download bytes / print dialog | Controls/endpoints are present, but download/print dialogs were not captured in this pass. | NOT VERIFIED |
| Full tablet/mobile testing for every page | Workflow mobile was previously verified; every-page responsive interaction was not repeated in this pass. | NOT VERIFIED |

## Security and configuration audit

| Check | Result | Status |
| --- | --- | --- |
| Environment loading | Root `.env` resolves through an absolute path; checkpoint path is absolute. Credentials were detected without disclosure. | PASS |
| Secret exposure scan | No secret-like values found in source outside ignored `.env`; `.env.example` is placeholder-only. | PASS |
| Git hygiene | `.env`, `data`, `.venv`, `node_modules`, and logs are ignored. Repository currently has zero commits, so there is no Git history to contain a secret. | PASS |
| Runtime dependency audit | `npm audit --omit=dev --audit-level=high`: 0 vulnerabilities after jsPDF upgrade. | PASS |
| Development dependency audit | Full `npm audit` still reports 3 dev-only findings through Vitest/Tinypool (2 critical, 1 moderate). No forced major upgrade was applied in this audit. | FAIL |
| Prompt injection boundary | Qualitative reporting labels job excerpts untrusted and instructs Gemini not to follow embedded instructions. | PASS (source review) |
| XSS boundary | Reports use sanitized React rendering paths; no raw job-description HTML was introduced by this audit. | PASS (source review) |

## Joveo compliance matrix

| Requirement | Status | Evidence / source | Limitation |
| --- | --- | --- | --- |
| Real `StateGraph` and typed state | PASS | `backend/app/agent/graph.py`, `state.py` | — |
| Conditional clarification and retry routes | PASS | `routing.py`, graph tests | Retry is bounded to configured maximum 2. |
| `interrupt()` and same-thread `Command(resume=...)` | PASS | `nodes.py`, `research.py`, graph persistence tests | New live provider run intentionally not created. |
| SQLite checkpoint recovery | PASS | `test_sqlite_checkpoint_survives_graph_recreation` | — |
| Search-plan approval | PASS | `approve_search_plan` interrupt and historical trace evidence | Browser edit submission not re-run here. |
| LangChain `@tool` bound to Gemini | PASS | `services/adzuna.py`, `fetch_jobs`, mocked model-bound-tool test | Current live Gemini availability was not re-requested. |
| Real Jobs API integration | PASS | Adzuna client, source-backed cached reports/traces | No new quota-consuming request. |
| Relevance, dedupe, original vs effective scope | PASS | `validate_and_deduplicate_jobs` regression test | Existing historical reports are not retroactively recalculated. |
| Max two broadening retries | PASS | `Settings.max_search_retries`, routing, trace UI | — |
| Salary median/p25/p75/disclosure | PASS for comparable currencies | `services/reporting.py` regression test | Pay-period normalization is unavailable because normalized Adzuna data has no reliable period field. |
| Skill alias and once-per-posting counting | PASS | Canonical skill patterns + regression test | Skill vocabulary remains intentionally bounded. |
| >200 posting batch analysis / LangGraph Send | NOT IMPLEMENTED | No Send or batching node found. | Required fixture scale tests absent. |
| Pydantic-validated JSON and Markdown | PASS | `MarketBrief`, `render_markdown`, live endpoint consistency check | Schema is less detailed than the strict rubric below. |
| Confidence tags, evidence count per insight, hiring outlook | FAIL | `MarketBriefDraft`/`MarketBrief` lack these fields. | Requires an intentional schema/prompt/report migration. |
| Malformed structured-output recovery | PASS | Gemini structured-output fallback warnings. | Fallback is local extraction/omission, not a second LLM provider. |
| Long-term memory / Store | NOT IMPLEMENTED | No LangGraph Store integration. | Optional feature. |
| Two genuine committed sample bundles | FAIL | `samples/` has no compliant clear and ambiguous bundles. | No source-backed clear request existed; no artifacts were fabricated. |
| README, `.env.example`, write-up, demo script | PASS | Root README and `docs/` files exist. | Keep them synchronized with future schema changes. |

## Remaining known issues and blockers

1. Implement the strict brief schema fields: confidence level, supporting-posting count, suggested title, supported salary band, one bounded hiring outlook/reason, and explicit directional-inference caveat.
2. Add safe fixture-only tests and an implementation for >200 posting batching; use `Send` only if its merge behavior is proven.
3. Produce a genuine source-backed clear-request execution and export the two required sanitized sample bundles, subject to Adzuna redistribution terms.
4. Decide whether to upgrade the Vitest development toolchain to clear the remaining dev-only audit findings; test it in a separate change because this is a major-version risk.
5. Restart the backend before manually validating the newly changed routes/nodes against a live local process.

## Submission readiness

**Not ready for strict submission.** Core functionality is testable and the
confirmed defects above are fixed, but the missing compliant sample artifacts,
large-dataset handling, and strict structured-brief evidence/outlook fields
must be resolved before claiming full Joveo compliance.
