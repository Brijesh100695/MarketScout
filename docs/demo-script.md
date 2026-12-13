# MarketScout demo walkthrough (2–3 minutes)

“MarketScout is an agentic job-market research application. It turns a natural-language hiring question into an approved, source-backed research workflow rather than returning a generic chat response.

The core workflow is in `backend/app/agent/graph.py`. It is a genuine LangGraph `StateGraph` over the typed `ResearchState` in `state.py`. Nodes analyse the request, decide whether clarification is required, create a plan, pause for approval, fetch jobs, deduplicate, retry at most twice, analyse the data, and generate a Pydantic report.

For a clear request such as entry-level Python developers in Bengaluru, the `route_after_analysis` conditional edge skips clarification. For an ambiguous request, `clarify_requirements` in `nodes.py` calls `interrupt()`. The frontend displays the exact questions. On Continue, FastAPI’s `resume_research` sends `Command(resume=...)` with the same `thread_id`; SQLite checkpoints mean it resumes instead of restarting.

The second interrupt is plan approval. This is important because an approved query can consume the limited Adzuna quota. In `fetch_jobs`, Gemini is bound to the real `search_adzuna_jobs` LangChain tool. Tool arguments are Pydantic-validated and then constrained to the approved plan before Adzuna is called. Results are cached, normalized, and deduplicated.

The reports page distinguishes programmatic observations from Gemini interpretation. JSON and Markdown originate from the same validated `MarketBrief`; source URLs and limitations remain visible. The workflow monitor displays checkpoint-derived nodes, retries, human-input pauses, and tool evidence, not simulated progress.

The key trade-off is evidence quality. The current audit documents remaining work: richer salary percentiles and comparability rules, insight confidence/support fields, relevance and alias normalization, and genuine checked sample bundles. I would explain these openly rather than claim unsupported labour-market conclusions.”
