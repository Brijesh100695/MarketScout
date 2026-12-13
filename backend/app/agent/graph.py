"""Complete durable StateGraph for MarketScout research."""

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph

from app.agent.nodes import (
    analyze_market,
    analyze_request,
    approve_search_plan,
    clarify_requirements,
    fetch_jobs,
    generate_report,
    generate_search_plan,
    refine_search,
    require_jobs_api_configuration,
    validate_and_deduplicate_jobs,
)
from app.agent.routing import (
    route_after_analysis,
    route_after_approval,
    route_after_clarification,
    route_after_fetch,
    route_after_plan,
    route_after_validation,
)
from app.agent.state import ResearchState


def build_research_graph(checkpointer: BaseCheckpointSaver):
    """Compile the actual workflow; routing stays inside LangGraph edges."""

    workflow = StateGraph(ResearchState)
    workflow.add_node("analyze_request", analyze_request)
    workflow.add_node("clarify_requirements", clarify_requirements)
    workflow.add_node("generate_search_plan", generate_search_plan)
    workflow.add_node("approve_search_plan", approve_search_plan)
    workflow.add_node("require_jobs_api_configuration", require_jobs_api_configuration)
    workflow.add_node("fetch_jobs", fetch_jobs)
    workflow.add_node("validate_and_deduplicate_jobs", validate_and_deduplicate_jobs)
    workflow.add_node("refine_search", refine_search)
    workflow.add_node("analyze_market", analyze_market)
    workflow.add_node("generate_report", generate_report)

    workflow.add_edge(START, "analyze_request")
    workflow.add_conditional_edges(
        "analyze_request",
        route_after_analysis,
        {
            "clarify_requirements": "clarify_requirements",
            "generate_search_plan": "generate_search_plan",
        },
    )
    workflow.add_conditional_edges(
        "clarify_requirements",
        route_after_clarification,
        {
            "clarify_requirements": "clarify_requirements",
            "generate_search_plan": "generate_search_plan",
        },
    )
    workflow.add_conditional_edges(
        "generate_search_plan",
        route_after_plan,
        {
            "approve_search_plan": "approve_search_plan",
            "fetch_jobs": "fetch_jobs",
            "require_jobs_api_configuration": "require_jobs_api_configuration",
        },
    )
    workflow.add_conditional_edges(
        "approve_search_plan",
        route_after_approval,
        {
            "fetch_jobs": "fetch_jobs",
            "require_jobs_api_configuration": "require_jobs_api_configuration",
        },
    )
    workflow.add_conditional_edges(
        "fetch_jobs",
        route_after_fetch,
        {"validate_and_deduplicate_jobs": "validate_and_deduplicate_jobs", "end": END},
    )
    workflow.add_conditional_edges(
        "validate_and_deduplicate_jobs",
        route_after_validation,
        {"refine_search": "refine_search", "analyze_market": "analyze_market"},
    )
    workflow.add_edge("refine_search", "fetch_jobs")
    workflow.add_edge("analyze_market", "generate_report")
    workflow.add_edge("generate_report", END)
    workflow.add_edge("require_jobs_api_configuration", END)
    return workflow.compile(checkpointer=checkpointer)
