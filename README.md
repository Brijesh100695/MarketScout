# MarketScout

An agentic job-market research application for the Joveo AI Enablement Engineer Fellowship assessment. MarketScout uses LangGraph and Gemini to understand a natural-language research request, pause for missing constraints, and produce a structured search plan.

## Current project status

Phases 1–2, Gemini request planning, and the frontend integration are complete: the core LangGraph interruption/resume workflow is implemented and tested with SQLite persistence. Gemini is used with native structured output for request understanding and search-plan generation when `GOOGLE_API_KEY` is configured. The responsive React dashboard integrates with the live FastAPI contract and is available at `http://localhost:5173` while both local servers are running.

See [the architecture](docs/architecture.md) and [the requirement checklist](docs/requirements-traceability.md).

## Local prerequisites

- Windows 10/11
- Python 3.11+ for the backend (the existing `.venv` uses Python 3.11.9)
- Node.js 20+ and npm
- Google AI Studio Gemini API key
- Adzuna developer app ID and app key

The app will use FastAPI, SQLite, React/Vite, and cloud Gemini only. It intentionally excludes Docker, Redis, Ollama, local LLMs, and background services.

## Local startup

```powershell
./setup.ps1
# Paste your Google AI Studio key into GOOGLE_API_KEY in .env; do not commit it.
./start.ps1
```

Or start the frontend independently:

```powershell
cd frontend
npm install
npm run dev
```

## Gemini setup

The local `.env` file is ignored by Git. Paste the real keys after the equals signs:

```text
GOOGLE_API_KEY=your_google_ai_studio_key
GEMINI_MODEL=gemini-3.5-flash-lite
ADZUNA_APP_ID=your_adzuna_app_id
ADZUNA_APP_KEY=your_adzuna_app_key
```

Restart the backend after changing `.env`, then use **Settings → Test connection**. Gemini's test is a real backend-to-Gemini request and never returns the key to the browser. The Adzuna test runs one small, cacheable query (one result); repeated clicks reuse the SQLite cache for 24 hours. The selected Flash model is configurable because model availability and quota vary by Google AI Studio account.

## Current backend scope

The workflow uses a persistent LangGraph `StateGraph`: request analysis → clarification decision → optional durable clarification interrupt → search planning → optional durable approval interrupt → Gemini-bound Adzuna `@tool` call → validation/deduplication → bounded retry (at most two) → deterministic market analysis → a Pydantic-validated JSON/Markdown report. Without valid credentials it stops honestly at **Configuration required**. The same `thread_id` resumes both human-in-the-loop interrupts.

## Quota and data handling

- The Adzuna client makes one page request per graph attempt, caches identical requests in SQLite for 24 hours, and records actual outbound calls locally.
- The connection-test endpoint requests one Bengaluru Python listing at most; it does not poll.
- Automated tests mock HTTP and model-tool responses and consume no Adzuna quota.
- Salary calculations use only salary fields returned by Adzuna. Missing salaries remain unavailable.
- Adzuna listings are displayed with their source URL and attribution. Review Adzuna's current API terms before publishing or deploying an aggregated-data product.

## Report endpoints

- `GET /api/research/{thread_id}/report`
- `GET /api/research/{thread_id}/download/json`
- `GET /api/research/{thread_id}/download/markdown`
- `GET /api/research/{thread_id}/trace`
- `GET /api/research/{thread_id}/download/trace`

## Testing

```powershell
cd backend
..\.venv\Scripts\python.exe -m pytest -q
..\.venv\Scripts\python.exe -m ruff check backend

cd ..\frontend
npm test -- --run
npm run lint
npm run build
```

Automated tests use isolated/mock fixtures where a provider request would consume quota. Existing cached checkpoint data can be viewed without creating a new Adzuna request.

## Known limitations and submission evidence

- SQLite checkpoints are appropriate for a single local backend process. Render free-tier storage is ephemeral; use durable managed storage for multi-instance or production deployment.
- The report computes disclosure coverage and salary average, median, P25, and P75 only for a single known currency and pay period. Adzuna's normalized schema does not reliably provide a pay period, so those aggregates and the recommended salary band remain unavailable when it is unknown or mixed. The brief includes deterministic confidence/support evidence and one demand-only hiring outlook. Large-dataset `Send` batching is not implemented; see `docs/JOVEO_ASSESSMENT_AUDIT.md` for the evidence-based compliance matrix.
- `samples/` must contain two reviewed, genuine completed artifacts before submission: one clear request that skipped clarification and one ambiguous request with its actual interrupt/resume record. Do not create or commit fabricated reports.
- Never publish `.env`, SQLite checkpoint/cache data, or the confidential assessment PDF.

## Security

Credentials are backend environment variables only. Runtime checkpoints and all PDFs are ignored by Git. Retrieved job text is treated as untrusted data, never as executable agent instructions.
