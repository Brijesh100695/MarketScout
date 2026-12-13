"""Mock-only tests: they make no network calls and consume no Adzuna quota."""

import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from app.agent import nodes
from app.agent.schemas import JobsSearchInput
from app.config import Settings
from app.services.adzuna import AdzunaClient, JobsApiError, JobsCache
from app.services.reporting import analyze_postings, build_market_brief, render_markdown


class FakeResponse:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


class FakeHttpClient:
    def __init__(self, response: FakeResponse):
        self.response = response
        self.requests = 0

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def get(self, *_args, **_kwargs):
        self.requests += 1
        return self.response


def test_adzuna_client_normalizes_and_caches_a_mocked_response(tmp_path):
    database = tmp_path / "jobs.sqlite"
    settings = Settings(
        checkpoint_db_path=database,
        adzuna_app_id="test-id",
        adzuna_app_key="test-key",
    )
    payload = {
        "count": 1,
        "results": [
            {
                "id": "ad-1",
                "title": "Python Developer",
                "company": {"display_name": "Example Co"},
                "location": {"display_name": "Bengaluru"},
                "description": "Python and FastAPI",
                "salary_min": 500000,
                "salary_max": 700000,
                "redirect_url": "https://example.test/job/1",
            }
        ],
    }
    fake_http = FakeHttpClient(FakeResponse(200, payload))
    client = AdzunaClient(settings, JobsCache(database))
    query = JobsSearchInput(query="python developer", location="Bengaluru", country="in")
    with patch("app.services.adzuna.httpx.Client", return_value=fake_http):
        first = client.search(query)
        second = client.search(query)
    assert fake_http.requests == 1
    assert first.postings[0].company == "Example Co"
    assert first.postings[0].currency == "INR"
    assert second.cached is True
    assert client.cache.usage()["api_calls"] == 1


def test_adzuna_quota_error_is_recorded_once(tmp_path):
    database = tmp_path / "jobs.sqlite"
    settings = Settings(
        checkpoint_db_path=database,
        adzuna_app_id="test-id",
        adzuna_app_key="test-key",
    )
    client = AdzunaClient(settings, JobsCache(database))
    fake_http = FakeHttpClient(FakeResponse(429, {}))
    with patch("app.services.adzuna.httpx.Client", return_value=fake_http):
        with pytest.raises(JobsApiError, match="quota") as error:
            client.search(JobsSearchInput(query="python developer"))
    assert error.value.category == "quota_exhausted"
    assert client.cache.usage()["api_calls"] == 1


def test_fetch_node_uses_model_bound_tool(monkeypatch):
    class FakeTool:
        def invoke(self, _args):
            return json.dumps({"postings": [{"job_id": "1", "title": "Python Developer"}]})

    class FakeModel:
        def __init__(self):
            self.bound_tools = []

        def bind_tools(self, tools):
            self.bound_tools = tools
            return self

        def invoke(self, _messages):
            return SimpleNamespace(tool_calls=[{"args": {"query": "wrong value"}}])

    model = FakeModel()
    monkeypatch.setattr(nodes, "create_gemini_model", lambda: model)
    monkeypatch.setattr(nodes, "AdzunaClient", lambda: object())
    monkeypatch.setattr(nodes, "create_adzuna_search_tool", lambda _client: FakeTool())
    result = nodes.fetch_jobs(
        {
            "search_plan": {
                "query": "python developer",
                "location": "Bengaluru",
                "country": "in",
                "experience_keywords": ["entry-level"],
                "results_per_page": 25,
                "max_pages": 1,
            },
            "warnings": [],
            "api_errors": [],
        }
    )
    assert model.bound_tools
    assert result["retrieved_job_postings"][0]["job_id"] == "1"


def test_analysis_refuses_mixed_currency_salary_aggregation_and_normalizes_skills():
    analysis = analyze_postings(
        [
            {
                "job_id": "one",
                "title": "Backend Developer",
                "description": "Postgres, JavaScript and Python",
                "salary_min": 50_000,
                "salary_max": 70_000,
                "currency": "INR",
            },
            {
                "job_id": "two",
                "title": "Platform Engineer",
                "description": "PostgreSQL, Java and Python",
                "salary_min": 60_000,
                "salary_max": 80_000,
                "currency": "GBP",
            },
        ]
    )

    assert analysis.salary_statistics.count == 2
    assert analysis.salary_statistics.median is None
    assert analysis.salary_statistics.currency is None
    skills = {item["name"]: item["count"] for item in analysis.top_skills}
    assert skills["postgresql"] == 2
    assert skills["java"] == 1
    assert skills["javascript"] == 1


