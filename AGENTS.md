# Project instructions

This project uses a lightweight Next.js frontend and a Python backend for extracting and organizing invoices. Optimize for zero typing on a routine invoice and one human approval in the first release.

## Before changing the project

- Read the relevant source and existing tests before changing behavior. Use the [product spec](docs/product.md) for workflow decisions and the [architecture](docs/architecture.md) for processing boundaries and dependency choices.
- Use the [roadmap](docs/roadmap.md) to find the current milestone and its exit checks. Update it when the work verifies a milestone item or resolves an open decision.
- Follow the [data governance rules](docs/data-governance.md) when handling documents or examples. Use synthetic invoices in tests and examples. Follow the [evaluation process](docs/learning-and-evaluation.md) when changing extraction rules or models.
- Keep changes focused on the request. Update the relevant design doc when an agreed change affects a documented contract or workflow.

## Write maintainable code

- Reuse existing functions, framework features, and suitable libraries. Share logic when callers depend on the same behavior. Introduce a new abstraction when it makes the code easier to understand or keeps a shared rule consistent.
- Use precise domain names such as `invoice_total` and `amount_due`. Type important interfaces, validate inputs at boundaries, and keep control flow easy to follow. Use docstrings for non-obvious contracts and comments to explain business rules or surprising choices.
- Keep original invoice evidence available for review. Use exact decimals for money and preserve invoice identifiers as text. Leave missing or ambiguous values for review.

## Design the workspace

- Follow the [workspace UI contract](docs/product.md#workspace-ui) and the [glossary](GLOSSARY.md). The local shell is one workspace at `/w/[workspaceId]`, with Inbox, Records, Settings, and Data for Accounting. Legacy `/documents` and `/data` routes redirect there.
- The frontend uses shadcn/ui. Prefer controls under `frontend/components/ui`, shared workspace pieces under `frontend/components/`, and workflows under `frontend/features/`. Follow [frontend structure](docs/frontend-structure.md) and the [library ADR](docs/adr/0001-shadcn-ui.md). Style with Tailwind and tokens in [globals.css](frontend/app/globals.css).
- Reuse an existing workspace component or shadcn primitive before adding a custom control. Add dashboard metrics and actions when they have a real data source and help users complete an existing task.
- Use inline document status text with a distinct open mark for each state. Reuse the shared `DocumentStatus` component and keep a visible label beside its mark. A verified submission is labeled Verified. Keep status treatments free of enclosing fills, borders, and badges.
- Underline the selected inbox filter. Keep counts as plain text beside their filters. The filters are Needs action, Processing, Resolved, and All.

## Maintain the changelog

- Update root `CHANGELOG.md` in the same change for notable user or operator impact. Include behavior changes, fixes, changes to supported formats or interfaces, and changes that affect deployment or data handling. Keep purely internal refactors and routine wording changes out of the release notes.
- Add a concise entry under `## [Unreleased]`. Use the relevant heading from Added, Changed, Deprecated, Removed, Fixed, and Security. Create the file with that structure when the first entry is needed. Write about the outcome, such as “Fixed invoice review suggesting the subtotal as the invoice total.”
- When cutting a release, move the entries under the actual version and release date in `YYYY-MM-DD` format and restore an empty `## [Unreleased]` at the top.

## Learn from mistakes

- For a consequential or recurring mistake, identify the verified cause and add the most direct safeguard. Use a regression test for a concrete failure, an automated check for a mechanical rule, or a change to the relevant instructions or design docs for a durable project decision.
- Record the lesson in `docs/lessons.md`, creating it on the first real entry. Include the date, what happened, the cause, the safeguard, and evidence that it works. Link to the test, check, or guidance. Assign an owner to any open follow-up. Keep examples synthetic and leave customer data out of entries.

## Before finishing

- Verify the change through its normal entry point. Run the relevant checks available in the project. Add a focused regression test when existing coverage would miss the failure. For documentation changes, check links and consistency with the foundation docs.
- Review the final changes for scope, readability, and any required changelog or lesson entry. Report the checks that ran and any important behavior that remains unverified.

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in py-waxy/paperstride. See `docs/agents/issue-tracker.md`.

### Triage labels

Five default roles: needs-triage, needs-info, ready-for-agent, ready-for-human, and wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one root `GLOSSARY.md` and ADRs in `docs/adr/`. See `docs/agents/domain.md`.
