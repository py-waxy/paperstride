# Project roadmap

Build a customer-facing SaaS for accounts payable teams. Each customer organization has an isolated workspace. Staff provide digital PDFs, scanned PDFs, or DOCX files. A routine invoice should take **zero typing and one human approval** to become a searchable record. Reviewers see the original and resolve missing or ambiguous values. Their confirmed values can improve later extractor versions through held-out evaluation and human approval.

The stack is a lightweight Next.js App Router frontend in TypeScript, a FastAPI backend in Python, and a separate Python worker for extraction and OCR. The [architecture](architecture.md) defines the interface boundaries. The [product spec](product.md) defines the invoice fields and acceptance scenarios.

Update this checklist as work lands. Check an item when its result is verified and link to the change, test result, or decision where available. When a milestone is blocked, record the decision or dependency and its owner. Keep deferred items visible here until they are scheduled or dropped with a reason.

## M0. Development setup

- [x] Establish the product, architecture, data-governance, and evaluation docs. Add shared [agent instructions](../AGENTS.md) and this roadmap.
- [x] Initialize local Git on `main` and establish the contributor workflow. [Contributor guide](../CONTRIBUTING.md) · [Changelog](../CHANGELOG.md) · [Lessons](lessons.md)
- [x] Scaffold Next.js, FastAPI, and the local worker. Lock dependencies for Node.js 22 and Python 3.13. Add CI for frontend lint, type checking and build, backend lint and tests, and the browser invoice workflow. [CI workflow](../.github/workflows/ci.yml)
- [x] Use a private local file store, Procrastinate for durable jobs, and PostgreSQL 17 with Alembic migrations. Verify synthetic fixture resubmission, worker interruption and recovery, and temporary-file cleanup. [PostgreSQL tests](../backend/tests/test_postgres.py) · [Fixture and expected values](../CONTRIBUTING.md#verify-a-change)
- [x] Start the frontend, API, worker, and database on this Mac with `docker compose up --build --wait`. Verified startup on a fresh PostgreSQL volume, automatic schema and queue setup, the same-origin health endpoint, and synthetic worker processing. [Compose configuration](../compose.yaml) · [Local setup](../CONTRIBUTING.md#run-the-local-stack)
- [x] Run the VS Code development task's Compose Watch command in an isolated stack. Chrome verified Fast Refresh on the loopback URL. A Python edit restarted the API and worker and preserved the searchable approval and original bytes. [VS Code task](../.vscode/tasks.json) · [Development setup](../CONTRIBUTING.md#run-the-local-stack)

**Exit check.** A contributor can start the local stack, run the documented checks, and exercise the frontend-to-API connection using synthetic data.

**Verified locally.** The locked frontend install, lint, type check, and build passed on Node.js 22. Backend lint, format, tests, and migrations passed with Python 3.13 and PostgreSQL 17. Chrome showed that the status page became unavailable when PostgreSQL stopped and recovered when it restarted during M0.

## M1. One digital PDF through the full workflow

- [x] Build sign-in, the document queue, upload, evidence review, and approved records search. Verify keyboard upload and approval, and evidence navigation on a narrow screen. [Browser tests](../frontend/tests/invoice-workflow.spec.ts)
- [x] Add FastAPI endpoints for upload, processing status, retries, source access, approval, and search. Store originals privately and enqueue document IDs with retry and access checks. [Backend integration tests](../backend/tests/test_postgres.py)
- [x] Extract digital PDF fields and evidence with `pdfplumber` and a small set of invoice rules. Carry exact decimal amounts and invoice identifiers across the API as strings.
- [x] Review all six fields, preserve corrections and approval metadata, and search approved records by vendor, invoice number, and date range.
- [x] Put approved invoices and vendors in one Data workspace. Link each invoice to its vendor and original PDF, and backfill vendor links for existing approvals. Verified the links in Chrome and checked that the existing approval values survived the migration. [Vendor migration](../backend/migrations/versions/0003_link_vendors.py) · [Browser tests](../frontend/tests/invoice-workflow.spec.ts)

**Exit check.** In a browser test, upload a synthetic digital PDF with `INV-0042` and `125.40 USD`, inspect its evidence, approve in one action with zero typing, and retrieve the record and source. Verify that repeated approval produces one record and that an unauthorized user cannot retrieve the invoice or source.

**Verified locally.** Two Playwright tests passed against the Docker stack in Chrome. They covered the zero-typing workflow, evidence highlighting and keyboard use, private source access, missing fields, and unreadable PDF replacement. The six backend tests passed, including approval replay and retry of the original submission. The Docker build and migration checks passed.

**Extraction kickoff.** A local check on `INV-0042` and a synthetic unfamiliar layout showed that `pdfplumber` 0.11.11 retained the printed `125.40` and its coordinates on page 1. `invoice2data` 1.0.1 matched the known vendor, returned the standard amount as a float, and preserved the original text in an explicit regex field. The result contained no field coordinates, and the unfamiliar layout returned no template match. Start with `pdfplumber` and a small set of invoice rules so suggestions can carry their source locations. Use manual review for ambiguous fields.

## M2. All first-release formats and failure recovery

- [x] Verify the digital PDF baseline before widening intake. The synthetic `INV-0042` went from upload through a single approval with zero typing to a linked Data record for `125.40 USD`. [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- [x] Add local English OCR for scanned and mixed PDFs and `python-docx` extraction for paragraphs and tables. Reviewers can trace suggestions to the original and receive replacement guidance for image-only Word files. [Format fixtures and expected outcomes](../backend/tests/fixtures/invoice-formats.expected.json) · [Extraction checks](../backend/tests/test_extraction_formats.py)
- [x] Support batch upload with independent status and recovery. Reviewers resolve ambiguous fields and confirm an absent due date when needed. Unreadable files receive replacement guidance. [Browser checks](../frontend/tests/invoice-workflow.spec.ts) · [PostgreSQL checks](../backend/tests/test_postgres.py)
- [x] Flag exact retransmissions and likely duplicate invoices. Reviewers can confirm a distinct invoice or dismiss a duplicate. Verify consistent records after concurrent approval and worker interruption. [PostgreSQL checks](../backend/tests/test_postgres.py)
- [x] Verify partial batch failure, password-protected PDFs, upload and worker limits, and failed OCR cleanup using synthetic files. [Browser checks](../frontend/tests/invoice-workflow.spec.ts) · [Extraction checks](../backend/tests/test_extraction_formats.py)

**Exit check.** Every [invoice workflow acceptance scenario](product.md#first-release-acceptance-scenarios) passes. A failed or dismissed document produces no new approved record. Retrying a transient failure creates no extra upload or approved record.

**Verified locally.** A fresh Docker stack on the Mac passed 19 backend checks and five Chrome acceptance tests. The isolated M1 upgrade preserved existing approval rows and backfilled hashes for all stored originals. [Contributor checks](../CONTRIBUTING.md#verify-a-change)

## M3. Local document workspaces

- [x] Adopt Inbox first as the landing page for submitters and reviewers. Verify inbox batch upload, the review shortcut, resolved records links, and narrow layouts. [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- [x] Use inline status text with open marks across the inbox, upload, and review. Verify the unboxed treatment in Chrome. [Workspace UI guidance](product.md#workspace-ui) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- [x] Adapt the Once UI dashboard block for the live Inbox. Verify real queue counts, keyboard navigation to upload issues, and reviewer access to recent approvals. [Workspace UI guidance](product.md#workspace-ui) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- [x] Show role-aware workspace navigation in a desktop sidebar and move it above the content on narrow screens. Verify the updated dashboard at the default Compose URL. [Workspace UI guidance](product.md#workspace-ui) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- [x] Apply the dark Once UI theme across the signed-in Inbox, Upload, Review, and Data routes. Verify responsive layouts and the invoice workflows against the production build. [Workspace UI guidance](product.md#workspace-ui) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)

- [x] Preserve Accounting and add a local workspace picker, organization ownership, and invited membership with independent document permissions.
- [x] Add workspace templates, versioned custom types, and local PDF and DOCX extraction with source-based human verification.
- [x] Add workspace-scoped verified records and test type version pinning, membership revocation, and source and search isolation.
- [ ] Benchmark the optional local model on a held-out set across Accounting, General Guidelines, and Brand Documents before proposing a customer pilot. [Evaluation process](learning-and-evaluation.md)

**Local exit check.** Verify that multiple private workspaces can live under one organization. Create a type, upload, verify, and search with synthetic documents, and keep the existing Accounting checks green.

### M3.1. Product design and release decisions

- [x] Replace the local role picker with provisioned workspace accounts. Verify password validation, session revocation, per-account submitter access, and isolation of two organizations with identical invoices. [Account setup](../CONTRIBUTING.md#provision-a-development-account) · [PostgreSQL checks](../backend/tests/test_postgres.py)
- [x] Grant and revoke Development Administrator status through Docker. Verify the designation is scoped to a workspace and invoice permissions follow the account's assigned role. [Account setup](../CONTRIBUTING.md#provision-a-development-account) · [PostgreSQL checks](../backend/tests/test_postgres.py)

- [ ] Define launch customers, onboarding steps, account and workspace roles, and the permissions for each action. Decide identity, hosting, storage, plan and usage policy, product analytics, and support ownership. Resolve the applicable [data governance decisions](data-governance.md#decisions-before-real-data).
- [x] Map potential launch surfaces, including routes and permissions. Use Inbox as the workspace entry for submitters and reviewers, with approved invoices and vendors in Data. [SaaS launch page map](saas-launch-notes.md#saas-launch-page-map)
- [ ] Agree on the first customer journeys and the interfaces needed to support them. Use the working invoice app and [launch planning notes](saas-launch-notes.md) for the review.
- [x] Pin Once UI Core `3.1.1`, configure its Next.js layout adapter and shared tokens, and use it on the live Inbox. The production Docker build and five live Chrome workflows passed, including role navigation, filters, batch upload, review and Data links, and keyboard navigation at 320px in forced colors. [Browser checks](../frontend/tests/invoice-workflow.spec.ts) · [Once UI development](../CONTRIBUTING.md#once-ui-development)
- [x] Apply the Paperstride identity and shared styling across the live workspace. Verify all seven Chrome workflows, nine views at 1440px, 390px and 320px, and text and control contrast with synthetic invoices. [Workspace UI guidance](product.md#workspace-ui) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- [x] Give the Inbox a branded heading, compact queue shortcuts, and clearer rows. Carry the heading treatment through Upload, Review, and Data, and verify keyboard access directly to the workspace content. [Workspace UI guidance](product.md#workspace-ui) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- [x] Give sign-in a charcoal layout with a green invoice preview on desktop and a focused form on mobile. Verify the preview shows prefilled fields awaiting review and identifies the source page, and that service status is keyboard accessible. [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- [ ] Specify shared typography, spacing, and semantic color, plus patterns for forms, lists, document evidence, confirmations, and feedback. Include first-use, empty, loading, partial failure, permission denied, expired session, and recovery states. Set keyboard, focus, screen-reader, and mobile acceptance criteria for each journey.

**Exit check.** The product owner and technical lead record the first customer journeys, permission model, and launch scope. Resolve the identity and workspace isolation decisions needed to proceed.

A future customer pilot starts after local verification, evaluation, and agreement on separate hosting and identity plans. Run a limited customer preview after the [real-data decisions](data-governance.md#decisions-before-real-data) are resolved. [SaaS acceptance scenarios](product.md#saas-launch-acceptance-scenarios) · [Detailed launch proposals](saas-launch-notes.md)

Confirm trademark and domain availability for Paperstride before public rollout.

## M4. Improve extraction from review feedback

- [ ] Build a permissioned, versioned dataset from reviewer-confirmed values. Keep copies and alternate formats of the same invoice in one group. Separate development and held-out evaluation and cover unfamiliar layouts.
- [ ] Compare a candidate against the active rules using the same held-out examples. Report field accuracy, missing values, reviewer workload, and critical errors with counts by format. Benchmark harder parsers or lightweight models only where the baseline leaves recurring work.
- [ ] Release a candidate only after it meets the agreed coverage and error thresholds and the accounts payable owner approves. Monitor performance, verify rollback to the prior version, and preserve earlier approved records.

**Exit check.** One candidate completes the [evaluation workflow](learning-and-evaluation.md) with a recorded promote or reject decision. For a promoted candidate, verify version tracking and rollback.

### Extraction maintenance UI · If selected for M4

- [ ] **Dataset access and coverage view.** Apply the existing permissions to examples and originals.
- [ ] **Evaluation comparison.** Show baseline and candidate results on the same evaluation set.
- [ ] **Version decision view.** Record the promotion or rejection and make the active version visible.
- [ ] **Rollback controls and outcome.** Show the version selected and confirm the resulting active version. [Learning and evaluation](learning-and-evaluation.md)

## After the first release

Prioritize these items using pilot volume, staff time, and error rates. Give each selected item its own acceptance criteria before scheduling it.

- [ ] Connect one approved intake source, such as a dedicated mailbox or shared folder, if it replaces enough manual uploads.
- [ ] Add structured invoice adapters, such as Factur-X or Peppol, if suppliers already send those formats.
- [ ] Evaluate automatic record acceptance after parallel comparison with human review. Set sample size, allowable error rate, audit sampling, and stop criteria before enabling it. Payment authorization stays outside the invoice extraction workflow.
- [ ] Reassess line-item extraction, legacy `.doc`, and additional document types using observed demand.

### UI for selected deferred work

Schedule these with the corresponding feature.

- [ ] **Intake connector setup.** Show the source selection and setup steps.
- [ ] **Intake connector consent.** Explain and confirm the approved read scope.
- [ ] **Intake connector status and recovery.** Show connection failures and the next action.
- [ ] **Additional format guidance.** Update accepted-file details when a format is introduced.
- [ ] **Additional format evidence view.** Show the evidence for fields extracted from the new format.
- [ ] **Line-item editor.** Let reviewers resolve and confirm extracted rows.
- [ ] **Approved line-item detail.** Show confirmed rows with the approved invoice.
- [ ] **Automatic acceptance settings.** Present the agreed policy and controls.
- [ ] **Audit sample view.** Show audit results and eligible records for human verification.
- [ ] **Automatic acceptance stop and resume controls.** Surface the current routing mode and confirmation of changes.

## Decisions and owners

| Decision | Owner | Milestone gate |
| --- | --- | --- |
| Supported runtime versions, local private storage, and durable job mechanism | Technical lead | Resolved in M0 with Node.js 22, Python 3.13, PostgreSQL 17, a private filesystem directory, and Procrastinate |
| API schema, upload and processing limits, and how the frontend reads status and evidence | Technical lead | Verified locally in M2. Revalidate limits, pagination, and workspace scope before the M3 customer preview. |
| Frontend design system | Technical lead | Once UI Core `3.1.1` verified on the Inbox in M3.1. Adopt it on launch screens as they ship. [Component inventory](saas-launch-notes.md#once-ui-and-app-component-inventory) |
| Customer identity provider, account verification, and recovery | Technical lead and product owner with security review | Open. Decide before wiring customer accounts. |
| Hosting, private storage, worker isolation, workspace isolation, and access scope | Technical lead and product owner with security review | Open. Resolve for the customer workspace and verify before real customer data enters the system. [Governance checklist](data-governance.md#decisions-before-real-data) |
| Launch plans, trial or free access, pricing, usage limits, and billing | Product owner | Open. Decide before implementing customer entitlements and verify the applicable lifecycle. |
| Customer support, public policies, and launch readiness | Product owner and operations lead | Assign owners in M3.1. Launch requires approved policies and tested support and recovery paths. |
| Retention, deletion, and approval of external services or reuse of document data | Data owner | Before the applicable real-data activity in the [governance checklist](data-governance.md#decisions-before-real-data) |
| Customer preview success targets and extraction release thresholds | Accounts payable representative and technical lead | Before the M3 customer preview and before a candidate is promoted in M4, respectively |
