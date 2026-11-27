"""Claude Code or Antigravity as a coding agent in a folder of files, for work a single answer
can't do (an explainer storyboard: research, write, run the engine's checks).

It may read, search the web, write only inside one folder and run only the listed commands.
Print mode cannot ask the user, so anything else is refused. The caller runs `command()` and
feeds every output line to a `Follow`, which reports progress and ends with the summary."""

import json
import shutil
from dataclasses import dataclass, field
from pathlib import Path

from reelcraft.ai.cli import LABELS, PROVIDERS
from reelcraft.core.errors import ReelcraftError


def command(spec: str, prompt: str, root: Path, folder: Path, commands: list[str]) -> list[str]:
    """The agent's command line, run with `root` as cwd; `folder` lies inside `root`."""
    provider, _, name = spec.partition(":")
    if provider not in PROVIDERS or not name:
        raise ReelcraftError(
            f"Model '{spec}' tidak bisa menulis storyboard: pilih model claude-code:* atau "
            "antigravity:* sebagai AI model di Settings."
        )
    binary = shutil.which(PROVIDERS[provider])
    if not binary:
        raise ReelcraftError(f"{LABELS[provider]} tidak terpasang ({PROVIDERS[provider]}).")
    if provider == "claude-code":
        scope = f"/{folder}/**"  # a leading // makes the rule an absolute path
        tools = ["Read", "Glob", "Grep", "WebSearch", "WebFetch", f"Edit({scope})"]
        tools += [f"Write({scope})", *(f"Bash({c}:*)" for c in commands)]
        # No subagents: each one re-reads the workflow and cost 40-90 s of a storyboard run
        command = [binary, "-p", prompt, "--model", name, "--disallowedTools", "Agent"]
        # Default permission mode: in print mode anything not allowed is refused, not asked
        return [*command, "--output-format", "stream-json", "--verbose", "--allowedTools", *tools]
    # Antigravity writes anywhere in its workspace (cwd) and has no allow-list for paths, so
    # everything beside the folder is denied; command rules match by prefix
    permissions = {
        "allow": [f"command({c})" for c in commands],
        "deny": [f"write_file({p}{'/' if p.is_dir() else ''})" for p in _beside(root, folder)],
    }
    options = {"allowNonWorkspaceAccess": False, "permissions": permissions}
    return [
        binary, f"-p={prompt}", f"--model={name}", "--output-format=stream-json", "--sandbox",
        "--disable-slash-commands", f"--settings={json.dumps(options)}",
    ]  # fmt: skip


def _beside(root: Path, folder: Path) -> list[Path]:
    """What exists in `root` off the path down to `folder`."""
    out, here = [], root
    for part in folder.relative_to(root).parts:
        if here.is_dir():
            out += [p for p in here.iterdir() if p.name != part]
        here = here / part
    return sorted(out)


@dataclass
class Follow:
    """Reads the agent's stream-json lines: progress per tool call, then its summary."""

    spec: str
    tools: int = 0
    summary: str | None = None
    error: str | None = None
    _label: str = field(init=False)

    def __post_init__(self) -> None:
        self._label = LABELS.get(self.spec.partition(":")[0], "Agent")

    def __call__(self, line: str) -> tuple[int, str] | None:
        try:
            event = json.loads(line)
        except ValueError:
            event = None
        tool = self._read(event) if isinstance(event, dict) else None
        if tool:
            self.tools += 1
            return min(5 + self.tools * 2, 95), f"{self._label}: {tool}"[:200]
        return None if self.tools else (1, f"{self._label} sedang membaca workflow…")

    def _read(self, event: dict) -> str | None:
        """The tool call an event starts, as 'name detail'; records the final result."""
        if event.get("type") == "result":  # Claude Code
            text = str(event.get("result") or "")
            self.summary, self.error = (None, text) if event.get("is_error") else (text, None)
        elif event.get("event") == "result":  # Antigravity
            result = event.get("result") or {}
            denied = [d.get("action") for d in result.get("denied_actions") or []]
            if result.get("status") != "SUCCESS" or denied:
                self.error = f"ditolak: {', '.join(map(str, denied))}" if denied else str(result)
            else:
                self.summary = str(result.get("response") or "")
        elif event.get("type") == "assistant":
            for part in (event.get("message") or {}).get("content", []):
                if part.get("type") == "tool_use":
                    args = part.get("input") or {}
                    detail = args.get("command") or args.get("file_path") or args.get("query")
                    return f"{part['name']} {detail or ''}"
        elif event.get("event") == "step_update":
            step = event.get("step_update") or {}
            if step.get("step_type") == "tool" and step.get("state") == "ACTIVE":
                args = (step.get("tool_info") or {}).get("parameters") or {}
                detail = next((v for v in args.values() if isinstance(v, str)), "")
                return f"{step.get('tool_name')} {detail}"
        return None

    def result(self) -> str:
        """The agent's summary for the user; raises if it failed or never finished."""
        if self.summary is None:
            raise ReelcraftError(f"{self._label} gagal: {self.error or 'tanpa hasil'}")
        return self.summary
