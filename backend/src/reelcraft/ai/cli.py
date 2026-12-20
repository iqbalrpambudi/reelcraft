"""Claude Code and Antigravity CLI as AI providers: the user's subscriptions instead of API keys.

Each request runs the CLI once in print mode as a plain generator, not a coding agent: its own
system prompt, a fresh temp dir as cwd (no repo CLAUDE.md, skills or settings), no tools for
text, and only file viewing for images in that dir. The answer must match the JSON schema of the
caller's output type; pydantic-ai validates it again and retries with the error on a mismatch."""

import asyncio
import json
import re
import shutil
import subprocess
import tempfile
from functools import cache
from pathlib import Path

from pydantic import BaseModel
from pydantic_ai import BinaryContent
from pydantic_ai.messages import (
    ModelMessage,
    ModelRequest,
    ModelResponse,
    RetryPromptPart,
    TextPart,
    ToolCallPart,
    UserPromptPart,
)
from pydantic_ai.models.function import AgentInfo, FunctionModel

from reelcraft.core.errors import ReelcraftError

PROVIDERS = {"claude-code": "claude", "antigravity": "agy"}  # provider → binary
LABELS = {"claude-code": "Claude Code", "antigravity": "Antigravity CLI"}
CLAUDE_MODELS = ["opus", "sonnet", "haiku"]  # aliases follow the latest release
TIMEOUT = 300  # seconds per request; a CLI turn is slower than an API call
SYSTEM = (
    "You are a data generator for reelcraft, a video tool. Answer only with data that matches "
    "the requested schema, in the language the task asks for. Never edit, create or delete "
    "files, never run commands; the only allowed tool is viewing the listed image files."
)
_QUOTA = re.compile(r"usage limit|rate limit|quota|exhaust|429|too many requests", re.I)
_BUSY = re.compile(r"overload|unavailable|timeout|timed out|5\d\d|internal", re.I)


class ProviderInfo(BaseModel):
    provider: str
    label: str
    available: bool
    models: list[str]
    vision_models: list[str] = []  # the ones that can look at images
    message: str = ""  # why it is unavailable


def model(provider: str, name: str) -> FunctionModel:
    async def request(messages: list[ModelMessage], info: AgentInfo) -> ModelResponse:
        return await _request(provider, name, messages, info)

    return FunctionModel(request, model_name=f"{provider}:{name}")


async def _request(
    provider: str, name: str, messages: list[ModelMessage], info: AgentInfo
) -> ModelResponse:
    binary = shutil.which(PROVIDERS[provider])
    if not binary:
        raise ReelcraftError(f"{LABELS[provider]} tidak terpasang ({PROVIDERS[provider]}).")
    tool = info.output_tools[0] if info.output_tools else None
    schema = json.dumps(tool.parameters_json_schema) if tool else None
    with tempfile.TemporaryDirectory(prefix="reelcraft-ai-") as tmp:
        prompt, images = _prompt(messages, info.instructions, Path(tmp))
        if provider == "claude-code":
            command = [binary, "-p", prompt, "--model", name, "--output-format", "json"]
            command += ["--system-prompt", SYSTEM, "--no-session-persistence"]
            command += ["--setting-sources", ""]  # no user hooks, plugins or memory
            command += ["--tools", "Read", "--add-dir", tmp] if images else ["--tools", ""]
            command += ["--json-schema", schema] if schema else []
        else:
            if images:
                prompt += "\n\nOpen each listed image with the view_file tool before answering."
            command = [binary, f"-p={SYSTEM}\n\n{prompt}", f"--model={name}"]
            command += ["--output-format=json", "--mode=plan", "--sandbox"]
            command += ["--disable-slash-commands", f"--print-timeout={TIMEOUT}s"]
            command += [f"--json-schema={schema}"] if schema else []
        out = await _run(command, tmp, provider)
    data, text = _answer(provider, out)
    if tool:
        if not isinstance(data, dict):
            raise ReelcraftError(f"Jawaban {LABELS[provider]} tidak sesuai format: {text[:300]}")
        return ModelResponse(parts=[ToolCallPart(tool.name, data)], model_name=name)
    return ModelResponse(parts=[TextPart(text)], model_name=name)


