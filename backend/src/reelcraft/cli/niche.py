from typing import Annotated

import typer
from rich.console import Console
from rich.table import Table

from reelcraft.cli.common import user_errors
from reelcraft.core.errors import ReelcraftError
from reelcraft.pipeline.themes import DEFAULT_THEME, THEMES
from reelcraft.services import niches
from reelcraft.services.niches import NicheIn
from reelcraft.services.projects import Kind
from reelcraft.storage.db import session_scope

app = typer.Typer(help="Niche channel: tema yang digilir Autopilot.", no_args_is_help=True)
console = Console()


@app.command("list")
def list_() -> None:
    """Daftar niche, urutan giliran."""
    with session_scope() as s:
        rows = niches.list_all(s)
    table = Table("id", "format", "gaya", "tema")
    for n in rows:
        style = n.style if n.kind == "explainer" else "-"
        table.add_row(n.id[:8], n.kind, style, n.theme)
    console.print(table)


@app.command("add")
def add(
    theme: Annotated[str, typer.Argument(help="Tema; AI memilih ide di dalamnya.")],
    kind: Annotated[Kind, typer.Option(help="reel atau explainer.")] = "reel",
    style: Annotated[
        str, typer.Option(help="Tema explainer: " + ", ".join(THEMES) + ".")
    ] = DEFAULT_THEME,
) -> None:
    """Tambah niche di akhir giliran."""
    with user_errors(), session_scope() as s:
        n = niches.create(s, NicheIn(theme=theme, kind=kind, style=style))
    console.print(f"Niche [dim]{n.id[:8]}[/dim] ditambahkan.")


@app.command("rm")
def rm(niche_id: Annotated[str, typer.Argument(help="Id (awalan cukup).")]) -> None:
    """Hapus niche; project-nya tetap ada."""
    with user_errors(), session_scope() as s:
        match = [n.id for n in niches.list_all(s) if n.id.startswith(niche_id)]
        if len(match) != 1:
            raise ReelcraftError("Id tidak ditemukan atau cocok dengan lebih dari satu niche")
        niches.delete(s, match[0])
    console.print("Niche dihapus.")
