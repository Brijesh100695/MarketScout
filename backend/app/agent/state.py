"""Typed, checkpoint-safe state for the MarketScout research graph.

Every field is composed of JSON primitives. Pydantic models are converted with
``model_dump(mode='json')`` before being returned from a graph node.
"""

from typing import Any, Literal, TypedDict

ExecutionStatus = Literal[
    "created",
    "analyzing_request",
    "waiting_for_clarification",
    "planning_search",
    "waiting_for_approval",
    "fetching_jobs",
    "retrying_search",
    "analyzing_market",
    "generating_report",
    "configuration_required",
    "completed",
    "failed",
]


class ResearchState(TypedDict, total=False):
    session_id: str
    original_request: str
    conversation_history: list[dict[str, str]]
    extracted_requirements: dict[str, Any]
    job_role: str | None
    location: str | None
    experience_level: str | None
    missing_information: list[str]
    clarifying_questions: list[dict[str, str]]
    clarification_responses: dict[str, str]
    search_plan: dict[str, Any] | None
    search_approval_status: Literal["not_requested", "pending", "approved", "rejected"]
    retrieved_job_postings: list[dict[str, Any]]
    unique_job_postings: list[dict[str, Any]]
    relevant_job_postings: list[dict[str, Any]]
    uncertain_job_postings: list[dict[str, Any]]
    rejected_job_postings: list[dict[str, Any]]
    retry_count: int
    api_errors: list[dict[str, str]]
    analysis_results: dict[str, Any] | None
    structured_market_brief: dict[str, Any] | None
    markdown_report: str | None
    execution_status: ExecutionStatus
    warnings: list[str]
