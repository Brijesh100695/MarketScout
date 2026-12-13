"""FastAPI entry point."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agent.graph import build_research_graph
from app.api.integrations import router as integrations_router
from app.api.research import router as research_router
from app.config import get_settings
from app.storage.checkpoints import create_sqlite_checkpointer
from app.storage.sessions import SessionRegistry


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="MarketScout API", version="0.2.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH"],
        allow_headers=["Content-Type"],
    )
    app.state.checkpointer = create_sqlite_checkpointer(settings.checkpoint_db_path)
    app.state.session_registry = SessionRegistry(settings.checkpoint_db_path)
    app.state.research_graph = build_research_graph(app.state.checkpointer)
    app.state.gemini_connection_status = None
    app.state.adzuna_connection_status = None
    app.include_router(research_router)
    app.include_router(integrations_router)

    @app.get("/health", tags=["health"])
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "marketscout"}

    return app


app = create_app()
