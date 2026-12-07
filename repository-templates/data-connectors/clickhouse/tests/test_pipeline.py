"""The pipeline a workspace of this template loads: rendered with one sync, as Data Connection renders it, it finds
that sync's transform. The template on its own holds placeholders, not a sync."""

import json
import sys
from pathlib import Path

import pytest

from quarry.transforms import Pipeline

TEMPLATE = Path(__file__).parent.parent

SYNC_RID = "ri.data-connection.main.sync.00000000-0000-4000-8000-000000000002"

# Sync.getSafeRid: the RID with "." and "-" as "_", a module name.
SAFE_RID = SYNC_RID.replace(".", "_").replace("-", "_")

PARAMS = {
    "SOURCE_RID":    "ri.data-connection.main.source.00000000-0000-4000-8000-000000000001",
    "SYNC_SAFE_RID": SAFE_RID,
    "SYNC_RID":      SYNC_RID,
    "OUTPUT_RID":    "ri.catalog.main.dataset.00000000-0000-4000-8000-000000000003",
    "SYNC_CONFIG":   json.dumps({"kind": "table", "schema": "demo_shop", "table": "orders"}),
}


def render(text: str) -> str:
    for name, value in PARAMS.items():
        text = text.replace(f"$${name}$$", value)

    return text


def forget_connector() -> None:
    for name in [name for name in sys.modules if name == "connector" or name.startswith("connector.")]:
        del sys.modules[name]


@pytest.fixture
def workspace(tmp_path, monkeypatch):
    """The template's code with the sync rendered in, imported as `connector` in place of the template's own."""
    for path in (TEMPLATE / "src").rglob("*.py"):
        target = tmp_path / render(str(path.relative_to(TEMPLATE)))

        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(render(path.read_text()))

    monkeypatch.syspath_prepend(str(tmp_path / "src"))
    forget_connector()

    yield

    # Later tests import the template's own `connector` again.
    forget_connector()


def test_a_rendered_workspace_finds_its_sync(workspace):
    from connector.pipeline import pipeline

    assert isinstance(pipeline, Pipeline)
    assert list(pipeline.transforms) == [f"connector.syncs.{SAFE_RID}.sync"]