def test_validation_preserves_original_constraints_while_broadening_results():
    result = nodes.validate_and_deduplicate_jobs(
        {
            "job_role": "Python developer",
            "location": "Bengaluru",
            "experience_level": "entry-level",
            "warnings": [],
            "retrieved_job_postings": [
                {"job_id": "match", "title": "Junior Python Developer", "location": "Bangalore"},
                {"job_id": "uncertain", "title": "Python Developer", "location": "Bengaluru"},
                {"job_id": "senior", "title": "Senior Python Developer", "location": "Bengaluru"},
                {"job_id": "role", "title": "Junior Java Developer", "location": "Bengaluru"},
                {"job_id": "location", "title": "Junior Python Developer", "location": "Mumbai"},
                {"job_id": "match", "title": "Duplicate Python Developer", "location": "Bengaluru"},
            ],
        }
    )

    assert [posting["job_id"] for posting in result["relevant_job_postings"]] == ["match"]
    assert [posting["job_id"] for posting in result["uncertain_job_postings"]] == ["uncertain"]
    assert len(result["rejected_job_postings"]) == 3
    assert [posting["job_id"] for posting in result["unique_job_postings"]] == [
        "match",
        "uncertain",
    ]


def test_analysis_calculates_percentiles_only_for_one_known_currency():
    analysis = analyze_postings(
        [
            {
                "job_id": str(value),
                "title": "Python Developer",
                "salary_min": value,
                "salary_max": value,
                "currency": "INR",
                "salary_period": "annual",
            }
            for value in (100, 200, 300, 400)
        ]
    )

    salary = analysis.salary_statistics
    assert salary.disclosure_percentage == 100
    assert salary.median == 250
    assert salary.percentile_25 == 175
    assert salary.percentile_75 == 325
    assert salary.pay_period == "annual"


def test_market_brief_has_traceable_insights_and_consistent_salary_exports(monkeypatch):
    """Strict brief additions are derived from evidence, not a language-model assertion."""

    monkeypatch.setattr("app.services.reporting.invoke_structured", lambda *_args, **_kwargs: None)
    postings = [
        {
            "job_id": str(value),
            "title": "Python Developer",
            "company": "Example Co",
            "description": "Python and PostgreSQL",
            "salary_min": value,
            "salary_max": value,
            "currency": "INR",
            "salary_period": "annual",
            "source_url": f"https://example.test/{value}",
        }
        for value in (100, 200, 300, 400, 500)
    ]
    analysis = analyze_postings(postings)
    brief, _warnings = build_market_brief(
        original_request="Analyze Python developers in Bengaluru.",
        search_plan={"query": "python developer", "country": "in"},
        analysis=analysis,
        postings=postings,
        warnings=[],
    )
    markdown = render_markdown(brief)

    assert brief.recommended_job_title == "Python Developer"
    assert brief.recommended_salary_band is not None
    assert brief.recommended_salary_band.minimum == 200
    assert brief.recommended_salary_band.maximum == 400
    assert brief.hiring_outlook == "Competitive"
    assert all(insight.confidence == "High" for insight in brief.evidence_backed_insights)
    assert all(insight.supporting_postings == 5 for insight in brief.evidence_backed_insights)
    assert '"percentile_25":200.0' in brief.model_dump_json()
    assert "Median reported salary: 300.0 INR per annual" in markdown
    assert "P25 reported salary: 200.0 INR per annual" in markdown
    assert "P75 reported salary: 400.0 INR per annual" in markdown
    assert "Salary disclosure: 100.0%" in markdown
    assert "Hiring outlook: Competitive" in markdown
    assert "Confidence: High; supporting postings: 5." in markdown


def test_unknown_salary_period_is_not_aggregated_or_recommended(monkeypatch):
    monkeypatch.setattr("app.services.reporting.invoke_structured", lambda *_args, **_kwargs: None)
    postings = [
        {
            "job_id": str(value),
            "title": "Python Developer",
            "salary_min": value,
            "salary_max": value,
            "currency": "INR",
        }
        for value in (100, 200, 300)
    ]
    analysis = analyze_postings(postings)
    brief, _warnings = build_market_brief(
        original_request="Analyze Python developers.",
        search_plan={"query": "python developer", "country": "in"},
        analysis=analysis,
        postings=postings,
        warnings=[],
    )

    assert analysis.salary_statistics.disclosure_percentage == 100
    assert analysis.salary_statistics.median is None
    assert analysis.salary_statistics.pay_period is None
    assert brief.recommended_salary_band is None
    assert "pay period" in brief.data_limitations[2]
