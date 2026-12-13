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

- Use Once UI Core (`@once-ui-system/core`) for shared frontend layout, typography, controls, and feedback. Compose invoice-specific workflows from those primitives and existing document components. See the [component inventory](docs/saas-launch-notes.md#once-ui-and-app-component-inventory).
- Reuse an existing workspace component or a Once UI Core primitive before adding a custom control. Check the installed package version when adapting a block. Add dashboard metrics and actions when they have a real data source and help users complete an existing task.
- Before editing Once UI components, read the pinned package's task index at `frontend/node_modules/@once-ui-system/core/ai/tasks/index.json` and the matching `ai/bundles/<task>.md`. Use `ai/rules.compact.md` and `ai/catalog.json` when no bundle fits. Read the component slice for any component the bundle omits. Use the theme in [once-ui.config.ts](frontend/once-ui.config.ts) and keep `LayoutProvider` imported from `@once-ui-system/core/next`.
- Run the pinned Once UI validator on changed UI files and check its findings against the actual workflow. See [Once UI development](CONTRIBUTING.md#once-ui-development).
- Use inline document status text with a distinct open mark for each state. Reuse the shared `DocumentStatus` component and keep a visible label beside its mark. Keep status treatments free of enclosing fills, borders, and badges.
- Underline the selected inbox filter. Keep counts as plain text beside their filters. See the [workspace UI guidance](docs/product.md#workspace-ui).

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
