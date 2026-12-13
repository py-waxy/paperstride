# Paperstride

Paperstride turns PDFs and Word documents into verified records. An organization can create private workspaces for Accounting, General Guidelines, Brand Documents, or other teams. Workspace managers define the fields to extract, and reviewers check suggested values against the original before publishing a searchable record.

The Accounting workspace keeps invoice-specific rules, duplicate review, and the approved invoice and vendor directory. Other workspaces use their own versioned document types.

![Paperstride sign-in. The preview uses an invoice as one example of extracted fields beside the original document.](docs/sign-in.png)

The development stack is a lightweight Next.js frontend, a FastAPI backend, PostgreSQL, and a durable Python worker. Start Docker Desktop, open this folder in VS Code, and run **Docker: Start Dev** from **Tasks: Run Task**. From a terminal, run the same command from this directory.

```sh
docker compose -f compose.yaml -f compose.dev.yaml up --build --watch
```

Open [the local app](http://127.0.0.1:3000). Saving app source reloads the affected services. The [contributor guide](CONTRIBUTING.md) covers verification, port overrides, and shutdown.

## Foundation docs

| Document | What it covers |
| --- | --- |
| [Roadmap](docs/roadmap.md) | Current milestone, launch decisions, and later extraction improvements |
| [Product](docs/product.md) | Users, private workspaces, supported files, review and search, Accounting invoice fields, and first-release acceptance scenarios |
| [Architecture](docs/architecture.md) | Frontend, API, and worker boundaries, processing stages, and library choices |
| [Data governance](docs/data-governance.md) | Access, audit history, retention, and decisions required before real invoices enter the system |
| [Learning and evaluation](docs/learning-and-evaluation.md) | How corrections become examples, how candidates are evaluated, and how approved changes are released and rolled back |
| [Changelog](CHANGELOG.md) | Notable changes and release history |
| [Development lessons](docs/lessons.md) | Verified lessons and the safeguards they led to |

## Project status

The local stack creates a **Development** organization and seeds one workspace named **Accounting**, using the invoice template. Sign in, then open [Workspaces](http://127.0.0.1:3000/workspaces) to create or join a workspace. You choose the workspace name. The starting templates are Accounting, General Guidelines, Brand Documents, and Blank. Follow the [local workspace setup](CONTRIBUTING.md#work-with-document-workspaces) to provision accounts, create a document type, upload a file, and verify it.

Development runs in Docker Compose on your machine. Custom fields use local label matching by default. The optional Ollama profile also runs locally. The [local milestone](docs/roadmap.md#m3-local-document-workspaces) defines when this workflow is ready for a future customer pilot.