def _prompt(
    messages: list[ModelMessage], instructions: str | None, tmp: Path
) -> tuple[str, list[Path]]:
    """The conversation as one prompt; images saved in tmp and named by path, in place."""
    lines, images = [instructions or ""], []
    for message in messages:
        for part in message.parts:
            if isinstance(message, ModelRequest) and isinstance(part, UserPromptPart):
                items = [part.content] if isinstance(part.content, str) else part.content
                for item in items:
                    if isinstance(item, BinaryContent) and item.is_image:
                        path = tmp / f"{len(images) + 1}.{item.format}"
                        path.write_bytes(item.data)
                        images.append(path)
                        lines.append(str(path))
                    elif isinstance(item, str):
                        lines.append(item)
            elif isinstance(part, RetryPromptPart):
                lines.append(f"Jawaban sebelumnya ditolak, perbaiki:\n{part.model_response()}")
            elif isinstance(part, ToolCallPart):
                lines.append(f"Jawaban sebelumnya:\n{part.args_as_json_str()}")
    return "\n".join(line for line in lines if line), images


async def _run(command: list[str], cwd: str, provider: str) -> str:
    proc = await asyncio.create_subprocess_exec(
        *command,
        cwd=cwd,
        stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), TIMEOUT + 30)
    except TimeoutError:
        proc.kill()
        await proc.wait()
        raise _error(provider, "timeout") from None
    text = out.decode(errors="replace").strip()
    if proc.returncode != 0 and not text.endswith("}"):
        raise _error(provider, text[-500:] or f"exit {proc.returncode}")
    return text


def _answer(provider: str, out: str) -> tuple[object, str]:
    """(structured output, plain text) from the CLI's JSON result."""
    try:
        result = json.loads(out.splitlines()[-1])  # agy may print a notice line first
    except (ValueError, IndexError):
        raise _error(provider, out[-500:]) from None
    if provider == "claude-code":
        if result.get("is_error"):
            status = result.get("api_error_status")
            raise _error(provider, f"{status or ''} {result.get('result') or ''}".strip())
        return result.get("structured_output"), str(result.get("result") or "")
    if result.get("status") != "SUCCESS":
        raise _error(provider, str(result.get("error") or result.get("status")))
    return result.get("structured_output"), str(result.get("response") or "")


def _error(provider: str, detail: str) -> ReelcraftError:
    from reelcraft.ai.models import ProviderUnavailable, QuotaExceeded  # models imports us

    message = f"{LABELS[provider]}: {detail}"
    if _QUOTA.search(detail):
        return QuotaExceeded(message)
    return ProviderUnavailable(message) if _BUSY.search(detail) else ReelcraftError(message)


def detect() -> list[ProviderInfo]:
    """Installed CLIs and their models; nothing is changed."""
    found = []
    for provider, binary in PROVIDERS.items():
        path = shutil.which(binary)
        if not path:
            models, message = [], f"`{binary}` not found in PATH"
        elif provider == "claude-code":
            models, message = CLAUDE_MODELS, ""
        else:
            models, message = _antigravity_models(path)
        found.append(
            ProviderInfo(
                provider=provider,
                label=LABELS[provider],
                available=bool(models),
                models=models,
                vision_models=models,  # both CLIs open image files
                message=message,
            )
        )
    return found


@cache
def _antigravity_models(binary: str) -> tuple[list[str], str]:
    # shortcut: cached per server process, so a login after start needs a restart to show up
    try:
        out = subprocess.run(
            [binary, "models"], capture_output=True, text=True, timeout=60, check=False
        )
    except subprocess.TimeoutExpired:
        return [], "`agy models` timed out"
    models = [line.split("\t")[0] for line in out.stdout.splitlines() if "\t" in line]
    return models, "" if models else (out.stderr or out.stdout).strip()[:200] or "no models"
