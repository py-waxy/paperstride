"""Add organizations, memberships, and versioned document types."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def identifier():
    return sa.Column(
        "id", sa.Uuid(), primary_key=True, server_default=sa.text("gen_random_uuid()")
    )


def reference(name, table, **kwargs):
    return sa.Column(
        name, sa.Uuid(), sa.ForeignKey(f"{table}.id"), nullable=False, **kwargs
    )


def upgrade():
    op.create_table(
        "organizations", identifier(), sa.Column("name", sa.String(), nullable=False)
    )
    op.add_column("workspaces", sa.Column("organization_id", sa.Uuid()))
    op.create_foreign_key(
        "workspaces_organization_id_fkey",
        "workspaces",
        "organizations",
        ["organization_id"],
        ["id"],
    )
    op.create_index("ix_workspaces_organization_id", "workspaces", ["organization_id"])
    op.create_table(
        "organization_owners",
        reference("organization_id", "organizations", primary_key=True),
        sa.Column(
            "account_id",
            sa.Uuid(),
            sa.ForeignKey("accounts.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    op.create_table(
        "workspace_memberships",
        sa.Column(
            "account_id",
            sa.Uuid(),
            sa.ForeignKey("accounts.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        reference("workspace_id", "workspaces", primary_key=True),
        *(
            sa.Column(name, sa.Boolean(), nullable=False)
            for name in ("can_submit", "can_review", "can_read_records", "can_manage")
        ),
    )
    op.create_table(
        "workspace_events",
        identifier(),
        reference("workspace_id", "workspaces"),
        reference("actor_id", "accounts"),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("target_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_workspace_events_workspace_id", "workspace_events", ["workspace_id"]
    )
    op.create_table(
        "workspace_invitations",
        sa.Column("token_hash", sa.String(), primary_key=True),
        reference("workspace_id", "workspaces"),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("permissions", JSONB(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True)),
    )
    op.create_index(
        "ix_workspace_invitations_workspace_id",
        "workspace_invitations",
        ["workspace_id"],
    )
    op.create_table(
        "document_types",
        identifier(),
        reference("workspace_id", "workspaces"),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("archived", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.create_index(
        "ix_document_types_workspace_id", "document_types", ["workspace_id"]
    )
    op.create_table(
        "document_type_versions",
        identifier(),
        reference("type_id", "document_types"),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("fields", JSONB(), nullable=False),
        sa.UniqueConstraint("type_id", "version"),
    )
    op.add_column("submissions", sa.Column("type_version_id", sa.Uuid()))
    op.create_foreign_key(
        "submissions_type_version_id_fkey",
        "submissions",
        "document_type_versions",
        ["type_version_id"],
        ["id"],
    )
    op.add_column("submissions", sa.Column("extraction_notice", sa.String()))
    op.create_table(
        "verified_documents",
        sa.Column(
            "document_id",
            sa.Uuid(),
            sa.ForeignKey("submissions.document_id"),
            primary_key=True,
        ),
        reference("type_version_id", "document_type_versions"),
        reference("reviewer_account_id", "accounts"),
        sa.Column(
            "verified_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("extractor_version", sa.String(), nullable=False),
        *(
            sa.Column(name, JSONB(), nullable=False)
            for name in ("values", "suggestions", "corrections")
        ),
    )
    # Preserve tenant IDs and all paths used by existing originals and worker jobs.
    op.execute("INSERT INTO organizations (id, name) SELECT id, name FROM workspaces")
    op.execute("UPDATE workspaces SET organization_id = id")
    op.execute("UPDATE workspaces SET name = 'Accounting' WHERE slug = 'dev'")
    op.execute("""
        INSERT INTO workspace_memberships
            (account_id, workspace_id, can_submit, can_review, can_read_records, can_manage)
        SELECT id, workspace_id, role <> 'records', role = 'reviewer',
               role <> 'submitter', is_administrator
        FROM accounts
    """)
    op.execute("""
        INSERT INTO organization_owners (organization_id, account_id)
        SELECT workspace_id, id FROM accounts WHERE is_administrator
    """)
    op.execute(
        "INSERT INTO document_types (id, workspace_id, kind) SELECT id, id, 'invoice' FROM workspaces"
    )
    op.execute("""
        INSERT INTO document_type_versions (id, type_id, version, name, fields)
        SELECT id, id, 1, 'Invoice', '[]'::jsonb FROM document_types
    """)
    op.execute("""
        UPDATE submissions SET type_version_id = documents.workspace_id
        FROM documents WHERE documents.id = submissions.document_id
    """)


def downgrade():
    if op.get_bind().scalar(
        sa.text("""
        SELECT EXISTS (SELECT 1 FROM accounts)
            OR EXISTS (SELECT 1 FROM workspaces WHERE organization_id <> id)
            OR EXISTS (SELECT 1 FROM document_types WHERE kind <> 'invoice')
            OR EXISTS (SELECT 1 FROM workspace_events)
            OR EXISTS (SELECT 1 FROM workspace_invitations)
    """)
    ):
        raise RuntimeError(
            "Restore a pre-upgrade backup to downgrade provisioned document workspaces."
        )
    op.drop_table("verified_documents")
    op.drop_column("submissions", "extraction_notice")
    op.drop_column("submissions", "type_version_id")
    op.drop_table("document_type_versions")
    op.drop_table("document_types")
    op.drop_table("workspace_invitations")
    op.drop_table("workspace_events")
    op.drop_table("workspace_memberships")
    op.drop_table("organization_owners")
    op.execute("UPDATE workspaces SET name = 'Development' WHERE slug = 'dev'")
    op.drop_column("workspaces", "organization_id")
    op.drop_table("organizations")
