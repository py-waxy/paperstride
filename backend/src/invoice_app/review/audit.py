from uuid import UUID

from sqlalchemy.orm import Session

from invoice_app.database import WorkspaceEvent


def audit(
    session: Session, workspace_id: UUID, actor_id: UUID, action: str, target_id: UUID
) -> None:
    session.add(
        WorkspaceEvent(
            workspace_id=workspace_id,
            actor_id=actor_id,
            action=action,
            target_id=target_id,
        )
    )
