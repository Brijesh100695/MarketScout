"""Gemini helpers kept separate from graph state and HTTP endpoints.

The API key is read only from backend configuration.  These helpers return
Pydantic objects and never log prompts, model responses, or secret values.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import TypeVar

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from pydantic import BaseModel

from app.config import Settings, get_settings

SchemaT = TypeVar("SchemaT", bound=BaseModel)


class GeminiConfigurationError(RuntimeError):
    """Raised before a model request when the backend has no API key."""


class GeminiStructuredOutputError(RuntimeError):
    """Raised after bounded malformed-output/network retries fail."""


def create_gemini_model(settings: Settings | None = None) -> ChatGoogleGenerativeAI:
    """Create a short-lived, deterministic Gemini chat model.

    Construction is deliberately lazy: test suites and no-key development can
    still exercise the durable LangGraph HITL path without making a network
    request.  `retries=2` bounds client-level transient request retries.
    """

    settings = settings or get_settings()
    if not settings.gemini_configured:
        raise GeminiConfigurationError("Google Gemini API key is not configured.")
    return ChatGoogleGenerativeAI(
        model=settings.gemini_model,
        api_key=settings.google_api_key,
        temperature=0,
        request_timeout=settings.request_timeout_seconds,
        retries=2,
    )


def invoke_structured(
    schema: type[SchemaT],
    *,
    system_prompt: str,
    user_prompt: str,
    settings: Settings | None = None,
) -> SchemaT:
    """Invoke Gemini with native JSON Schema output and one parse retry."""

    model = create_gemini_model(settings)
    runnable = model.with_structured_output(schema, method="json_schema")
    messages: Sequence[SystemMessage | HumanMessage] = (
        SystemMessage(content=system_prompt),
        HumanMessage(content=user_prompt),
    )
    last_error: Exception | None = None
    for _ in range(2):
        try:
            result = runnable.invoke(messages)
            if isinstance(result, schema):
                return result
            return schema.model_validate(result)
        except Exception as exc:  # Provider exceptions vary by package version.
            last_error = exc
    raise GeminiStructuredOutputError(
        "Gemini did not return valid structured output."
    ) from last_error


def classify_gemini_error(error: Exception) -> str:
    """Expose an actionable, non-sensitive error category to the UI."""

    message = str(error).lower()
    if isinstance(error, GeminiConfigurationError):
        return "not_configured"
    if any(
        token in message
        for token in ("api key", "api_key", "unauthenticated", "permission_denied", "401", "403")
    ):
        return "invalid_api_key"
    if any(token in message for token in ("resource_exhausted", "rate limit", "429", "quota")):
        return "rate_limited"
    if any(token in message for token in ("timeout", "timed out", "connect")):
        return "network_error"
    if "model" in message and any(
        token in message for token in ("not found", "unsupported", "404")
    ):
        return "unsupported_model"
    return "failed"
