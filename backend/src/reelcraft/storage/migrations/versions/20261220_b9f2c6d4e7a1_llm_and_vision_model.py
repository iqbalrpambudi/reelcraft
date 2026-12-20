"""ai_model splits into llm_model and vision_model

Revision ID: b9f2c6d4e7a1
Revises: a8e1b5c3d6f0
Create Date: 2026-12-20 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b9f2c6d4e7a1"
down_revision: str | None = "a8e1b5c3d6f0"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # The saved model keeps serving both roles until the user picks apart (ADR 0023)
    for key in ("llm_model", "vision_model"):
        op.execute(
            sa.text(
                "INSERT INTO settings (key, value, updated_at) "
                f"SELECT '{key}', value, updated_at FROM settings WHERE key = 'ai_model'"
            )
        )
    op.execute(sa.text("DELETE FROM settings WHERE key = 'ai_model'"))
    # The OpenAI-compatible provider is gone (ADR 0023)
    op.execute(sa.text("DELETE FROM settings WHERE key IN ('openai_api_key', 'openai_base_url')"))


def downgrade() -> None:
    op.execute(sa.text("UPDATE settings SET key = 'ai_model' WHERE key = 'llm_model'"))
    op.execute(sa.text("DELETE FROM settings WHERE key = 'vision_model'"))
