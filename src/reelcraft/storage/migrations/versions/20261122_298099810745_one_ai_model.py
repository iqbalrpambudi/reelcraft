"""one ai model: text_model takes over vision_model and explainer_model

Revision ID: 298099810745
Revises: 8687730605bd
Create Date: 2026-11-22 16:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "298099810745"
down_revision: str | None = "8687730605bd"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # The saved text model becomes the one model; vision and storyboard models go (ADR 0012)
    op.execute(sa.text("UPDATE settings SET key = 'ai_model' WHERE key = 'text_model'"))
    op.execute(sa.text("DELETE FROM settings WHERE key IN ('vision_model', 'explainer_model')"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE settings SET key = 'text_model' WHERE key = 'ai_model'"))
    op.execute(
        sa.text(
            "INSERT INTO settings (key, value, updated_at) "
            "SELECT 'vision_model', value, updated_at FROM settings WHERE key = 'text_model'"
        )
    )
