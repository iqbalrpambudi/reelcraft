"""drop explainer: projects and niches are all reels

Revision ID: c4a7d1e8f2b6
Revises: b7c1e9a4d2f3
Create Date: 2026-12-19 12:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c4a7d1e8f2b6"
down_revision: str | None = "b7c1e9a4d2f3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

EXPLAINER_SETTINGS = ("remotion_home", "anicraft_home", "anicraft_command")


def upgrade() -> None:
    # Their engines are gone, so an explainer project could only show up as a broken reel;
    # children are deleted by hand because SQLite only cascades with foreign keys switched on
    gone = "SELECT id FROM projects WHERE kind != 'reel'"
    op.execute(
        f"DELETE FROM scenes WHERE media_id IN (SELECT id FROM media WHERE project_id IN ({gone}))"
    )
    for table in ("media", "step_runs", "jobs", "posts"):
        op.execute(f"DELETE FROM {table} WHERE project_id IN ({gone})")
    op.execute("DELETE FROM projects WHERE kind != 'reel'")
    op.execute("DELETE FROM niches WHERE kind != 'reel'")
    op.execute(
        sa.text("DELETE FROM settings WHERE key IN :keys").bindparams(
            sa.bindparam("keys", EXPLAINER_SETTINGS, expanding=True)
        )
    )
    with op.batch_alter_table("projects") as batch:
        batch.drop_column("kind")
    with op.batch_alter_table("niches") as batch:
        batch.drop_column("kind")
        batch.drop_column("style")


def downgrade() -> None:
    with op.batch_alter_table("niches") as batch:
        batch.add_column(sa.Column("kind", sa.String(20), nullable=False, server_default="reel"))
        batch.add_column(sa.Column("style", sa.String(40), nullable=False, server_default="auto"))
    with op.batch_alter_table("projects") as batch:
        batch.add_column(sa.Column("kind", sa.String(20), nullable=False, server_default="reel"))
