"""Link approved invoices to their vendors."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE FUNCTION compact_vendor_name(text) RETURNS text
        LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
            SELECT btrim(regexp_replace($1, '[[:space:]]+', ' ', 'g'))
        $$
    """)
    op.create_table(
        "vendors",
        sa.Column(
            "id",
            sa.Uuid(),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("name_key", sa.String(), nullable=False, unique=True),
    )
    op.add_column("approvals", sa.Column("vendor_id", sa.Uuid()))
    op.execute("""
        INSERT INTO vendors (name, name_key)
        SELECT DISTINCT ON (lower(compact_vendor_name(vendor)))
            compact_vendor_name(vendor), lower(compact_vendor_name(vendor))
        FROM approvals
        ORDER BY lower(compact_vendor_name(vendor)), approved_at, document_id
    """)
    op.execute("""
        UPDATE approvals SET vendor_id = vendors.id
        FROM vendors WHERE vendors.name_key = lower(compact_vendor_name(approvals.vendor))
    """)
    op.create_foreign_key(
        "approvals_vendor_id_fkey", "approvals", "vendors", ["vendor_id"], ["id"]
    )
    op.alter_column("approvals", "vendor_id", nullable=False)
    op.create_index("ix_approvals_vendor_id", "approvals", ["vendor_id"])


def downgrade() -> None:
    op.drop_index("ix_approvals_vendor_id", table_name="approvals")
    op.drop_constraint("approvals_vendor_id_fkey", "approvals", type_="foreignkey")
    op.drop_column("approvals", "vendor_id")
    op.drop_table("vendors")
    op.execute("DROP FUNCTION compact_vendor_name(text)")
