"""Store original file hashes and reviewer duplicate decisions."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("documents", sa.Column("sha256", sa.String()))
    op.create_index("ix_documents_sha256", "documents", ["sha256"])
    op.add_column("submissions", sa.Column("duplicate_decision", JSONB()))
    op.create_index(
        "ix_approvals_vendor_invoice", "approvals", ["vendor_id", "invoice_number"]
    )


def downgrade() -> None:
    op.drop_index("ix_approvals_vendor_invoice", table_name="approvals")
    op.drop_column("submissions", "duplicate_decision")
    op.drop_index("ix_documents_sha256", table_name="documents")
    op.drop_column("documents", "sha256")
