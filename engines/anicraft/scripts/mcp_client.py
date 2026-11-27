"""Lightweight stdio JSON-RPC client for the Anicraft MCP server."""

from __future__ import annotations

import json
import os
import shlex
import shutil
import subprocess
from typing import Any


def resolve_command(command: list[str] | str | None = None) -> list[str]:
    """Resolve the command that launches the Anicraft MCP server on stdio."""
    if isinstance(command, list) and command:
        return command
    raw = command if isinstance(command, str) else os.environ.get("ANICRAFT_COMMAND", "")
    if raw.strip():
        return shlex.split(raw.strip())
    binary = shutil.which("anicraft")
    if binary:
        return [binary, "--mcp"]
    raise RuntimeError(
        "Perintah Anicraft MCP belum diatur. Isi 'Anicraft MCP command' di Settings "
        "(mis. 'anicraft --mcp') atau pasang `anicraft` di PATH."
    )


class AnicraftClient:
    """Synchronous JSON-RPC 2.0 client over stdio for `anicraft_run` / `anicraft_run_script`."""

    def __init__(self, command: list[str] | str | None = None) -> None:
        self._cmd = resolve_command(command)
        self._proc: subprocess.Popen[str] | None = None
        self._next_id = 1

    def __enter__(self) -> AnicraftClient:
        self._proc = subprocess.Popen(
            self._cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )
        self._request(
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "reelcraft-anicraft", "version": "1.0"},
            },
        )
        self._notify("notifications/initialized")
        return self

    def __exit__(self, *_: object) -> None:
        if not self._proc:
            return
        if self._proc.stdin and not self._proc.stdin.closed:
            self._proc.stdin.close()
        try:
            self._proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self._proc.terminate()
            self._proc.wait(timeout=5)
        self._proc = None

    def _send(self, payload: dict[str, Any]) -> None:
        assert self._proc is not None and self._proc.stdin is not None
        self._proc.stdin.write(json.dumps(payload) + "\n")
        self._proc.stdin.flush()

    def _notify(self, method: str, params: dict[str, Any] | None = None) -> None:
        msg: dict[str, Any] = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            msg["params"] = params
        self._send(msg)

    def _request(self, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        assert self._proc is not None and self._proc.stdout is not None
        req_id = self._next_id
        self._next_id += 1
        msg: dict[str, Any] = {"jsonrpc": "2.0", "id": req_id, "method": method}
        if params is not None:
            msg["params"] = params
        self._send(msg)
        while True:
            line = self._proc.stdout.readline()
            if not line:
                err = self._proc.stderr.read() if self._proc.stderr else ""
                raise RuntimeError(f"Anicraft MCP berhenti tiba-tiba: {err.strip()}")
            line = line.strip()
            if not line:
                continue
            resp = json.loads(line)
            if resp.get("id") != req_id:
                continue  # skip server notifications
            if "error" in resp:
                raise RuntimeError(f"Anicraft MCP error: {resp['error']}")
            return resp["result"]

    def call_tool(self, name: str, arguments: dict[str, Any] | None = None) -> Any:
        result = self._request("tools/call", {"name": name, "arguments": arguments or {}})
        texts = [
            part.get("text", "")
            for part in result.get("content", [])
            if isinstance(part, dict) and part.get("type") == "text"
        ]
        joined = "\n".join(texts).strip()
        if result.get("isError"):
            raise RuntimeError(f"Anicraft tool `{name}` gagal: {joined or result}")
        if not joined:
            return result
        try:
            return json.loads(joined)
        except ValueError:
            return joined

    def run(self, command: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        return self.call_tool("anicraft_run", {"command": command, "params": params or {}})

    def run_script(self, steps: list[dict[str, Any]]) -> dict[str, Any]:
        return self.call_tool("anicraft_run_script", {"steps": steps})

    def document(self) -> dict[str, Any]:
        return self.call_tool("anicraft_document", {})
