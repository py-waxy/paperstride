# Backend package structure

Research note for the Python backend. Stages 1–4 of the staged migration are applied: the API, review, jobs, and extraction packages exist, and the API process does not import extraction. `database.py` stays at the package root until a schema change already touches the ORM. This note does not replace [the architecture contract](architecture.md).

Keep one installable package, `invoice_app`, on the src layout, and keep the API and the worker as two processes that import it. The change is the in-process layout. `worker.py` stays at the package root for `extract_submission`, `run_worker`, and queue recovery.

## Target tree

```
backend/
  alembic.ini
  migrations/                 # stay outside the import package
    env.py
    versions/
  tests/                      # stay outside the import package
  src/invoice_app/
    __init__.py
    __main__.py               # CLI: worker, queue admin, accounts
    worker.py                 # extract_submission, run_worker, queue recovery
    settings.py
    contracts.py              # shared Pydantic values, including Suggestion
    storage.py
    api/                      # package, not a sibling api.py — same name cannot be both
      __init__.py             # app factory, middleware, health; uvicorn invoice_app.api:app
      dependencies.py         # session, membership, role checks
      documents.py            # upload, status, review, search, source
      vendors.py              # vendor HTTP routes
      sessions.py
      workspaces.py
    review/
      approval.py             # approval and verification transactions
      duplicates.py
      vendors.py              # canonical vendor key, resolve_vendor
      document_types.py
      audit.py
    persistence/
      models.py               # ORM classes, DeclarativeBase
      engine.py               # database_engine
    jobs/
      queue.py                # Procrastinate App, enqueue, schema setup
      tasks.py                # the extract task; worker process only
    extraction/
      invoice.py              # pdfplumber and python-docx rules
      custom.py
      ocr.py
      rasterizer.py           # OCRmyPDF plugin module
```

Hatchling already builds `src/invoice_app` as one package ([`backend/pyproject.toml`](../backend/pyproject.toml)). Subpackages stay inside that package. They are not extra distributions.

## Import rule

Imports point toward shared types, persistence, and review rules. The API and the worker are the two edges that call those modules.

- `api` may import `review`, `persistence`, `jobs.queue`, `contracts`, `settings`, and `storage`.
- `jobs.tasks` and `__main__.py` (the `worker` command) may import `extraction`. The API process may not.
- `extraction` may import `contracts` and call `ocr`. It may not import FastAPI, `review`, or `jobs`.
- `review` may import `persistence` and `contracts`, and may call `jobs.queue` to enqueue a document id. It may not import `extraction` or route modules.
- `persistence` may import `contracts` for shared literals such as `Role`. It may not import FastAPI, `extraction`, or `jobs`.
- `jobs.queue` may import `settings` and Procrastinate. It may not import `extraction`.

