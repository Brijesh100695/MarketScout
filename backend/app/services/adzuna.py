"""Quota-aware Adzuna Jobs API adapter and LangChain tool factory."""

from __future__ import annotations

import hashlib
import json
import sqlite3
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
from langchain_core.tools import tool

from app.agent.schemas import JobPosting, JobsSearchInput
from app.config import Settings, get_settings

ADZUNA_BASE_URL = "https://api.adzuna.com/v1/api"
CURRENCY_BY_COUNTRY = {"in": "INR", "gb": "GBP", "us": "USD", "au": "AUD", "ca": "CAD"}


class JobsApiError(RuntimeError):
    def __init__(self, category: str, message: str) -> None:
        super().__init__(message)
        self.category = category


@dataclass(frozen=True)
class JobsSearchResult:
    postings: list[JobPosting]
    total_count: int
    cached: bool


class JobsCache:
    """SQLite cache and non-secret API usage counter for the small test quota."""

    def __init__(self, database_path: Path) -> None:
        database_path.parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(database_path, check_same_thread=False)
        self.connection.execute(
            """
            CREATE TABLE IF NOT EXISTS jobs_api_cache (
                cache_key TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                expires_at TEXT NOT NULL
            )
            """
        )
        self.connection.execute(
            """
            CREATE TABLE IF NOT EXISTS jobs_api_usage (
                provider TEXT PRIMARY KEY,
                api_calls INTEGER NOT NULL DEFAULT 0,
                last_called_at TEXT,
                last_error_category TEXT
            )
            """
        )
        self.connection.commit()

    @staticmethod
    def make_key(arguments: dict[str, Any]) -> str:
        normalized = {
            **arguments,
            "query": str(arguments.get("query", "")).strip().lower(),
            "location": str(arguments.get("location") or "").strip().lower() or None,
            "country": str(arguments.get("country", "")).strip().lower(),
            "experience_keywords": sorted(
                str(keyword).strip().lower()
                for keyword in arguments.get("experience_keywords", [])
                if str(keyword).strip()
            ),
        }
        canonical = json.dumps(normalized, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    def get(self, cache_key: str) -> dict[str, Any] | None:
        row = self.connection.execute(
            "SELECT payload, expires_at FROM jobs_api_cache WHERE cache_key = ?", (cache_key,)
        ).fetchone()
        if not row or datetime.fromisoformat(row[1]) <= datetime.now(UTC):
            return None
        return json.loads(row[0])

    def set(self, cache_key: str, payload: dict[str, Any], ttl_seconds: int) -> None:
        expires_at = (datetime.now(UTC) + timedelta(seconds=ttl_seconds)).isoformat()
        self.connection.execute(
            """
            INSERT INTO jobs_api_cache(cache_key, payload, expires_at) VALUES (?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
                payload = excluded.payload,
                expires_at = excluded.expires_at
            """,
            (cache_key, json.dumps(payload), expires_at),
        )
        self.connection.commit()

    def record_call(self, error_category: str | None = None) -> None:
        self.connection.execute(
            """
            INSERT INTO jobs_api_usage(provider, api_calls, last_called_at, last_error_category)
            VALUES ('adzuna', 1, CURRENT_TIMESTAMP, ?)
            ON CONFLICT(provider) DO UPDATE SET
                api_calls = jobs_api_usage.api_calls + 1,
                last_called_at = CURRENT_TIMESTAMP,
                last_error_category = excluded.last_error_category
            """,
            (error_category,),
        )
        self.connection.commit()

    def usage(self) -> dict[str, Any]:
        row = self.connection.execute(
            "SELECT api_calls, last_called_at, last_error_category "
            "FROM jobs_api_usage WHERE provider = 'adzuna'"
        ).fetchone()
        if not row:
            return {"api_calls": 0, "last_called_at": None, "last_error_category": None}
        return {"api_calls": row[0], "last_called_at": row[1], "last_error_category": row[2]}


class AdzunaClient:
    """One-page-per-invocation API client. Callers control retry behaviour."""

    def __init__(self, settings: Settings | None = None, cache: JobsCache | None = None) -> None:
        self.settings = settings or get_settings()
        self.cache = cache or JobsCache(self.settings.checkpoint_db_path)

    def search(self, request: JobsSearchInput) -> JobsSearchResult:
        if not self.settings.adzuna_configured:
            raise JobsApiError("configuration_required", "Jobs API configuration required.")
        arguments = request.model_dump(mode="json")
        cache_key = self.cache.make_key(arguments)
        cached = self.cache.get(cache_key)
        if cached is not None:
            return self._result_from_payload(cached, country=request.country, cached_result=True)

        query = " ".join([request.query, *request.experience_keywords]).strip()
        params = {
            "app_id": self.settings.adzuna_app_id.get_secret_value(),
            "app_key": self.settings.adzuna_app_key.get_secret_value(),
            "what": query,
            "results_per_page": request.results_per_page,
            "content-type": "application/json",
        }
        if request.location:
            params["where"] = request.location
        url = f"{ADZUNA_BASE_URL}/jobs/{request.country.lower()}/search/{request.page}"
        try:
            with httpx.Client(timeout=self.settings.request_timeout_seconds) as client:
                response = client.get(url, params=params, headers={"Accept": "application/json"})
        except httpx.TimeoutException as exc:
            self.cache.record_call("timeout")
            raise JobsApiError("timeout", "Jobs API request timed out.") from exc
        except httpx.HTTPError as exc:
            self.cache.record_call("network_error")
            raise JobsApiError("network_error", "Jobs API network request failed.") from exc

        if response.status_code in (401, 403):
            self.cache.record_call("invalid_credentials")
            raise JobsApiError(
                "invalid_credentials", "Jobs API rejected the configured credentials."
            )
        if response.status_code == 429:
            self.cache.record_call("quota_exhausted")
            raise JobsApiError("quota_exhausted", "Jobs API quota or rate limit reached.")
        if response.status_code >= 400:
            self.cache.record_call("upstream_error")
            raise JobsApiError("upstream_error", "Jobs API returned an unexpected error.")
        self.cache.record_call()
        try:
            payload = response.json()
        except ValueError as exc:
            raise JobsApiError("invalid_response", "Jobs API returned invalid JSON.") from exc
        self.cache.set(cache_key, payload, self.settings.jobs_cache_ttl_seconds)
        return self._result_from_payload(payload, country=request.country, cached_result=False)

    def _result_from_payload(
        self, payload: dict[str, Any], *, country: str, cached_result: bool
    ) -> JobsSearchResult:
        postings = [
            self.normalize(item, country=country)
            for item in payload.get("results", [])
            if item.get("id")
        ]
        return JobsSearchResult(
            postings=postings,
            total_count=int(payload.get("count", len(postings)) or 0),
            cached=cached_result,
        )

    @staticmethod
    def normalize(item: dict[str, Any], *, country: str = "in") -> JobPosting:
        location = item.get("location") or {}
        company = item.get("company") or {}
        salary_min = item.get("salary_min")
        salary_max = item.get("salary_max")
        return JobPosting(
            job_id=str(item["id"]),
            title=str(item.get("title") or "Untitled job"),
            company=company.get("display_name"),
            location=location.get("display_name"),
            description=str(item.get("description") or ""),
            salary_min=float(salary_min) if isinstance(salary_min, (int, float)) else None,
            salary_max=float(salary_max) if isinstance(salary_max, (int, float)) else None,
            currency=CURRENCY_BY_COUNTRY.get(country)
            if salary_min is not None or salary_max is not None
            else None,
            employment_type=item.get("contract_time") or item.get("contract_type"),
            posting_date=item.get("created"),
            source_url=item.get("redirect_url"),
        )


def create_adzuna_search_tool(client: AdzunaClient):
    """Return a real LangChain tool bound by the Gemini fetch node."""

    @tool("search_adzuna_jobs", args_schema=JobsSearchInput)
    def search_adzuna_jobs(
        query: str,
        location: str | None = None,
        country: str = "in",
        experience_keywords: list[str] | None = None,
        results_per_page: int = 25,
        page: int = 1,
    ) -> str:
        """Search real Adzuna job advertisements once using confirmed research constraints."""

        result = client.search(
            JobsSearchInput(
                query=query,
                location=location,
                country=country,
                experience_keywords=experience_keywords or [],
                results_per_page=results_per_page,
                page=page,
            )
        )
        return json.dumps(
            {
                "postings": [posting.model_dump(mode="json") for posting in result.postings],
                "total_count": result.total_count,
                "cached": result.cached,
            }
        )

    return search_adzuna_jobs
