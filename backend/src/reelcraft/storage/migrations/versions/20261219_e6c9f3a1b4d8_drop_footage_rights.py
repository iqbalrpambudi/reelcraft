"""drop footage rights: licences are the owner's business now

Revision ID: e6c9f3a1b4d8
Revises: d5b8e2f9a3c7
Create Date: 2026-12-19 14:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e6c9f3a1b4d8"
down_revision: str | None = "d5b8e2f9a3c7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("media") as batch:
        batch.drop_column("rights")
        batch.drop_column("license")
    op.execute(
        sa.text("DELETE FROM settings WHERE key IN :keys").bindparams(
            sa.bindparam("keys", ("pexels_api_key", "pixabay_api_key"), expanding=True)
        )
    )


def downgrade() -> None:
    with op.batch_alter_table("media") as batch:
        batch.add_column(
            sa.Column("rights", sa.String(20), nullable=False, server_default="unknown")
        )
        batch.add_column(sa.Column("license", sa.Text()))
