"""Small SQLite index for listing research threads without changing graph state."""

import sqlite3
from pathlib import Path
from threading import Lock
from typing import Any


class SessionRegistry:
    """Stores non-sensitive session metadata alongside LangGraph checkpoints."""

    def __init__(self, database_path: Path) -> None:
        database_path.parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(database_path, check_same_thread=False)
        self._lock = Lock()
        self.connection.execute(
            """
            CREATE TABLE IF NOT EXISTS research_sessions (
                thread_id TEXT PRIMARY KEY,
                original_request TEXT NOT NULL,
                status TEXT NOT NULL,
                job_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        # Existing local databases predate these convenience fields.  Metadata is
        # still re-derived from the LangGraph checkpoint by the API, so migrations
        # cannot make an old or mocked session look like a validated report.
        for column, declaration in (
            ("retrieved_count", "INTEGER NOT NULL DEFAULT 0"),
            ("report_available", "INTEGER NOT NULL DEFAULT 0"),
            ("real_data", "INTEGER NOT NULL DEFAULT 0"),
            ("display_name", "TEXT"),
            ("bookmarked", "INTEGER NOT NULL DEFAULT 0"),
            ("archived", "INTEGER NOT NULL DEFAULT 0"),
            ("archived_at", "TEXT"),
        ):
            try:
                self.connection.execute(
                    f"ALTER TABLE research_sessions ADD COLUMN {column} {declaration}"
                )
            except sqlite3.OperationalError:
                pass
        self.connection.commit()

    def upsert(self, thread_id: str, values: dict[str, Any]) -> None:
        # FastAPI executes synchronous endpoints on worker threads.  sqlite's
        # connection object is not safe for overlapping transactions even with
        # ``check_same_thread=False``.
        with self._lock:
            self.connection.execute(
                """
                INSERT INTO research_sessions (
                    thread_id, original_request, status, job_count, retrieved_count,
                    report_available, real_data
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(thread_id) DO UPDATE SET
                    original_request = excluded.original_request,
                    status = excluded.status,
                    job_count = excluded.job_count,
                    retrieved_count = excluded.retrieved_count,
                    report_available = excluded.report_available,
                    real_data = excluded.real_data,
                    updated_at = CURRENT_TIMESTAMP
                """,
                (
                    thread_id,
                    str(values.get("original_request", "")),
                    str(values.get("execution_status", "created")),
                    len(values.get("unique_job_postings", [])),
                    len(values.get("retrieved_job_postings", [])),
                    int(
                        bool(
                            values.get("structured_market_brief")
                            and values.get("markdown_report")
                        )
                    ),
                    int(
                        bool(values.get("structured_market_brief"))
                        and bool(values.get("unique_job_postings"))
                        and all(
                            posting.get("source_url")
                            for posting in values.get("unique_job_postings", [])
                            if isinstance(posting, dict)
                        )
                    ),
                ),
            )
            self.connection.commit()

    def list_recent(
        self, limit: int = 50, *, include_archived: bool = False
    ) -> list[dict[str, Any]]:
        with self._lock:
            rows = self.connection.execute(
                """
                SELECT thread_id, original_request, status, job_count, retrieved_count,
                       report_available, real_data, display_name, bookmarked, archived,
                       archived_at, created_at, updated_at
                FROM research_sessions
                WHERE archived = 0 OR ? = 1
                ORDER BY updated_at DESC, created_at DESC
                LIMIT ?
                """,
                (int(include_archived), limit),
            ).fetchall()
        columns = (
            "thread_id",
            "original_request",
            "status",
            "job_count",
            "retrieved_count",
            "report_available",
            "real_data",
            "display_name",
            "bookmarked",
            "archived",
            "archived_at",
            "created_at",
            "updated_at",
        )
        return [dict(zip(columns, row, strict=True)) for row in rows]

    def update_metadata(
        self,
        thread_id: str,
        *,
        display_name: str | None = None,
        bookmarked: bool | None = None,
        archived: bool | None = None,
    ) -> None:
        """Update presentation metadata only; never edit LangGraph checkpoints."""
        updates: list[str] = []
        values: list[Any] = []
        if display_name is not None:
            updates.append("display_name = ?")
            values.append(display_name.strip() or None)
        if bookmarked is not None:
            updates.append("bookmarked = ?")
            values.append(int(bookmarked))
        if archived is not None:
            updates.append("archived = ?")
            values.append(int(archived))
            updates.append("archived_at = CASE WHEN ? = 1 THEN CURRENT_TIMESTAMP ELSE NULL END")
            values.append(int(archived))
        if not updates:
            return
        with self._lock:
            result = self.connection.execute(
                f"UPDATE research_sessions SET {', '.join(updates)}, "
                "updated_at = CURRENT_TIMESTAMP "
                "WHERE thread_id = ?",
                (*values, thread_id),
            )
            if result.rowcount == 0:
                raise KeyError(thread_id)
            self.connection.commit()
