"""Add development workspace accounts and isolate invoice records by workspace."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "workspaces",
        sa.Column(
            "id",
            sa.Uuid(),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("slug", sa.String(), nullable=False, unique=True),
        sa.Column("name", sa.String(), nullable=False),
    )
    op.create_table(
        "accounts",
        sa.Column(
            "id",
            sa.Uuid(),
            primary_key=True,
            server_default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "workspace_id", sa.Uuid(), sa.ForeignKey("workspaces.id"), nullable=False
        ),
        sa.Column("email", sa.String(), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(), nullable=False),
        sa.Column("role", sa.String(), nullable=False),
        sa.CheckConstraint(
            "role IN ('submitter', 'reviewer', 'records')", name="ck_accounts_role"
        ),
    )
    op.create_table(
        "login_sessions",
        sa.Column("token_hash", sa.String(), primary_key=True),
        sa.Column(
            "account_id",
            sa.Uuid(),
            sa.ForeignKey("accounts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_login_sessions_expires_at", "login_sessions", ["expires_at"])
    op.execute("INSERT INTO workspaces (slug, name) VALUES ('dev', 'Development')")

    for table in ("documents", "vendors"):
        op.add_column(table, sa.Column("workspace_id", sa.Uuid()))
        op.execute(
            f"UPDATE {table} SET workspace_id = (SELECT id FROM workspaces WHERE slug = 'dev')"
        )
        op.alter_column(table, "workspace_id", nullable=False)
        op.create_foreign_key(
            f"{table}_workspace_id_fkey", table, "workspaces", ["workspace_id"], ["id"]
        )

    op.create_index("ix_documents_workspace_id", "documents", ["workspace_id"])
    op.drop_constraint("vendors_name_key_key", "vendors", type_="unique")
    op.create_unique_constraint(
        "uq_vendors_workspace_name_key", "vendors", ["workspace_id", "name_key"]
    )

    for table, column in (
        ("submissions", "owner_account_id"),
        ("approvals", "reviewer_account_id"),
    ):
        op.add_column(table, sa.Column(column, sa.Uuid()))
        op.create_foreign_key(
            f"{table}_{column}_fkey",
            table,
            "accounts",
            [column],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    connection = op.get_bind()
    if connection.scalar(
        sa.text("""
        SELECT EXISTS (SELECT 1 FROM workspaces WHERE slug <> 'dev')
            OR EXISTS (SELECT 1 FROM accounts)
            OR EXISTS (SELECT 1 FROM documents WHERE storage_key LIKE 'workspaces/%')
    """)
    ):
        raise RuntimeError(
            "Restore a pre-upgrade backup to downgrade a provisioned workspace."
        )
    for table, column in (
        ("submissions", "owner_account_id"),
        ("approvals", "reviewer_account_id"),
    ):
        op.drop_column(table, column)

    op.drop_constraint("uq_vendors_workspace_name_key", "vendors", type_="unique")
    op.create_unique_constraint("vendors_name_key_key", "vendors", ["name_key"])
    op.drop_index("ix_documents_workspace_id", table_name="documents")
    op.drop_column("vendors", "workspace_id")
    op.drop_column("documents", "workspace_id")
    op.drop_table("login_sessions")
    op.drop_table("accounts")
    op.drop_table("workspaces")
