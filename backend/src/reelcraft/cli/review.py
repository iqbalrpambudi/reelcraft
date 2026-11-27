from typing import Annotated

import typer
from rich.console import Console

from reelcraft.cli.common import ProjectId, user_errors
from reelcraft.services import projects, review
from reelcraft.storage.db import session_scope

app = typer.Typer(help="Tinjau: yang menunggu keputusan Anda.")
console = Console()
REASON = {"stills": "stills menunggu approve", "post": "siap tayang", "failed": "gagal"}


@app.callback(invoke_without_command=True)
def list_(ctx: typer.Context) -> None:
    """Daftar stills yang perlu di-approve, video Autopilot siap tayang, dan run yang gagal."""
    if ctx.invoked_subcommand:
        return
    with session_scope() as s:
        items = review.pending(s)
    if not items:
        console.print("Tidak ada yang menunggu keputusan.")
    for i in items:
        line = f"{i.project_id[:8]}  {REASON[i.reason]:<23}  {i.name}"
        console.print(line + (f"\n          [red]{i.step}: {i.detail}[/red]" if i.detail else ""))
        for issue in i.issues:
            console.print(f"          [dim]{issue.severity}: {issue.message}[/dim]")


@app.command("approve")
def approve(project: ProjectId) -> None:
    """Setujui render untuk tayang; Autopilot memberinya slot kosong berikutnya."""
    with user_errors(), session_scope() as s:
        review.approve(s, projects.resolve_id(s, project))
    console.print("Disetujui.")


@app.command("reject")
def reject(
    project: ProjectId,
    note: Annotated[str, typer.Argument(help="Apa yang perlu diperbaiki.")],
) -> None:
    """Buat ulang video dengan catatan (storyboard explainer, atau naskah reel)."""
    with user_errors():
        with session_scope() as s:
            pid = projects.resolve_id(s, project)
        review.reject(pid, note)
    console.print("Dibuat ulang; server (`reelcraft serve`) yang menjalankannya.")
