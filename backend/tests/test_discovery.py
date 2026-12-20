from fastapi.testclient import TestClient
from typer.testing import CliRunner

from reelcraft.api.app import create_app
from reelcraft.cli import app
from reelcraft.media import discover
from reelcraft.services import projects
from reelcraft.services.projects import ProjectCreate
from reelcraft.storage.db import session_scope

YOUTUBE = [
    {
        "url": "https://www.youtube.com/watch?v=x",
        "title": "Pantai",
        "duration": 300,
        "channel": "C",
    },
    {"url": "https://www.youtube.com/shorts/y", "title": "Ombak", "duration": 30, "channel": "C"},
]


def _offline(monkeypatch) -> None:
    monkeypatch.setattr(discover, "_ytsearch", lambda q, n, cc=False: YOUTUBE)


def test_sources_normalise_to_importable_footage(monkeypatch):
    _offline(monkeypatch)
    yt, short = discover.search("youtube", "pantai", 5)
    assert not yt.free
    cc, _ = discover.search("youtube", "pantai", 5, free_only=True)  # YouTube's CC filter
    assert cc.free and cc.license == "Creative Commons BY (YouTube)"
    assert (yt.vertical, short.vertical) == (None, True)  # a flat YouTube search doesn't say


def test_search_filters_and_marks_imported(monkeypatch):
    _offline(monkeypatch)
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
    client = TestClient(create_app())
    base = f"/api/v1/projects/{pid}"
    assert (
        client.post(
            f"{base}/media/batch", json={"sources": ["https://www.youtube.com/watch?v=x"]}
        ).status_code
        == 201
    )

    out = client.get(f"{base}/discover", params={"q": "pantai"}).json()
    assert not out["errors"]
    assert {r["source"] for r in out["results"]} == {"youtube"}
    assert next(r for r in out["results"] if r["url"].endswith("watch?v=x"))["imported"]

    params = {"q": "pantai", "max_duration": 60, "free_only": True, "hide_imported": True}
    out = client.get(f"{base}/discover", params=params).json()
    # the imported video hidden, the short one kept, YouTube asked for CC only
    assert [r["url"] for r in out["results"]] == ["https://www.youtube.com/shorts/y"]
    assert client.get(f"{base}/discover", params={"q": " "}).status_code == 400

    # Vertical footage fills 9:16 without a crop: listed first, or only it on request
    out = client.get(f"{base}/discover", params={"q": "pantai"}).json()
    assert out["results"][0]["url"] == "https://www.youtube.com/shorts/y"
    out = client.get(f"{base}/discover", params={"q": "pantai", "vertical_only": True}).json()
    assert [r["url"] for r in out["results"]] == ["https://www.youtube.com/shorts/y"]


def test_cli_find_lists_and_imports(monkeypatch):
    _offline(monkeypatch)
    with session_scope() as s:
        pid = projects.create(s, ProjectCreate(name="p")).id
    cli = CliRunner().invoke
    listed = cli(app, ["media", "find", pid[:8], "pantai", "--source", "youtube"])
    assert listed.exit_code == 0 and "Pantai" in listed.output
    added = cli(app, ["media", "find", pid[:8], "pantai", "--source", "youtube", "--add", "1"])
    assert added.exit_code == 0 and "Ditambahkan" in added.output
    assert "youtube.com" in cli(app, ["media", "list", pid[:8]]).output
