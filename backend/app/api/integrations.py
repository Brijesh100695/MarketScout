"""Non-secret provider-status and connection-test endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.agent.llm import classify_gemini_error, create_gemini_model
from app.agent.schemas import JobsSearchInput
from app.config import get_settings
from app.services.adzuna import AdzunaClient, JobsApiError

router = APIRouter(prefix="/api/integrations", tags=["integrations"])


class ProviderStatus(BaseModel):
    status: str
    message: str
    model: str | None = None
    api_calls: int | None = None


class IntegrationStatusResponse(BaseModel):
    gemini: ProviderStatus
    adzuna: ProviderStatus


def _gemini_status(request: Request) -> ProviderStatus:
    settings = get_settings()
    last_status = getattr(request.app.state, "gemini_connection_status", None)
    if not settings.gemini_configured:
        return ProviderStatus(
            status="not_configured",
            message="Set GOOGLE_API_KEY in the local .env file.",
            model=settings.gemini_model,
        )
    if last_status:
        return ProviderStatus(
            status=last_status["status"],
            message=last_status["message"],
            model=settings.gemini_model,
        )
    return ProviderStatus(
        status="not_verified",
        message="Key detected. Use Test connection to make a real Gemini request.",
        model=settings.gemini_model,
    )


def _adzuna_status(request: Request) -> ProviderStatus:
    settings = get_settings()
    usage = AdzunaClient(settings).cache.usage()
    if not settings.adzuna_configured:
        return ProviderStatus(
            status="configuration_pending",
            message="Jobs API configuration required.",
            api_calls=usage["api_calls"],
        )
    successfully_tested = (
        getattr(request.app.state, "adzuna_connection_status", None) == "connected"
        or (usage["api_calls"] > 0 and usage["last_error_category"] is None)
    )
    if successfully_tested:
        return ProviderStatus(
            status="connected",
            message="A successful Adzuna request is recorded in the local quota cache.",
            api_calls=usage["api_calls"],
        )
    return ProviderStatus(
        status="not_verified",
        message="Credentials detected. Use the one-request Adzuna test before research.",
        api_calls=usage["api_calls"],
    )


@router.get("/status", response_model=IntegrationStatusResponse)
def integration_status(request: Request) -> IntegrationStatusResponse:
    return IntegrationStatusResponse(gemini=_gemini_status(request), adzuna=_adzuna_status(request))


@router.post("/gemini/test", response_model=ProviderStatus)
def test_gemini_connection(request: Request) -> ProviderStatus:
    """Make one real, minimal backend-to-Gemini request without exposing a key."""

    settings = get_settings()
    try:
        model = create_gemini_model(settings)
        response = model.invoke("Reply with exactly: MarketScout Gemini connection verified.")
        if not str(response.content).strip():
            raise RuntimeError("Gemini returned an empty response.")
    except Exception as exc:  # Normalized UI states; no provider exception is leaked.
        category = classify_gemini_error(exc)
        messages = {
            "not_configured": (
                "Set GOOGLE_API_KEY in the local .env file, then restart the backend."
            ),
            "invalid_api_key": (
                "Gemini rejected the API key. Check GOOGLE_API_KEY and restart the backend."
            ),
            "rate_limited": "Gemini rate limit or quota reached. Wait and try again.",
            "unsupported_model": (
                f"The configured model '{settings.gemini_model}' is unavailable for this key."
            ),
            "network_error": "Gemini could not be reached before the request timeout.",
            "failed": (
                "Gemini connection test failed. Check backend logs without exposing credentials."
            ),
        }
        result = ProviderStatus(
            status=category, message=messages[category], model=settings.gemini_model
        )
    else:
        result = ProviderStatus(
            status="connected",
            message="A real Gemini request completed successfully.",
            model=settings.gemini_model,
        )
    request.app.state.gemini_connection_status = result.model_dump()
    return result


@router.post("/adzuna/test", response_model=ProviderStatus)
def test_adzuna_connection(request: Request) -> ProviderStatus:
    """One small cacheable request; repeated clicks reuse the local cache."""

    settings = get_settings()
    client = AdzunaClient(settings)
    if not settings.adzuna_configured:
        return ProviderStatus(
            status="configuration_pending",
            message="Set ADZUNA_APP_ID and ADZUNA_APP_KEY in the local .env file.",
            api_calls=client.cache.usage()["api_calls"],
        )
    try:
        result = client.search(
            JobsSearchInput(
                query="python developer",
                location="Bengaluru",
                country="in",
                experience_keywords=["entry-level"],
                results_per_page=settings.max_results_per_page,
            )
        )
    except JobsApiError as exc:
        status_map = {
            "invalid_credentials": "invalid_api_key",
            "quota_exhausted": "rate_limited",
            "timeout": "network_error",
        }
        result_status = status_map.get(exc.category, "failed")
        messages = {
            "invalid_api_key": "Adzuna rejected the configured credentials.",
            "rate_limited": "Adzuna quota or rate limit was reached.",
            "network_error": "Adzuna could not be reached before the request timeout.",
            "failed": "Adzuna connection test failed.",
        }
        return ProviderStatus(
            status=result_status,
            message=messages[result_status],
            api_calls=client.cache.usage()["api_calls"],
        )
    cache_note = (
        "Cached result reused; no new API call was made."
        if result.cached
        else "One real API request completed."
    )
    request.app.state.adzuna_connection_status = "connected"
    return ProviderStatus(
        status="connected",
        message=f"{cache_note} Returned {len(result.postings)} job listing(s).",
        api_calls=client.cache.usage()["api_calls"],
    )
