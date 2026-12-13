import sqlite3
from types import SimpleNamespace

import pytest
from app.agent import nodes, routing
from app.agent.graph import build_research_graph
from app.agent.llm import GeminiConfigurationError
from app.api.research import ResumeResearchRequest, resume_research
from app.config import Settings
from app.storage.checkpoints import create_sqlite_checkpointer
from fastapi import HTTPException
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.types import Command


@pytest.fixture(autouse=True)
def offline_provider_settings(monkeypatch, tmp_path):
    """Graph tests must never inherit real local provider credentials."""

    settings = Settings(
        checkpoint_db_path=tmp_path / "offline-settings.sqlite",
        google_api_key="",
        adzuna_app_id="",
        adzuna_app_key="",
    )
    monkeypatch.setattr(nodes, "get_settings", lambda: settings)
    monkeypatch.setattr(routing, "get_settings", lambda: settings)

    def no_gemini(*_args, **_kwargs):
        raise GeminiConfigurationError("offline test")

    monkeypatch.setattr(nodes, "invoke_structured", no_gemini)


def make_graph():
    saver = SqliteSaver(sqlite3.connect(":memory:", check_same_thread=False))
    saver.setup()
    return build_research_graph(saver)


def base_state(request: str, session_id: str) -> dict:
    return {
        "session_id": session_id,
        "original_request": request,
        "conversation_history": [{"role": "user", "content": request}],
        "search_approval_status": "not_requested",
        "retrieved_job_postings": [],
        "unique_job_postings": [],
        "relevant_job_postings": [],
        "uncertain_job_postings": [],
        "rejected_job_postings": [],
        "retry_count": 0,
        "api_errors": [],
        "analysis_results": None,
        "structured_market_brief": None,
        "markdown_report": None,
        "warnings": [],
        "execution_status": "created",
    }


def test_clear_request_skips_clarification_and_creates_search_plan():
    graph = make_graph()
    paused = graph.invoke(
        base_state(
            "Analyze the job market for entry-level Python developers in Bengaluru, India.",
            "clear-1",
        ),
        {"configurable": {"thread_id": "clear-1"}},
    )

    assert "__interrupt__" in paused
    assert (
        graph.get_state({"configurable": {"thread_id": "clear-1"}}).values["execution_status"]
        == "waiting_for_approval"
    )
    result = graph.invoke(
        Command(resume={"action": "approve"}), {"configurable": {"thread_id": "clear-1"}}
    )
    assert result["execution_status"] == "configuration_required"
    assert result["search_plan"]["query"] == "python developer"
    assert result["search_plan"]["location"] == "Bengaluru"


def test_ambiguous_request_interrupts_and_resumes_on_same_thread():
    graph = make_graph()
    config = {"configurable": {"thread_id": "ambiguous-1"}}
    paused = graph.invoke(base_state("Find good software jobs.", "ambiguous-1"), config)

    assert "__interrupt__" in paused
    assert graph.get_state(config).values["execution_status"] == "waiting_for_clarification"

    approval_pause = graph.invoke(
        Command(
            resume={
                "job_role": "Python developer",
                "location": "Bengaluru",
                "experience_level": "entry-level",
            }
        ),
        config,
    )

    assert "__interrupt__" in approval_pause
    resumed = graph.invoke(Command(resume={"action": "approve"}), config)
    assert resumed["execution_status"] == "configuration_required"
    assert resumed["search_plan"]["query"] == "Python developer"
    assert resumed["search_plan"]["location"] == "Bengaluru"


def test_blank_clarification_re_interrupts_instead_of_creating_a_broad_plan():
    graph = make_graph()
    config = {"configurable": {"thread_id": "blank-clarification"}}
    paused = graph.invoke(base_state("Find good software jobs.", "blank-clarification"), config)
    assert "__interrupt__" in paused

    second_pause = graph.invoke(Command(resume={}), config)
    persisted = graph.get_state(config).values

    assert "__interrupt__" in second_pause
    assert persisted["execution_status"] == "waiting_for_clarification"
    assert persisted["missing_information"] == [
        "job_role",
        "location",
        "experience_level",
    ]
    assert persisted.get("search_plan") is None


def test_resume_completed_session_returns_conflict_without_invoking_graph():
    class CompletedGraph:
        def get_state(self, _config):
            return SimpleNamespace(values={"execution_status": "completed"}, tasks=[])

        def invoke(self, *_args):  # pragma: no cover - the assertion is that this is not called
            raise AssertionError("Completed research must not be resumed")

    request = SimpleNamespace(
        app=SimpleNamespace(state=SimpleNamespace(research_graph=CompletedGraph()))
    )
    with pytest.raises(HTTPException) as error:
        resume_research("complete-thread", ResumeResearchRequest(), request)
    assert error.value.status_code == 409


def test_sqlite_checkpoint_survives_graph_recreation(tmp_path):
    database = tmp_path / "checkpoints.sqlite"
    config = {"configurable": {"thread_id": "durable-1"}}

    first_graph = build_research_graph(create_sqlite_checkpointer(database))
    paused = first_graph.invoke(base_state("Find good software jobs.", "durable-1"), config)
    assert "__interrupt__" in paused

    recreated_graph = build_research_graph(create_sqlite_checkpointer(database))
    approval_pause = recreated_graph.invoke(
        Command(
            resume={
                "job_role": "Data analyst",
                "location": "Mumbai",
                "experience_level": "mid-level",
            }
        ),
        config,
    )

    assert "__interrupt__" in approval_pause
    resumed = recreated_graph.invoke(Command(resume={"action": "approve"}), config)
    assert resumed["execution_status"] == "configuration_required"
    assert resumed["search_plan"]["query"] == "Data analyst"