The API process is `uvicorn invoice_app.api:app` ([`backend/Dockerfile`](../backend/Dockerfile)). The worker process is `python -m invoice_app worker` ([`compose.yaml`](../compose.yaml)). Those entrypoints stay. `app` lives in `api/__init__.py`. A module file and a package directory cannot share the name `api`. `enqueue_invoice` passes `queue=INVOICE_QUEUE` because `configure_task` on an app that has not registered the task uses the default queue otherwise. `jobs.queue` must not list `jobs.tasks` in Procrastinate `import_paths`: `App.configure_task()` calls `perform_import_paths()` before it defers, so an `import_paths` entry would load the parsers in the API process on enqueue ([`procrastinate/app.py`](https://github.com/procrastinate-org/procrastinate/blob/main/procrastinate/app.py)). The worker entry imports `jobs.tasks` itself, which is the side-effect import Procrastinate already allows ([Defining your app at the top level](https://procrastinate.readthedocs.io/en/stable/discussions.html)). Keep the stored task name `invoice_app.extract_invoice`. Procrastinate otherwise defaults the name to the function's dotted path ([task `name`](https://procrastinate.readthedocs.io/en/stable/reference.html)).

Python does not have Java's package-private modifier. Simon Brown's modular-monolith article uses that modifier so the compiler can stop a controller from reaching a repository ([package by component](https://simonbrown.je/modular-monolith/)). A subpackage here is a folder with an import rule, not a compiler firewall. That is the rule worth enforcing in review.

## What the flat package is doing now

Eighteen modules live side by side in [`backend/src/invoice_app/`](../backend/src/invoice_app/). Several boundaries are already real:

- [`contracts.py`](../backend/src/invoice_app/contracts.py) is Pydantic only. [`settings.py`](../backend/src/invoice_app/settings.py) reads the environment in one place. [`storage.py`](../backend/src/invoice_app/storage.py) only needs `DocumentFormat`.
- [`database.py`](../backend/src/invoice_app/database.py) owns the ORM and `database_engine`. Its only inward import is `Role` from `contracts`.
- [`document_types.py`](../backend/src/invoice_app/document_types.py) is used by both the review routes and the worker, and it does not import FastAPI.
- [`ocr.py`](../backend/src/invoice_app/ocr.py) shells out to OCRmyPDF. [`ocr_rasterizer.py`](../backend/src/invoice_app/ocr_rasterizer.py) is loaded only as the plugin path `invoice_app.ocr_rasterizer`. That split matches the recorded failure mode: importing OCRmyPDF in-process changes pdfminer ([lessons](lessons.md)).
- Routers are already `APIRouter`s included from [`api.py`](../backend/src/invoice_app/api.py). FastAPI's own larger-app guide is this shape: one package, path operations on `APIRouter`, then `include_router` ([Bigger Applications](https://fastapi.tiangolo.com/tutorial/bigger-applications/)). The same router is included twice, with and without a workspace prefix. The guide allows including one router more than once ([include the same router with different prefixes](https://fastapi.tiangolo.com/tutorial/bigger-applications/)).

The coupling that will hurt is the API import chain:

1. [`api.py`](../backend/src/invoice_app/api.py) imports `MAX_UPLOAD_BODY_BYTES` from [`extraction.py`](../backend/src/invoice_app/extraction.py).
2. [`workflow.py`](../backend/src/invoice_app/workflow.py) (719 lines) imports those same constants and imports `create_queue` and `enqueue_invoice` from [`worker.py`](../backend/src/invoice_app/worker.py).
3. `worker.py` imports `extract_invoice`, `extract_custom`, and `RejectedDocument`.
4. `extraction.py` imports `pdfplumber`, `pypdfium2`, and `python-docx` at module level. [`custom_extraction.py`](../backend/src/invoice_app/custom_extraction.py) imports `read_pdf` and `read_word` from it.

Starting the API therefore loads the parser stack. [Architecture](architecture.md) gives parsing, OCR, and field extraction to the worker, with time and resource limits. The flat imports do not keep that ownership.

Three HTTP modules also export functions that other callers already use:

- [`auth.py`](../backend/src/invoice_app/auth.py) defines `session_routes` and `create_account`. The CLI in [`__main__.py`](../backend/src/invoice_app/__main__.py) calls `create_account`.
- [`vendors.py`](../backend/src/invoice_app/vendors.py) defines `vendor_routes`, `resolve_vendor`, and `canonical_vendor_key`. Review and [`duplicates.py`](../backend/src/invoice_app/duplicates.py) call the functions, so importing duplicate logic also imports `APIRouter`.
- [`workspaces.py`](../backend/src/invoice_app/workspaces.py) defines the router and `audit`, which `workflow.py` calls.

There is no import cycle. The direction is the problem: the request process imports the worker, and a domain module imports a router module.

## Why this shape

**One package, routers at the edge.** FastAPI's guide says the routers are "still part of the same FastAPI application/web API (it's part of the same Python Package)." Shared auth and database dependencies are ordinary functions passed to `Depends`, and "you don't have to create a special class and pass it somewhere to FastAPI to register it" ([Dependencies](https://fastapi.tiangolo.com/tutorial/dependencies/)). `require_role` and `require_membership` are already those functions. They belong in `api/dependencies.py` once the route modules split. They are not a reason to add a dependency-injection framework.

**The framework author's template is a different application.** [fastapi/full-stack-fastapi-template](https://github.com/fastapi/full-stack-fastapi-template) (also published as [tiangolo/full-stack-fastapi-template](https://github.com/tiangolo/full-stack-fastapi-template)) lays the backend out as `backend/app/main.py`, `backend/app/api/routes/` (`login`, `users`, `items`, `utils`, `private`), `backend/app/models.py`, `backend/app/crud.py`, `backend/app/core/` (`config.py`, `db.py`, `security.py`), `backend/app/alembic/versions/`, and `backend/tests/`. The README tells you to put SQLModel models in `models.py`, endpoints in `api/`, and CRUD helpers in `crud.py`. `main.py` also sets up Sentry, CORS, and a frontend directory served by FastAPI.

Use the idea of an app module that includes routers, with config and the database kept out of the route functions. Leave the rest. This repo already has a Next.js frontend, SQLAlchemy, Alembic, its own session cookie, and no mail or error-reporting service. `models.py` in the template mixes table models and API schemas; this repo already separates [`contracts.py`](../backend/src/invoice_app/contracts.py) from [`database.py`](../backend/src/invoice_app/database.py), and that split should stay. A generic `crud.py` would be a new layer with one implementation.

**Sessions stay SQLAlchemy sessions.** The 2.0 session docs say a `Session` "may be constructed on its own or by using the `sessionmaker` class," and that `sessionmaker` is a factory at the same scope as the `Engine` ([Session Basics](https://docs.sqlalchemy.org/en/20/orm/session_basics.html)). They also say "the application should manage the lifecycle of the session externally to functions that deal with specific data," and that a web request should open a session at the start and close it at the end. `create_account`, `resolve_vendor`, and `duplicate_candidates` already take a `Session`. The API opens one per request operation; the worker opens one per attempt and disposes the engine in `finally`. That matches "Session per thread" for concurrent work. The docs do not ask for a repository layer. Add a `sessionmaker` beside `database_engine` only when session configuration is repeated. Do not add one as a structural requirement.

**Migrations stay where Alembic already expects them.** The migration environment "is created just once, and is then maintained along with the application's source code." The directory "can be named anything" ([Alembic tutorial](https://alembic.sqlalchemy.org/en/latest/tutorial.html)). [`backend/alembic.ini`](../backend/alembic.ini) sets `script_location = %(here)s/migrations`, and [`migrations/env.py`](../backend/migrations/env.py) imports `Base`. Keep that directory outside `invoice_app` so revision scripts are not part of the installed package.

**The queue gets its own module.** Procrastinate says to put the `App` in "a dedicated module (`your_app.procrastinate` for example)," or in the one module that defines every task, and warns that putting everything in one module "doesn't scale well" ([Find a correct place for your app](https://procrastinate.readthedocs.io/en/stable/howto/basics/app.html), [Discussions](https://procrastinate.readthedocs.io/en/stable/discussions.html)). Today `create_queue` builds the `App` and nests the task inside [`worker.py`](../backend/src/invoice_app/worker.py), which is why the API imports the parsers. One task does not need a [Blueprint](https://procrastinate.readthedocs.io/en/stable/howto/advanced/blueprints.html). `add_tasks_from` prefixes task names with the namespace, which would rename the job already stored as `invoice_app.extract_invoice`.

**Settings stay a small typed object.** FastAPI's settings guide uses `pydantic_settings.BaseSettings` so environment values are validated and tests can construct a settings object ([Settings and Environment Variables](https://fastapi.tiangolo.com/advanced/settings/)). Pydantic Settings is a separate install whose job is "a clearly-defined, type-hinted application configuration class" that can be overridden in the initializer ([Settings Management](https://docs.pydantic.dev/latest/concepts/pydantic_settings/)). [`Settings.from_env`](../backend/src/invoice_app/settings.py) and `create_app(settings=...)` already do that. `pydantic-settings` is not in the project dependencies. Leave `settings.py` at the package root.

**Keep the src layout.** The packaging guide's src layout keeps the import package off the repository root so tools import the installed copy, and so an editable install does not put packaging files on the import path ([src layout vs flat layout](https://packaging.python.org/en/latest/discussions/src-layout-vs-flat-layout/)). pytest says the same layout is "strongly suggested," and that tests outside the application can run against an installed or editable package ([Good Integration Practices](https://docs.pytest.org/en/stable/explanation/goodpractices.html)).

**Package by feature and ports-and-adapters are named patterns with narrower claims than blog posts give them.** Simon Brown describes four organizations and does not crown one ([Modular monolith](https://simonbrown.je/modular-monolith/)):

- Package by layer groups web, business logic, and persistence. He cites Martin Fowler that a layered architecture is a good way to start, then says three large buckets stop being enough as the system grows, and that a "relaxed" layer lets a controller skip the business logic and call a repository.
- Package by feature puts a feature's types in one package. He says teams often swing from horizontal layers to vertical slices, and that "both, in my opinion, are suboptimal."
- Ports and adapters put an inside (domain) and an outside (UI, database, integrations), with "the outside depends on the inside."
- Package by component is his proposal: one coarse-grained component hides its persistence behind a small interface. He also writes that such components "can be a stepping stone to a microservices architecture." This note does not take that step.

Alistair Cockburn's original paper says to "allow an application to equally be driven by users, programs, automated test or batch scripts, and to be developed and tested in isolation from its eventual run-time devices and databases," and that "code pertaining to the inside part should not leak into the outside part" ([Hexagonal architecture](https://alistair.cockburn.us/hexagonal-architecture/)). The two drivers here are the FastAPI process and the worker process. The devices the architecture already says can be replaced are the parsers, OCR, and template matching ([Architecture](architecture.md)). PostgreSQL through SQLAlchemy is the chosen persistence library, not a port waiting for a second implementation.

The target tree follows the owners already named in the architecture: HTTP, review rules, rows, the queue, and extraction. It is not a controller/service/repository stack, and it is not a package per invoice field.

## Leave these flat until a second caller exists

- `settings.py`, `contracts.py`, and `storage.py`. They are already shared and small.
- `database.py` as one ORM module (258 lines) until a schema change makes one file hard to work in. Moving it to `persistence/` can happen in the same change as that edit, because `migrations/env.py` imports `Base`.
- `Session(engine)` at the request and at the extraction attempt. No repository class, no `scoped_session`, no unit-of-work wrapper.
- FastAPI `Depends` for request-scoped auth. No extra injection container.
- No domain-event bus. Approval already writes the record, the audit event, and the vendor link in one transaction ([Architecture](architecture.md)).
- No `Protocol` in front of `extract_invoice` until a second extractor is actually called. The architecture already says to keep one extraction interface if `invoice2data` is adopted. The function is that interface today.
- No Procrastinate Blueprint until there is a second task collection.

`create_account`, `resolve_vendor`, `canonical_vendor_key`, and `audit` already have a second caller. Splitting those functions out of their router modules is a file split, not a new abstraction. Do it in the third stage below, not as a service layer.

## Tests

Keep [`backend/tests/`](../backend/tests/). pytest treats "tests outside application code" as the layout that can run against the installed package, and treats tests inside the package as the layout for shipping tests with a library ([Good Integration Practices](https://docs.pytest.org/en/stable/explanation/goodpractices.html)). This is an application. Hatchling packages only `src/invoice_app`, so `tests/` is not installed.

`testpaths = ["tests"]` stays. The current files can stay flat while the suite is four modules:

- `test_foundation.py` imports `create_app` and storage.
- `test_extraction_formats.py` imports `extract_invoice` and `RejectedDocument`.
- `test_custom_extraction.py` imports `custom_extraction` and `document_types`.
- `test_postgres.py` imports the app, auth, the worker task, and the CLI.

When a stage moves a function, update that stage's tests in the same change. Add a `tests/` subdirectory only when one of those files splits for the same reason as the package. Do not move tests under `src/invoice_app/`.

## Staged migration

Each stage is an import-path change. Behavior, the task name, the OCR plugin path, and the Alembic directory stay put.

1. **Cut the API off the parsers.** This is the first slice. Move `create_queue`, `enqueue_invoice`, and the queue constants out of `worker.py` into `jobs/queue.py` (or a single `jobs.py` until `tasks.py` exists). Keep `extract_submission`, `finish_extraction`, `run_worker`, and `recover_stalled_jobs` in the worker module, and import that module only from `__main__.py` and the tests that run a job. Point `workflow.py` at `jobs.queue`. Move `MAX_UPLOAD_BYTES` and `MAX_UPLOAD_BODY_BYTES` out of `extraction.py` onto the upload route (the top of `workflow.py` is enough for this slice, since `api.py` already imports that module). Leave `MAX_PAGES`, `MAX_DOCX_BYTES`, and `EXTRACTOR_VERSION` in `extraction.py`. After this slice, `invoice_app.api` no longer imports `pdfplumber`, `python-docx`, or the OCR helper.

2. **Split `workflow.py`.** Leave the `APIRouter` in what becomes `api/documents.py`. Move the approval, verification, and duplicate transaction helpers into `review/`, taking a `Session` the route already opened. Search queries can move with the route until a second caller needs them.

3. **Separate routes from the functions that already have another caller.** Move `session_routes`, `vendor_routes`, and `workspaces_router` under `api/`. Leave `create_account` and `set_workspace_administrator` importable by `__main__.py` without `APIRouter`. Leave `resolve_vendor` and `canonical_vendor_key` importable by review code without `APIRouter`. Leave `audit` in `review/`. Move `require_role` and `require_membership` to `api/dependencies.py`.

4. **Group the extractor.** Move `extraction.py`, `custom_extraction.py`, `ocr.py`, and `ocr_rasterizer.py` under `extraction/`. Update the `--plugin` string in the same change. The subprocess is what loads the rasterizer; the API still does not import that package.

5. **Move the ORM when a schema change is already touching it.** `persistence/models.py` and `persistence/engine.py` replace `database.py`, and `migrations/env.py` imports `Base` from the new module. Do not do this as a standalone rename.

## Non-goals

- Microservices, a second deployable for extraction, or splitting the worker into its own package or repository. Simon Brown's "stepping stone to microservices" is his observation, not a step for this codebase.
- Replacing FastAPI, SQLAlchemy, Alembic, or Procrastinate.
- A repository layer, a unit-of-work framework, a domain-event bus, or `pydantic-settings`.
- Adopting the full-stack template's frontend, SQLModel models, JWT, email, Sentry, CORS, or `crud.py`.
- Moving `backend/migrations/` into `invoice_app`.
- Reopening the UI choice in [ADR 0001](adr/0001-shadcn-ui.md).

## Relationship to the architecture doc

Keep the process boundary. The API owns request validation, authorization, invoice rules, the review workflow, and access to records and originals. The worker owns parsing, OCR, and field extraction. Invoice data and Procrastinate state stay in separate PostgreSQL schemas. Parsing, OCR, and template matching stay behind a boundary so the libraries can be replaced ([Architecture](architecture.md)).

There is no conflict with that contract. The flat package does not yet make the extraction boundary an import boundary. This note only refines the in-process layout. The FastAPI background-task link in the architecture doc is the reason work is not done inside the request; Procrastinate remains the queue named in the library table.

Upload size checks belong to the API's validation, which is why the first slice takes `MAX_UPLOAD_BYTES` out of `extraction.py`. Page and DOCX expansion limits stay with the worker.

## Sources

Opened and used:

- [FastAPI: Bigger Applications](https://fastapi.tiangolo.com/tutorial/bigger-applications/) — one package, `APIRouter`, `include_router`, shared `dependencies.py`.
- [FastAPI: Dependencies](https://fastapi.tiangolo.com/tutorial/dependencies/) — `Depends` functions, no registry class.
- [FastAPI: Settings and Environment Variables](https://fastapi.tiangolo.com/advanced/settings/) — typed settings overridable in tests.
- [fastapi/full-stack-fastapi-template](https://github.com/fastapi/full-stack-fastapi-template) and [tiangolo/full-stack-fastapi-template](https://github.com/tiangolo/full-stack-fastapi-template) — `backend/app` layout, `crud.py`, SQLModel, and the frontend and deployment pieces this app does not use. File bodies read: `backend/README.md`, `backend/app/main.py`, `backend/app/api/main.py`, `backend/app/models.py`, and the `backend/app/core/` listing.
- [SQLAlchemy 2.0: Session Basics](https://docs.sqlalchemy.org/en/20/orm/session_basics.html) — `Session` or `sessionmaker`, session lifecycle outside data functions, no repository requirement.
- [Alembic tutorial](https://alembic.sqlalchemy.org/en/latest/tutorial.html) — migration environment lives in the source tree and the directory name is free.
- [Procrastinate: Find a correct place for your app](https://procrastinate.readthedocs.io/en/stable/howto/basics/app.html), [Discussions](https://procrastinate.readthedocs.io/en/stable/discussions.html), [Blueprints](https://procrastinate.readthedocs.io/en/stable/howto/advanced/blueprints.html), [API reference](https://procrastinate.readthedocs.io/en/stable/reference.html), and [`App.configure_task` / `perform_import_paths`](https://github.com/procrastinate-org/procrastinate/blob/main/procrastinate/app.py).
- [Pydantic Settings](https://docs.pydantic.dev/latest/concepts/pydantic_settings/) — optional package; not required for where this app's settings live.
- [Python Packaging User Guide: src layout vs flat layout](https://packaging.python.org/en/latest/discussions/src-layout-vs-flat-layout/).
- [pytest: Good Integration Practices](https://docs.pytest.org/en/stable/explanation/goodpractices.html).
- [Alistair Cockburn, Hexagonal architecture (2005)](https://alistair.cockburn.us/hexagonal-architecture/).
- [Simon Brown, Modular monolith and package by component](https://simonbrown.je/modular-monolith/).

Every source above was reached. The GitHub HTML directory listing for `backend/app` did not render file names; the template layout in this note comes from the README and the files named above.
