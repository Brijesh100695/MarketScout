# Joveo Talent Market Scout compliance audit

**Audited:** 13 December 2026 (Asia/Kolkata)
**Official assessment PDF:** not found locally. This audit uses the supplied assessment requirements. No confidential document was read, copied, or published.
**Verdict:** **Not submission-ready.** The mandatory LangGraph/HITL/job-retrieval/report pipeline is substantially present, but the stricter analytical-evidence, sample-artifact, documentation, and test requirements below remain incomplete or unverified.

## Compliance matrix

| Requirement | Status | Source evidence | Test evidence / limitation |
| --- | --- | --- | --- |
| Genuine `StateGraph`, explicit nodes/edges | PASS | `backend/app/agent/graph.py:29-84` | Graph/HITL unit tests passed. |
| Typed serializable state | PASS | `backend/app/agent/state.py:24-48` | `ResearchState` is a JSON-primitive `TypedDict`; fields are documented inline. |
| Clarify vs skip conditional route | PASS | `routing.py:9-12`, `graph.py:44-51` | Clear and ambiguous fixture tests passed. |
| Enough postings vs bounded retry | PASS | `routing.py:30-36`, `nodes.py:397-426` | Source and prior cached live trace show two retries; no isolated max-two test. |
| Actual state-derived statuses | PASS | graph nodes plus `api/research.py:_trace_for_thread` | Existing checkpoint trace endpoint reports persisted nodes/status. |
| 1–3 targeted questions | PARTIAL | `RequestUnderstanding` max 3; `nodes.py:_questions_for` | Blank answers are handled, but vague nonblank answers are accepted without semantic validation. |
| `interrupt()` / same-thread `Command(resume=...)` / SQLite | PASS | `nodes.py:170-207,266-308`; `api/research.py:271-280`; `storage/checkpoints.py` | Graph persistence/recreation tests pass; prior browser test documented in `TEST_REPORT.md`. |
| Approval/edit interrupt | PASS | `nodes.py:266-308`, `ApprovalPanel.tsx` | Approve path live-tested previously; edited-plan path is not independently retested. |
| Search planning: variants/date range/target count | PARTIAL | `SearchPlan` has query, location, country, experience, pagination | No title-variant or date-range field; target is page size rather than an explicit assessed target. |
| Real Adzuna `@tool`, bound Gemini invocation | PASS | `services/adzuna.py:create_adzuna_search_tool`; `nodes.py:fetch_jobs` | Mock test proves `bind_tools`/validated tool args; a persisted completed trace for `a12ac78d-3cb0-409c-8ced-57ee495293bf` records observed `search_adzuna_jobs`, 20 retrieved/20 unique postings, and one retry. No new live call was made in this audit. |
| Tool argument validation and caching/errors | PASS | `JobsSearchInput`, `AdzunaClient.search` | Mock cache and quota tests pass. |
| Relevance filtering; preserve constraints | PARTIAL | Deduplication at `nodes.py:382-397`; retry warning/plan persistence | There is no relevance classifier. Retry drops experience then location; the change is disclosed, but original country/location mapping needs stricter protection. |
| Demand/recency/employers/sample vs total | PARTIAL | `services/reporting.py:analyze_postings`; API client returns `total_count` | Unique jobs/employers exist; recency and API total count are not retained in the final brief. |
| Salary median, percentiles, middle 50%, coverage, period/currency controls | FAIL | `SalaryStatistics` only has count/mean/median/min/max | No P25/P75, pay-period normalization, annualization policy, or incompatible-currency exclusion in backend aggregation. |
| Skill aliases / posting-level traceability | FAIL | `reporting.py:SKILLS` uses substring matching | No aliases (for example Postgres/PostgreSQL) and no posting-to-skill evidence map. |
| >200 batch handling / LangGraph `Send` | FAIL | No `Send` use found | No fixture or merge test. |
| Pydantic final brief and matching JSON/Markdown | PARTIAL | `schemas.py:MarketBrief`; `reporting.py:build_market_brief/render_markdown` | Existing report endpoint returned HTTP 200. Schema lacks requested confidence/support/outlook/constraints fields. |
| Evidence-backed insights and confidence | FAIL | `MarketBriefDraft` has free-text lists only | No High/Medium/Low confidence or supporting-postings count per insight. |
| Suggested title, salary band, exact outlook/reason | FAIL | Not represented in `MarketBrief` | No validated fields. |
| Original/actual constraints, answers, retries in final brief | PARTIAL | Checkpoint trace contains them | They are displayed separately, not embedded in the final Pydantic brief. |
| Robust API/model failure tests | PARTIAL | Mock quota/cache tests; structured-output retries in `llm.py` | Missing isolated timeout, duplicate/irrelevant, zero/few, >200, mixed-period/currency, vague-answer, and backend-disconnect tests. |
| Genuine clear and ambiguous artifacts in `samples/` | FAIL | `samples/` has no completed bundles | Do not fabricate; existing genuine sessions may be exported after review using the opt-in sample ZIP route. |
| README / `.env.example` / write-up / walkthrough | PARTIAL | Files exist | README lacks current API/history/report details; `writeup.md` and `demo-script.md` contain outdated “not implemented” language. |
| Secret/PDF/git hygiene | PARTIAL | `.gitignore` has required exclusions; `.env.example` placeholders | No commits exist (`git log` count 0), so meaningful history/secrets-in-history cannot be verified. All project files are untracked. |

## Tests actually run in this audit

| Command | Actual outcome |
| --- | --- |
| `python -m pytest -q` | **7 passed** |
| `python -m ruff check backend` | **All checks passed** |
| `npm test -- --run` | **4 passed** in 2 test files |
| `npm run lint` | **Passed** |
| `npm run build` | **Passed** |
| `GET /health` | HTTP 200, `{"status":"ok","service":"marketscout"}` |
| Existing cached report endpoint | HTTP 200 for thread `a12ac78d-3cb0-409c-8ced-57ee495293bf` |

No new Gemini or Adzuna request was made. These are not substitutes for fresh live end-to-end evidence.

## Important blockers before submission

1. Expand the Pydantic report schema and deterministic analysis for percentiles, compatible salary filtering, insight evidence/confidence, outlook, recommended title/band, original/effective constraints, and answers.
2. Add relevance filtering, country-safe refinement rules, skill alias normalization/evidence, and tests.
3. Add >200 posting batching only if implemented with actual tested `Send`; otherwise document a bounded input limit.
4. Add genuine sample bundles from reviewed persisted sessions; do not rerun or fabricate them.
5. Update README, write-up, and demo script to match the implementation; create a clean initial commit after reviewing ignored files.
6. Restart the local backend once to load newly added session-management routes before browser testing them.

## Interview explanation

LangGraph owns durable execution state; the UI owns only the selected `thread_id`. `interrupt()` checkpoints before a human response, and FastAPI resumes that exact configuration with `Command(resume=...)`. Search planning is approval-gated; Gemini is bound to a constrained Adzuna tool, whose Pydantic arguments are overwritten with approved plan values before the one API call. Deterministic Python computes factual aggregations, while Gemini receives sanitized excerpts only for qualitative wording. Current gaps are evidence richness and validation—not UI presentation—and should be discussed candidly.
