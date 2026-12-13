from pathlib import Path

from app.storage.sessions import SessionRegistry


def _state(request: str = "Research Python jobs") -> dict:
    return {
        "original_request": request,
        "execution_status": "completed",
        "retrieved_job_postings": [{"job_id": "one"}],
        "unique_job_postings": [{"job_id": "one", "source_url": "https://example.test/job"}],
        "structured_market_brief": {"research_request": request},
        "markdown_report": "# Validated report\n",
    }


def test_presentation_metadata_is_reversible_and_does_not_replace_checkpoint_fields(
    tmp_path: Path,
) -> None:
    registry = SessionRegistry(tmp_path / "checkpoints.sqlite")
    registry.upsert("thread-1", _state())

    registry.update_metadata("thread-1", display_name="Python baseline", bookmarked=True)
    visible = registry.list_recent()
    assert visible[0]["display_name"] == "Python baseline"
    assert visible[0]["bookmarked"] == 1
    assert visible[0]["original_request"] == "Research Python jobs"
    assert visible[0]["job_count"] == 1

    registry.update_metadata("thread-1", archived=True)
    assert registry.list_recent() == []
    archived = registry.list_recent(include_archived=True)
    assert archived[0]["archived"] == 1
    assert archived[0]["archived_at"] is not None

    registry.update_metadata("thread-1", archived=False)
    restored = registry.list_recent()
    assert restored[0]["archived"] == 0
    assert restored[0]["archived_at"] is None
