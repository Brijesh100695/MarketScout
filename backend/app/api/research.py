"""API endpoints for starting, resuming, and exporting durable research sessions."""

import json
from io import BytesIO
from typing import Any
from uuid import uuid4
from zipfile import ZIP_DEFLATED, ZipFile

from fastapi import APIRouter, HTTPException, Request, Response, status
from langgraph.types import Command
from pydantic import BaseModel, Field

from app.agent.state import ResearchState

router = APIRouter(prefix="/api/research", tags=["research"])


class StartResearchRequest(BaseModel):
    request: str = Field(min_length=3, max_length=2_000)


class ResumeResearchRequest(BaseModel):
    responses: dict[str, Any] = Field(default_factory=dict)


class SessionMetadataUpdate(BaseModel):
    """Non-destructive presentation metadata, stored outside graph state."""

    display_name: str | None = Field(default=None, max_length=160)
    bookmarked: bool | None = None
    archived: bool | None = None


def _config(thread_id: str) -> dict[str, dict[str, str]]:
    return {"configurable": {"thread_id": thread_id}}


def _response(thread_id: str, result: dict, graph) -> dict:
    snapshot = graph.get_state(_config(thread_id))
    values = dict(snapshot.values) if snapshot.values else result
    interrupt_payloads = result.get("__interrupt__", []) or [
        interrupt for task in snapshot.tasks for interrupt in getattr(task, "interrupts", ())
    ]
    return {
        "thread_id": thread_id,
        "status": values.get("execution_status", "created"),
        "state": values,
        "interrupts": [getattr(item, "value", item) for item in interrupt_payloads],
    }


def _persist_response(request: Request, thread_id: str, result: dict) -> dict:
    response = _response(thread_id, result, request.app.state.research_graph)
    request.app.state.session_registry.upsert(thread_id, response["state"])
    return response


def _is_real_validated_report(values: dict[str, Any]) -> bool:
    """A report is visible only when it has checkpointed source-backed postings.

    This prevents incomplete and old mock-like sessions from being displayed as
    market intelligence merely because their status happens to say ``completed``.
    """
    postings = values.get("unique_job_postings", [])
    return bool(
        values.get("structured_market_brief")
        and values.get("markdown_report")
        and postings
        and all(isinstance(posting, dict) and posting.get("source_url") for posting in postings)
    )


def _enriched_sessions(
    request: Request, limit: int, *, include_archived: bool = False
) -> list[dict[str, Any]]:
    graph = request.app.state.research_graph
    sessions = request.app.state.session_registry.list_recent(
        limit, include_archived=include_archived
    )
    enriched: list[dict[str, Any]] = []
    for session in sessions:
        snapshot = graph.get_state(_config(session["thread_id"]))
        values = dict(snapshot.values) if snapshot.values else {}
        if values:
            session.update(
                {
                    "status": values.get("execution_status", session["status"]),
                    "job_count": len(values.get("unique_job_postings", [])),
                    "retrieved_count": len(values.get("retrieved_job_postings", [])),
                    "report_available": bool(
                        values.get("structured_market_brief") and values.get("markdown_report")
                    ),
                    "real_data": _is_real_validated_report(values),
                    "job_role": values.get("job_role"),
                    "requested_location": values.get("location"),
                    "experience_level": values.get("experience_level"),
                    "actual_location": (values.get("search_plan") or {}).get("location"),
                    "retry_count": values.get("retry_count", 0),
                }
            )
        else:
            session.update({"report_available": False, "real_data": False})
        enriched.append(session)
    return enriched


def _iso_timestamp(snapshot: Any) -> str | None:
    value = getattr(snapshot, "created_at", None)
    return str(value) if value else None


def _safe_plan(plan: Any) -> dict[str, Any] | None:
    if not isinstance(plan, dict):
        return None
    return {
        "query": plan.get("query"),
        "location": plan.get("location"),
        "country": plan.get("country"),
        "experience_keywords": plan.get("experience_keywords", []),
        "results_per_page": plan.get("results_per_page"),
        "refinement_reason": plan.get("refinement_reason"),
    }


