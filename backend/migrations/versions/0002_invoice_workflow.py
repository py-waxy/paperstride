"""Add submissions and approval audit records."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "submissions",
        sa.Column(
            "document_id", sa.Uuid(), sa.ForeignKey("documents.id"), primary_key=True
        ),
        sa.Column("owner", sa.String(), nullable=False),
        sa.Column("filename", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("suggestions", JSONB()),
        sa.Column("extractor_version", sa.String()),
        sa.Column("error", sa.String()),
        sa.Column("retryable", sa.Boolean(), nullable=False),
    )
    op.create_table(
        "approvals",
        sa.Column(
            "document_id",
            sa.Uuid(),
            sa.ForeignKey("submissions.document_id"),
            primary_key=True,
        ),
        sa.Column("vendor", sa.String(), nullable=False),
        sa.Column("invoice_number", sa.String(), nullable=False),
        sa.Column("invoice_date", sa.Date(), nullable=False),
        sa.Column("due_date", sa.Date()),
        sa.Column("currency", sa.String(), nullable=False),
        sa.Column("invoice_total", sa.String(), nullable=False),
        sa.Column("reviewer", sa.String(), nullable=False),
        sa.Column(
            "approved_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("extractor_version", sa.String(), nullable=False),
        sa.Column("corrections", JSONB(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("approvals")
    op.drop_table("submissions")
