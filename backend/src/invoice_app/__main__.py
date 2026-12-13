import argparse
import asyncio
import sys
from getpass import getpass
from typing import get_args

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from invoice_app.auth import create_account, set_workspace_administrator
from invoice_app.contracts import Role
from invoice_app.database import Account, OrganizationOwner, Workspace, database_engine
from invoice_app.review.duplicates import backfill_file_hashes
from invoice_app.settings import Settings
from invoice_app.worker import initialize_queue, recover_stalled_jobs, run_worker


def main() -> None:
    parser = argparse.ArgumentParser(description="Manage the local invoice workspace.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser(
        "init-queue", help="Initialize the durable queue in the local database."
    )
    commands.add_parser("worker", help="Run the local invoice worker.")
    commands.add_parser(
        "backfill-hashes", help="Hash original files from earlier versions."
    )
    commands.add_parser(
        "recover-stalled", help="Requeue jobs whose worker has stopped."
    )
    account = commands.add_parser(
        "create-account", help="Provision a workspace account."
    )
    account.add_argument("--email", required=True)
    account.add_argument("--role", required=True, choices=get_args(Role))
    account.add_argument("--workspace", default="dev")
    account.add_argument(
        "--no-membership",
        action="store_true",
        help="Create a login for workspace invitations only.",
    )
    account.add_argument(
        "--password-stdin", action="store_true", help="Read the password from a pipe."
    )
    administrator = commands.add_parser(
        "set-administrator", help="Grant or revoke workspace administrator access."
    )
    administrator.add_argument("--email", required=True)
    administrator.add_argument("--workspace", default="dev")
    action = administrator.add_mutually_exclusive_group(required=True)
    action.add_argument("--grant", dest="enabled", action="store_true")
    action.add_argument("--revoke", dest="enabled", action="store_false")
    owner = commands.add_parser(
        "grant-organization-owner", help="Bootstrap a local organization owner."
    )
    owner.add_argument("--email", required=True)
    owner.add_argument("--workspace", default="dev")

    args = parser.parse_args()
    settings = Settings.from_env()
    match args.command:
        case "init-queue":
            asyncio.run(initialize_queue(settings))
        case "backfill-hashes":
            updated, missing = backfill_file_hashes(settings)
            print(
                f"Hashed {updated} stored originals. {missing} originals were unavailable."
            )
        case "worker":
            asyncio.run(run_worker(settings))
        case "recover-stalled":
            print(asyncio.run(recover_stalled_jobs(settings)))
        case "create-account":
            if args.password_stdin:
                password = sys.stdin.readline(130).removesuffix("\n")
            else:
                if not sys.stdin.isatty():
                    parser.error(
                        "Use an interactive terminal or pass --password-stdin."
                    )
                password = getpass("Password: ")
                if password != getpass("Confirm password: "):
                    parser.error("The passwords did not match.")
            engine = database_engine(settings.database_url)
            try:
                with Session(engine) as session, session.begin():
                    create_account(
                        session,
                        args.email,
                        password,
                        args.role,
                        args.workspace,
                        provision_membership=not args.no_membership,
                    )
            except ValueError as exc:
                parser.error(str(exc))
            finally:
                engine.dispose()
            print("Workspace account created.")
        case "set-administrator":
            engine = database_engine(settings.database_url)
            try:
                with Session(engine) as session, session.begin():
                    set_workspace_administrator(
                        session, args.email, args.workspace, enabled=args.enabled
                    )
            except ValueError as exc:
                parser.error(str(exc))
            finally:
                engine.dispose()
            print("Workspace administrator updated.")
        case "grant-organization-owner":
            engine = database_engine(settings.database_url)
            try:
                with Session(engine) as session, session.begin():
                    row = session.execute(
                        select(Account.id, Workspace.organization_id)
                        .join(Workspace)
                        .where(
                            Account.email == args.email.strip().lower(),
                            Workspace.slug == args.workspace,
                        )
                    ).one_or_none()
                    if row is None or row.organization_id is None:
                        parser.error("Provision an account in that organization first.")
                    session.execute(
                        insert(OrganizationOwner)
                        .values(
                            organization_id=row.organization_id,
                            account_id=row.id,
                        )
                        .on_conflict_do_nothing()
                    )
            finally:
                engine.dispose()
            print("Local organization owner granted.")


if __name__ == "__main__":
    main()