def _trace_for_thread(request: Request, thread_id: str) -> dict[str, Any]:
    """Return monitor-safe data derived only from real LangGraph checkpoints."""
    graph = request.app.state.research_graph
    history = list(reversed(list(graph.get_state_history(_config(thread_id)))))
    if not history:
        raise HTTPException(status_code=404, detail="Research session not found")
    final_values = dict(history[-1].values)
    steps: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    retry_timeline: list[dict[str, Any]] = []
    for index, snapshot in enumerate(history):
        nodes = [node for node in getattr(snapshot, "next", ()) if node]
        timestamp = _iso_timestamp(snapshot)
        checkpoint_id = (
            getattr(snapshot, "config", {})
            .get("configurable", {})
            .get("checkpoint_id")
        )
        following_timestamp = (
            _iso_timestamp(history[index + 1]) if index + 1 < len(history) else None
        )
        for node in nodes:
            values = dict(snapshot.values)
            waiting = node in {"clarify_requirements", "approve_search_plan"} and (
                final_values.get("execution_status", "").startswith("waiting_")
            )
            terminal = node == nodes[-1] and index == len(history) - 1
            status = "waiting" if waiting else "running" if terminal else "completed"
            step = {
                "node": node,
                "checkpoint_id": checkpoint_id,
                "status": status,
                "started_at": timestamp,
                "completed_at": None if status != "completed" else following_timestamp,
                "input_summary": {
                    "job_role": values.get("job_role"),
                    "location": values.get("location"),
                    "retry_count": values.get("retry_count", 0),
                    "search_plan": _safe_plan(values.get("search_plan")),
                },
                "output_summary": {
                    "retrieved_jobs": len(values.get("retrieved_job_postings", [])),
                    "unique_jobs": len(values.get("unique_job_postings", [])),
                    "has_analysis": bool(values.get("analysis_results")),
                    "has_report": bool(values.get("structured_market_brief")),
                },
                "routing_next": nodes,
            }
            steps.append(step)
            events.append(
                {
                    "timestamp": timestamp,
                    "level": (
                        "HITL"
                        if node in {"clarify_requirements", "approve_search_plan"}
                        else "INFO"
                    ),
                    "node": node,
                    "message": f"Checkpoint scheduled {node}.",
                }
            )
            if status == "completed":
                events.append(
                    {
                        "timestamp": following_timestamp,
                        "level": "SUCCESS",
                        "node": node,
                        "message": f"Checkpoint advanced after {node}.",
                    }
                )
            if node == "fetch_jobs":
                retry_timeline.append(
                    {
                        "attempt": len(retry_timeline) + 1,
                        "timestamp": timestamp,
                        "plan": _safe_plan(values.get("search_plan")),
                        "retry_count": values.get("retry_count", 0),
                        "reason": values.get("search_plan", {}).get("refinement_reason")
                        if isinstance(values.get("search_plan"), dict)
                        else None,
                    }
                )
    for warning in final_values.get("warnings", []):
        if "retry" in str(warning).lower() or "insufficient" in str(warning).lower():
            events.append(
                {
                    "timestamp": None,
                    "level": "RETRY",
                    "node": "refine_search",
                    "message": warning,
                }
            )
    for error in final_values.get("api_errors", []):
        events.append(
            {
                "timestamp": None,
                "level": "ERROR",
                "node": "fetch_jobs",
                "message": str(error.get("message", "Jobs API error")),
            }
        )
    return {
        "thread_id": thread_id,
        "status": final_values.get("execution_status"),
        "checkpoint_count": len(history),
        "first_checkpoint_at": _iso_timestamp(history[0]),
        "last_checkpoint_at": _iso_timestamp(history[-1]),
        "original_request": final_values.get("original_request"),
        "original_constraints": final_values.get("extracted_requirements"),
        "effective_search_plan": _safe_plan(final_values.get("search_plan")),
        "clarification_questions": final_values.get("clarifying_questions", []),
        "clarification_responses": final_values.get("clarification_responses", {}),
        "approval_status": final_values.get("search_approval_status"),
        "retry_count": final_values.get("retry_count", 0),
        "retrieved_jobs": len(final_values.get("retrieved_job_postings", [])),
        "unique_jobs": len(final_values.get("unique_job_postings", [])),
        "tool_calls": [
            {
                "tool": "search_adzuna_jobs",
                "status": (
                    "observed" if final_values.get("retrieved_job_postings") else "not_observed"
                ),
                "postings_returned": len(final_values.get("retrieved_job_postings", [])),
            }
        ],
        "steps": steps,
        "events": sorted(events, key=lambda item: item["timestamp"] or "9999"),
        "retry_timeline": retry_timeline,
        "api_request_count": None,
        "cache_hits": None,
        "llm_token_usage": None,
        "warnings": final_values.get("warnings", []),
        "api_errors": final_values.get("api_errors", []),
    }


