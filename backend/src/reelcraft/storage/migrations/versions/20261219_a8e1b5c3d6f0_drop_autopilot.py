"""drop autopilot: niches, the projects' autopilot marks and the autopilot settings

Revision ID: a8e1b5c3d6f0
Revises: f7d0a4b2c5e9
Create Date: 2026-12-19 18:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a8e1b5c3d6f0"
down_revision: str | None = "f7d0a4b2c5e9"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

AUTOPILOT_SETTINGS = ("autopilot", "autopilot_production", "autopilot_pool")


def upgrade() -> None:
    with op.batch_alter_table("projects") as batch:
        batch.drop_constraint("fk_projects_niche_id_niches", type_="foreignkey")
        batch.drop_index("ix_projects_niche_id")
        batch.drop_column("niche_id")
        batch.drop_column("autopilot")
    op.drop_table("niches")
    op.execute(
        sa.text("DELETE FROM settings WHERE key IN :keys").bindparams(
            sa.bindparam("keys", AUTOPILOT_SETTINGS, expanding=True)
        )
    )


def downgrade() -> None:
    op.create_table(
        "niches",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("theme", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    with op.batch_alter_table("projects") as batch:
        batch.add_column(
            sa.Column("autopilot", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch.add_column(sa.Column("niche_id", sa.String(32)))
        batch.create_index("ix_projects_niche_id", ["niche_id"])
        batch.create_foreign_key(
            "fk_projects_niche_id_niches", "niches", ["niche_id"], ["id"], ondelete="SET NULL"
        )
