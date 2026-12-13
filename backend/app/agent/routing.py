"""Conditional edge functions for the persistent research StateGraph."""

from typing import Literal

from app.agent.state import ResearchState
from app.config import get_settings


def route_after_analysis(
    state: ResearchState,
) -> Literal["clarify_requirements", "generate_search_plan"]:
    return "clarify_requirements" if state.get("missing_information") else "generate_search_plan"


def route_after_clarification(
    state: ResearchState,
) -> Literal["clarify_requirements", "generate_search_plan"]:
    """Re-interrupt instead of silently planning from blank user answers."""

    return "clarify_requirements" if state.get("missing_information") else "generate_search_plan"


def route_after_plan(
    state: ResearchState,
) -> Literal["approve_search_plan", "fetch_jobs", "require_jobs_api_configuration"]:
    settings = get_settings()
    if settings.require_search_approval and state.get("search_approval_status") != "approved":
        return "approve_search_plan"
    return "fetch_jobs" if settings.adzuna_configured else "require_jobs_api_configuration"


def route_after_approval(
    state: ResearchState,
) -> Literal["fetch_jobs", "require_jobs_api_configuration"]:
    return "fetch_jobs" if get_settings().adzuna_configured else "require_jobs_api_configuration"


def route_after_validation(state: ResearchState) -> Literal["analyze_market", "refine_search"]:
    settings = get_settings()
    if len(state.get("unique_job_postings", [])) >= settings.min_postings:
        return "analyze_market"
    if state.get("retry_count", 0) < settings.max_search_retries:
        return "refine_search"
    return "analyze_market"


def route_after_fetch(state: ResearchState) -> Literal["validate_and_deduplicate_jobs", "end"]:
    return "end" if state.get("execution_status") == "failed" else "validate_and_deduplicate_jobs"
