"""Serializable models exchanged by graph nodes and the API layer."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ExtractedRequirements(BaseModel):
    job_role: str | None = None
    location: str | None = None
    experience_level: str | None = None
    country: str | None = None
    keywords: list[str] = Field(default_factory=list)


class ClarifyingQuestion(BaseModel):
    field: Literal["job_role", "location", "experience_level"]
    question: str


class RequestUnderstanding(BaseModel):
    """Bounded, serializable Gemini output for a research request."""

    job_role: str | None = None
    location: str | None = None
    experience_level: str | None = None
    country: str | None = None
    keywords: list[str] = Field(default_factory=list, max_length=12)
    clarifying_questions: list[ClarifyingQuestion] = Field(default_factory=list, max_length=3)


class SearchPlan(BaseModel):
    query: str
    location: str | None = None
    country: str
    experience_keywords: list[str] = Field(default_factory=list)
    results_per_page: int = Field(default=25, ge=1, le=50)
    max_pages: int = Field(default=3, ge=1, le=10)
    refinement_reason: str | None = None


class MarketBriefDraft(BaseModel):
    """Gemini's qualitative output; factual statistics remain programmatic."""

    market_summary: str = Field(min_length=1, max_length=3_000)
    demand_signals: list[str] = Field(default_factory=list, max_length=8)
    recommendations: list[str] = Field(default_factory=list, max_length=8)
    limitations: list[str] = Field(default_factory=list, max_length=8)


class JobPosting(BaseModel):
    """Normalized, source-preserving public job listing."""

    job_id: str
    title: str
    company: str | None = None
    location: str | None = None
    description: str = ""
    salary_min: float | None = None
    salary_max: float | None = None
    currency: str | None = None
    employment_type: str | None = None
    posting_date: str | None = None
    source_url: str | None = None
    source: Literal["Adzuna"] = "Adzuna"


class SalaryStatistics(BaseModel):
    count: int = 0
    disclosure_percentage: float = 0.0
    average: float | None = None
    median: float | None = None
    percentile_25: float | None = None
    percentile_75: float | None = None
    minimum: float | None = None
    maximum: float | None = None
    currency: str | None = None


class MarketAnalysis(BaseModel):
    total_unique_jobs: int
    companies_identified: int
    top_skills: list[dict[str, Any]] = Field(default_factory=list)
    top_companies: list[dict[str, Any]] = Field(default_factory=list)
    common_titles: list[dict[str, Any]] = Field(default_factory=list)
    employment_types: list[dict[str, Any]] = Field(default_factory=list)
    location_distribution: list[dict[str, Any]] = Field(default_factory=list)
    experience_requirements: list[dict[str, Any]] = Field(default_factory=list)
    salary_statistics: SalaryStatistics


class MarketBrief(BaseModel):
    """Single validated source for the JSON and Markdown exports."""

    research_request: str
    generated_at: datetime
    search_plan: SearchPlan
    observed_analysis: MarketAnalysis
    market_summary: str | None = None
    demand_signals: list[str] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    data_limitations: list[str] = Field(default_factory=list)
    methodology: str
    source_references: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class JobsSearchInput(BaseModel):
    query: str = Field(min_length=2, max_length=120)
    location: str | None = Field(default=None, max_length=120)
    country: str = Field(default="in", min_length=2, max_length=2)
    experience_keywords: list[str] = Field(default_factory=list, max_length=4)
    results_per_page: int = Field(default=25, ge=1, le=50)
    page: int = Field(default=1, ge=1, le=10)
