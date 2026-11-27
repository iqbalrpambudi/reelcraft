"""anicraft is an explainer theme

Revision ID: b7c1e9a4d2f3
Revises: 0e45df02be61
Create Date: 2026-11-27 12:00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "b7c1e9a4d2f3"
down_revision: str | None = "0e45df02be61"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Data only (ADR 0019): the theme (template / style) now picks the engine
    op.execute("UPDATE projects SET kind = 'explainer' WHERE kind = 'anicraft'")
    op.execute("UPDATE niches SET kind = 'explainer' WHERE kind = 'anicraft'")


def downgrade() -> None:
    op.execute(
        "UPDATE projects SET kind = 'anicraft' WHERE kind = 'explainer' AND template = '2d-flat'"
    )
    op.execute("UPDATE niches SET kind = 'anicraft' WHERE kind = 'explainer' AND style = '2d-flat'")
