import asyncio
import json
import os
import sys
from pathlib import Path

import pytest
from pydantic import BaseModel
from pydantic_ai import Agent

from reelcraft.ai import cli, tagging
from reelcraft.ai.models import ProviderUnavailable, QuotaExceeded, ai_errors, build
from reelcraft.storage.db import session_scope

# Stand-ins for `claude` and `agy` print mode: they log how they were called and answer in each
# CLI's JSON shape; FAKE_MODE makes them fail like a spent quota or a crash
FAKE = """
import json, os, pathlib, sys
args = sys.argv[1:]
if args == ["models"]:
    print("gemini-3.8-flash-low\\tGemini 3.8 Flash (Low)\\nclaude-sonnet-5-5-high\\tSonnet")
    sys.exit()
def value(flag):
    for i, a in enumerate(args):
        if a == flag:
            return args[i + 1]
        if a.startswith(flag + "="):
            return a.split("=", 1)[1]
prompt = value("-p")
images = [l for l in prompt.splitlines() if l.endswith(".jpeg")]
seen = [pathlib.Path(p).read_bytes().decode() for p in images]
log = {"args": args, "cwd": os.getcwd(), "images": seen}
pathlib.Path(os.environ["FAKE_LOG"]).write_text(json.dumps(log))
mode = os.environ.get("FAKE_MODE", "ok")
claude = "claude" in sys.argv[0]
if mode == "quota":
    print(json.dumps({"is_error": True, "api_error_status": 429, "result": "usage limit reached"}
                     if claude else {"status": "ERROR", "error": "RESOURCE_EXHAUSTED quota"}))
    sys.exit(1)
if mode == "crash":
    print("boom")
    sys.exit(3)
schema = json.loads(value("--json-schema") or "null")
if schema and "scenes" in schema["properties"]:
    data = {"scenes": [{"image": 1, "description": "Kucing", "tags": ["kucing"]}]}
elif schema:
    data = {"title": "Judul", "topic": "Topik", "query": "cat"}
else:
    data = None
if claude:
    print(json.dumps({"is_error": False, "result": "OK", "structured_output": data}))
else:
    print("notice line")
    print(json.dumps({"status": "SUCCESS", "response": "OK", "structured_output": data}))
"""


@pytest.fixture
def fake_clis(tmp_path, monkeypatch) -> Path:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name in ("claude", "agy"):
        tool = bin_dir / name
        tool.write_text(f"#!{sys.executable}\n{FAKE}")
        tool.chmod(0o755)
    monkeypatch.setenv("PATH", f"{bin_dir}{os.pathsep}{os.environ['PATH']}")
    log = tmp_path / "call.json"
    monkeypatch.setenv("FAKE_LOG", str(log))
    cli._antigravity_models.cache_clear()
    return log


class Idea(BaseModel):
    title: str
    topic: str
    query: str


def _suggest(model) -> Idea:
    """A structured answer through the same error mapping the app's agents use."""
    with ai_errors():
        return Agent(model, output_type=Idea, retries=2).run_sync("Ide video").output


def _call(log: Path) -> dict:
    return json.loads(log.read_text())


@pytest.mark.parametrize("provider", ["claude-code", "antigravity"])
def test_structured_output_without_tools_outside_the_repo(fake_clis, provider):
    idea = _suggest(cli.model(provider, "m"))
    assert (idea.title, idea.query) == ("Judul", "cat")
    call = _call(fake_clis)
    assert not Path(call["cwd"]).is_relative_to(Path.cwd())  # a temp dir, gone afterwards
    assert not Path(call["cwd"]).exists()
    args = call["args"]
    if provider == "claude-code":
        assert args[args.index("--tools") + 1] == ""  # text: no tools at all
        assert args[args.index("--setting-sources") + 1] == ""  # no user hooks or plugins
        assert "--system-prompt" in args and "--model" in args
    else:
        assert {"--mode=plan", "--sandbox", "--model=m"} <= set(args)
    assert "title" in next(a for a in args if "properties" in a)  # the schema went along


@pytest.mark.parametrize("provider", ["claude-code", "antigravity"])
def test_images_go_as_files_the_cli_may_only_view(fake_clis, provider):
    [tag] = asyncio.run(tagging.describe(cli.model(provider, "m"), [b"img-1"]))
    assert tag and tag.description == "Kucing"
    call = _call(fake_clis)
    assert call["images"] == ["img-1"]
    if provider == "claude-code":
        assert call["args"][call["args"].index("--tools") + 1] == "Read"


@pytest.mark.parametrize("provider", ["claude-code", "antigravity"])
def test_failures_map_to_retryable_or_quota_errors(fake_clis, provider, monkeypatch):
    monkeypatch.setenv("FAKE_MODE", "quota")
    with pytest.raises(QuotaExceeded):
        _suggest(cli.model(provider, "m"))
    monkeypatch.setenv("FAKE_MODE", "crash")
    with pytest.raises(Exception, match="boom") as e:
        _suggest(cli.model(provider, "m"))
    assert not isinstance(e.value, ProviderUnavailable | QuotaExceeded)


def test_plain_text_answer_and_build_routes_cli_specs(fake_clis):
    with session_scope() as s:
        model = build(s, "claude-code:sonnet")
    assert Agent(model).run_sync("Balas OK").output == "OK"
    assert "--json-schema" not in _call(fake_clis)["args"]


def test_detect_lists_installed_clis_and_their_models(fake_clis, monkeypatch):
    found = {p.provider: p for p in cli.detect()}
    assert found["claude-code"].available and "opus" in found["claude-code"].models
    assert found["antigravity"].models == ["gemini-3.8-flash-low", "claude-sonnet-5-5-high"]
    monkeypatch.setenv("PATH", "/nonexistent")
    missing = {p.provider: p for p in cli.detect()}
    assert not missing["claude-code"].available and "not found" in missing["claude-code"].message
