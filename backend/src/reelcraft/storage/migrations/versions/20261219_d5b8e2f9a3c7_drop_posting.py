"""drop posting: the owner posts outside the app

Revision ID: d5b8e2f9a3c7
Revises: c4a7d1e8f2b6
Create Date: 2026-12-19 13:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d5b8e2f9a3c7"
down_revision: str | None = "c4a7d1e8f2b6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

POSTING_SETTINGS = (
    "youtube_client_id",
    "youtube_client_secret",
    "facebook_app_id",
    "facebook_app_secret",
    "autopilot_slots",
    "autopilot_platforms",
)


def upgrade() -> None:
    # accounts holds the OAuth tokens of the connected channel and page; they go with the table
    op.drop_table("posts")
    op.drop_table("accounts")
    op.execute(
        sa.text("DELETE FROM settings WHERE key IN :keys").bindparams(
            sa.bindparam("keys", POSTING_SETTINGS, expanding=True)
        )
    )


def downgrade() -> None:
    op.create_table(
        "accounts",
        sa.Column("platform", sa.String(20), primary_key=True),
        sa.Column("remote_id", sa.String(64), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("token", sa.Text(), nullable=False),
        sa.Column("connected_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "posts",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "project_id",
            sa.String(32),
            sa.ForeignKey("projects.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("platform", sa.String(20), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("privacy", sa.String(20), nullable=False),
        sa.Column("publish_at", sa.DateTime(timezone=True), index=True),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("progress", sa.Integer(), nullable=False),
        sa.Column("remote_id", sa.String(64)),
        sa.Column("url", sa.String(300)),
        sa.Column("error", sa.Text()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
