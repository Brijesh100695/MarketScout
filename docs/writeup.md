# MarketScout architecture write-up

## Architecture

MarketScout is a React/Vite dashboard over FastAPI. The backend compiles a LangGraph `StateGraph` in `backend/app/agent/graph.py` with a JSON-serializable `ResearchState` from `state.py`. SQLite stores LangGraph checkpoints by `thread_id`; a separate SQLite session registry stores only presentation metadata. Gemini provides structured request understanding, plan generation, tool selection, and qualitative report wording. The Adzuna adapter is a real LangChain tool; Python computes factual counts and salary statistics before the Pydantic `MarketBrief` is rendered into JSON and Markdown from the same object.

## Human-in-the-loop

`clarify_requirements` and `approve_search_plan` call LangGraph `interrupt()` before external search work. The browser submits answers to FastAPI’s resume endpoint, which calls `Command(resume=...)` with the original `thread_id`. Therefore a refresh or backend recreation resumes the same checkpoint instead of creating a second research execution. Search-plan approval is a quota-control checkpoint and supports constrained editing.

## Failure modes

Missing credentials stop at configuration-required; invalid tool/model/API responses become sanitized state errors; Adzuna cache and call tracking protect the small test quota; retries are capped at two. A result set below the configured minimum produces a partial-report warning. Job descriptions are untrusted and only sanitized excerpts are given to Gemini. SQLite is appropriate for this single-machine assessment but not a multi-instance production deployment. Salary data is only reported when returned by the source; current advanced salary comparability/percentile coverage is a known gap documented in the audit.

## What’s next

Before submission, add evidence/confidence fields to the brief, salary percentiles and currency/period controls, skill aliases and relevance checks, and genuine clear/ambiguous sample bundles. For deployment, use durable managed checkpoint storage, explicit CORS/environment configuration, and retain the API cache/rate-limit safeguards.