@router.post("/start", status_code=status.HTTP_201_CREATED)
def start_research(payload: StartResearchRequest, request: Request) -> dict:
    thread_id = str(uuid4())
    initial_state: ResearchState = {
        "session_id": thread_id,
        "original_request": payload.request.strip(),
        "conversation_history": [{"role": "user", "content": payload.request.strip()}],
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
    graph = request.app.state.research_graph
    result = graph.invoke(initial_state, _config(thread_id))
    return _persist_response(request, thread_id, result)


@router.post("/{thread_id}/resume")
def resume_research(thread_id: str, payload: ResumeResearchRequest, request: Request) -> dict:
    graph = request.app.state.research_graph
    snapshot = graph.get_state(_config(thread_id))
    if not snapshot.values:
        raise HTTPException(status_code=404, detail="Research session not found")
    has_interrupt = any(
        getattr(task, "interrupts", ()) for task in getattr(snapshot, "tasks", ())
    )
    if not has_interrupt:
        raise HTTPException(
            status_code=409,
            detail=(
                "This research session is not waiting for clarification or search-plan approval."
            ),
        )
    result = graph.invoke(Command(resume=payload.responses), _config(thread_id))
    return _persist_response(request, thread_id, result)


@router.get("/{thread_id}/status")
def research_status(thread_id: str, request: Request) -> dict:
    graph = request.app.state.research_graph
    snapshot = graph.get_state(_config(thread_id))
    if not snapshot.values:
        raise HTTPException(status_code=404, detail="Research session not found")
    response = {
        "thread_id": thread_id,
        "status": snapshot.values.get("execution_status"),
        "state": snapshot.values,
        "interrupts": [
            getattr(interrupt, "value", interrupt)
            for task in snapshot.tasks
            for interrupt in getattr(task, "interrupts", ())
        ],
    }
    request.app.state.session_registry.upsert(thread_id, snapshot.values)
    return response


@router.get("/{thread_id}/trace")
def research_trace(thread_id: str, request: Request) -> dict:
    return _trace_for_thread(request, thread_id)


@router.get("/{thread_id}/download/trace")
def download_trace(thread_id: str, request: Request) -> Response:
    trace = _trace_for_thread(request, thread_id)
    return Response(
        content=json.dumps(trace, indent=2),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="marketscout-{thread_id}-trace.json"'
        },
    )


@router.get("/history")
def research_history(request: Request, limit: int = 50) -> dict:
    safe_limit = max(1, min(limit, 100))
    return {"sessions": _enriched_sessions(request, safe_limit)}


@router.get("/history/all")
def research_history_all(request: Request, limit: int = 100) -> dict:
    """Include archived records for the management center; no checkpoints change."""
    safe_limit = max(1, min(limit, 100))
    return {"sessions": _enriched_sessions(request, safe_limit, include_archived=True)}


@router.patch("/{thread_id}/metadata")
def update_session_metadata(
    thread_id: str, payload: SessionMetadataUpdate, request: Request
) -> dict:
    if not payload.model_fields_set:
        raise HTTPException(status_code=422, detail="Provide at least one metadata field")
    graph = request.app.state.research_graph
    snapshot = graph.get_state(_config(thread_id))
    if not snapshot.values:
        raise HTTPException(status_code=404, detail="Research session not found")
    # Register first for checkpoints made before the lightweight index existed.
    request.app.state.session_registry.upsert(thread_id, dict(snapshot.values))
    try:
        request.app.state.session_registry.update_metadata(
            thread_id,
            display_name=(
                payload.display_name
                if "display_name" in payload.model_fields_set
                else None
            ),
            bookmarked=payload.bookmarked if "bookmarked" in payload.model_fields_set else None,
            archived=payload.archived if "archived" in payload.model_fields_set else None,
        )
    except KeyError as error:  # pragma: no cover - defensive after upsert
        raise HTTPException(status_code=404, detail="Research session not found") from error
    session = next(
        item
        for item in _enriched_sessions(request, 100, include_archived=True)
        if item["thread_id"] == thread_id
    )
    return {"session": session}


