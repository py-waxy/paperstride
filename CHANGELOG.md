# Changelog

## [Unreleased]

### Added

- Added private document workspaces, local invitations, versioned custom document types, and evidence-backed verification for PDFs and Word documents.
- Added optional local model extraction with Ollama. Label-based extraction remains available in the default Docker stack.

- Added the local development stack with a Next.js status page, FastAPI health endpoint, PostgreSQL, and a durable Python worker.
- Added a VS Code task that reloads frontend, API, and worker source changes in Docker.
- Added a document queue and a complete digital PDF workflow from upload and evidence review through approval and search.
- Added the Development organization and email-and-password sign-in for provisioned accounts. Invoice, vendor, original-file, and duplicate access follow the signed-in organization.
- Added a Development Administrator designation managed through Docker, with invoice access governed by each account's assigned role.
- Added exact decimal suggestions with PDF source locations, recoverable processing retries, and a record of reviewer corrections.
- Added a Data workspace where approved invoices link to their vendors and original PDFs. Existing approvals receive vendor links automatically.
- Added local English OCR for scanned and mixed PDFs, plus extraction from Word DOCX paragraphs and tables. Review fields against the source and download original DOCX files from Data.
- Added batch uploads with per-file status, replacement guidance, and independent processing retries.
- Added review decisions for matching files and invoices, including duplicate dismissal without a new Data record.

### Fixed

- Restored the charcoal sign-in background and exposed the duplicate warning as a heading during review.
- Choosing a destination from the workspace menu keeps focus on the page content after the menu closes.

### Changed

- Aligned the signed-in shell into a full-height sidebar with the Paperstride mark, a matching top bar for Sign out, and flush page content.
- Sized workspace page titles for the content column and stacked headings, filters, and actions on narrow screens.
- Matched selects to the shared text fields and stacked filter bars when the content column is narrow.
- Creating or editing a document type replaces the settings lists, including workspace members, until the type is published or cancelled.
- Made the README a public showcase: the product, the sign-in screenshot, and one command to try the local app. Development setup stays in the contributor guide.
- Kept workspace navigation to Inbox, Records, Settings, and Data for Accounting, with the directory linked from the sidebar and upload on the Inbox.
- Moved the Accounting inbox and Data onto `/w/[workspaceId]`, redirected legacy `/documents`, `/data`, and `/invoices` paths there, and rebuilt the signed-in UI on shadcn/ui without Once UI Core.
- Locked the local workspace UI around one shell per workspace. Accounting includes Data; other workspaces use Inbox, Records, and Settings.
- Redesigned the Workspaces directory with searchable organization groups and focused Create and Join dialogs. Kept workspace navigation on the left on desktop and tablet and in a left drawer on phones.
- Sign-in opens the workspace picker. The existing Accounting data, documents, and invoice workflow are preserved.

- Refined the Paperstride dashboard with a branded inbox header, clearer queue shortcuts and document rows, and consistent page headings across Upload, Review, and Data. Added a keyboard shortcut to skip workspace navigation.
- Redesigned Paperstride sign-in with a charcoal theme, a green gradient, and a preview showing how document extraction prefills invoice fields for review. Added guidance for getting workspace access.
- Branded sign-in, service status, and the workspace as Paperstride. Unified typography, navigation, and component states across upload, review, invoices, and vendors.
- Redesigned the signed-in Inbox, Upload, Review, and Data screens with a dark Once UI theme, clearer queue actions, and more consistent forms and record panels.
- Moved role-specific workspace navigation into a desktop sidebar and a compact navigation row on narrow screens.
- Turned the Inbox into an action dashboard with live queue counts, shortcuts to review and upload issues, and reviewer access to the latest approved invoice.
- Added a queue rail to live invoice review, grouped fields that need attention, and made it possible to jump to source evidence and back with the keyboard.
- Let reviewers re-extract fields from the original of an unapproved invoice when suggestions are missing or unclear.
- Adopted Once UI Core for the live Inbox layout, actions, and loading, empty, and error states.
- Show document statuses with distinct inline marks and text. Underline the selected inbox filter.
- Made the document inbox the landing page for submitters and reviewers, with role-specific status filters, batch upload, and a reviewer shortcut to the review queue.
- Start the entire local stack through Docker Compose, including automatic database migrations and queue initialization. Run CI checks against the same containers.
- Verify startup with Compose health checks and verify invoice processing through the live browser workflow.
- Automatically recover stalled jobs when the worker is running and backfill hashes for available originals during the Docker upgrade.

### Removed

- Removed the local SaaS preview, its opt-in flag, and the separate checksum smoke command.
- Removed the demo identity picker and role-only sign-in.

### Fixed

- Bounded OCR page rendering so small, high-resolution graphics can be processed within the worker’s memory budget. A stopped render asks for a lower-resolution replacement.
- Read invoice PDFs with space-separated labels, English dates, and issuer and billing columns. Recognize an explicit currency code on the amount-due line and take the invoice total from the total line.
- Recover damaged PDF text when a second reader confirms the field. Show unresolved characters for review and return a retryable error if extracted fields cannot be saved.