@router.get("/dashboard")
def research_dashboard(request: Request) -> dict:
    """Aggregate only source-backed persisted sessions; never query a jobs API."""
    sessions = _enriched_sessions(request, 100)
    graph = request.app.state.research_graph
    real_sessions = [session for session in sessions if session["real_data"]]
    global_job_ids: set[str] = set()
    for session in real_sessions:
        values = graph.get_state(_config(session["thread_id"])).values
        for posting in values.get("unique_job_postings", []):
            if isinstance(posting, dict):
                global_job_ids.add(str(posting.get("job_id") or posting.get("source_url")))
    latest_report = next((session for session in sessions if session["real_data"]), None)
    return {
        "total_sessions": len(sessions),
        "completed_sessions": sum(item["status"] == "completed" for item in sessions),
        "pending_clarifications": sum(
            item["status"] == "waiting_for_clarification" for item in sessions
        ),
        "pending_approvals": sum(item["status"] == "waiting_for_approval" for item in sessions),
        "cumulative_analyzed_postings": sum(item["job_count"] for item in real_sessions),
        "globally_unique_postings": len(global_job_ids),
        "validated_reports": len(real_sessions),
        "latest_report_thread_id": latest_report["thread_id"] if latest_report else None,
        "recent_activity": sessions[:8],
    }


@router.get("/{thread_id}/report")
def research_report(thread_id: str, request: Request) -> dict:
    snapshot = request.app.state.research_graph.get_state(_config(thread_id))
    if not snapshot.values:
        raise HTTPException(status_code=404, detail="Research session not found")
    brief = snapshot.values.get("structured_market_brief")
    markdown = snapshot.values.get("markdown_report")
    if not brief or not markdown:
        raise HTTPException(
            status_code=409, detail="A validated market report is not available for this session"
        )
    return {"thread_id": thread_id, "brief": brief, "markdown": markdown}


@router.get("/{thread_id}/download/json")
def download_json_report(thread_id: str, request: Request) -> Response:
    report = research_report(thread_id, request)
    return Response(
        content=json.dumps(report["brief"], indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="marketscout-{thread_id}.json"'},
    )


@router.get("/{thread_id}/download/markdown")
def download_markdown_report(thread_id: str, request: Request) -> Response:
    report = research_report(thread_id, request)
    return Response(
        content=report["markdown"],
        media_type="text/markdown",
        headers={"Content-Disposition": f'attachment; filename="marketscout-{thread_id}.md"'},
    )


@router.get("/{thread_id}/download/assessment-sample")
def download_assessment_sample(thread_id: str, request: Request) -> Response:
    """Export a genuine completed run without job-description redistribution.

    This is an opt-in download only. It packages the existing Pydantic brief,
    matching Markdown, and a sanitized checkpoint trace; it does not run or
    restart a search and omits full job descriptions.
    """
    report = research_report(thread_id, request)
    trace = _trace_for_thread(request, thread_id)
    sample_input = {
        "thread_id": thread_id,
        "original_request": trace.get("original_request"),
        "clarification_questions": trace.get("clarification_questions", []),
        "clarification_responses": trace.get("clarification_responses", {}),
        "approved_search_plan": trace.get("effective_search_plan"),
        "status": trace.get("status"),
        "provenance": "Existing persisted LangGraph checkpoint; no research rerun.",
    }
    artifact = BytesIO()
    with ZipFile(artifact, "w", ZIP_DEFLATED) as archive:
        archive.writestr("input.json", json.dumps(sample_input, indent=2))
        archive.writestr("brief.json", json.dumps(report["brief"], indent=2))
        archive.writestr("brief.md", report["markdown"])
        archive.writestr("execution.json", json.dumps(trace, indent=2))
    return Response(
        content=artifact.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": (
                f'attachment; filename="marketscout-{thread_id}-assessment-sample.zip"'
            )
        },
    )
