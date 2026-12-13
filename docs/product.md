# Product foundation

## Users and first release

Paperstride helps teams extract fields from documents, verify them against the source, and retrieve verified records. An organization can create private workspaces such as **Accounting**, **General Guidelines**, and **Brand Documents**. Owners create workspaces and assign access. Reviewers and records users can read documents only in workspaces where they have the corresponding grant.

## Local document workflow

1. A workspace manager publishes a document type with named text, date, decimal, true/false, or single-choice fields. A new version applies to future uploads. Existing submissions keep their pinned version.
2. A submitter selects a type for a batch and uploads digital or scanned PDFs or DOCX files with selectable text. Each file processes independently. An unreadable document requires replacement.
3. The reviewer checks prefilled fields against evidence from the original. Required fields must have values. Reviewers can mark optional fields absent and must resolve exact-file duplicate warnings. A readable file can still be verified when extraction left fields blank.
4. Verified records are immutable and searchable in the workspace by title, filename, type, and confirmed metadata. The original and review history remain tied to the record.

The current phase runs entirely in local Docker Compose with provisioned accounts and invitations shared as local links. External identity, hosted infrastructure, and processing real customer data are separate milestones. [Local workspace milestone](roadmap.md#m3-local-document-workspaces)

## Accounting workflow

Accounting uses the existing invoice type, duplicate rules, and invoice and vendor directory.

### Invoice fields

| Field | Review rule |
| --- | --- |
| Vendor | Confirm the supplier name on the invoice. |
| Invoice number | Preserve the identifier as text, including leading zeros. |
| Invoice date | Confirm the issue date and resolve ambiguous date formats during review. |
| Due date | Confirm the date when shown. Leave it blank when absent. |
| Currency | Confirm the three-letter currency code. Ask the reviewer to resolve an ambiguous symbol. |
| Total | Confirm the invoice grand total in that currency. Keep the original amount text available for comparison and store the approved amount as an exact decimal. |

## Upload, review, and retrieval

The **Inbox** is the entry point for a workspace. It opens on Needs action. Someone who can verify starts with submissions that need review or recovery. Someone who can upload sees their own files that need review or failed. Batch upload sits beside the queue, and the Review shortcut opens the submissions that are ready for review.

1. The submitter can drop several files at once and see each file's status. The upload asks only for the files. Unsupported, damaged, or password-protected files receive an actionable error. A retryable processing failure can be retried against the same upload. A damaged or unreadable source requires a readable replacement.
2. The reviewer sees editable suggestions alongside the source. Selecting a field takes them to its PDF page or DOCX evidence when available. The reviewer can download the original DOCX. Missing, ambiguous, or conflicting fields appear first. A complete invoice takes one approval action. If the extractor could have missed the due date, the reviewer enters it or confirms that the original has none. An unreadable source cannot produce an approved record.
3. The app flags likely duplicates for review, such as an identical upload or a prior invoice with the same vendor and invoice number. The reviewer confirms that the invoice is distinct or dismisses it as a duplicate. A duplicate dismissal produces no new approved invoice record.
4. **Data** is the invoice and vendor directory inside an Accounting workspace. It is not a workspace. Invoices are searchable by vendor, invoice number, and invoice date range. Each verified invoice shows its confirmed fields and links to its vendor and original document for members with Records access. Each vendor lists its verified invoices.

Vendor records come from the supplier names confirmed during approval. Names that differ only by casing or repeated whitespace share a vendor record. The approved invoice keeps its own confirmed supplier spelling.

## Workspace UI

This is the local workspace contract. It covers sign-in, service status, the workspace directory, and one workspace shell: Inbox, review, Records, Data, and Settings. Public marketing, signup, billing, audit, and retention stay outside it. The [library decision](adr/0001-shadcn-ui.md) replaces Once UI Core with shadcn/ui, and the running app uses shadcn/ui.

Every workspace, including Accounting, opens at `/w/[workspaceId]`. `/documents` and `/data` redirect to the member's only Accounting workspace. With none, or with more than one, they open the directory.

Use the Paperstride name and stepped-paper mark on sign-in, service status, the workspace header, and the browser tab. Use locally served Geist Sans for headings, labels, and body text. Give totals and counts tabular figures, and align numeric table columns to the right. The grants are named Upload documents, Verify documents, Read verified records, and Manage types. The interface does not label a person as a Submitter, Reviewer, or Records user. Terms live in [the glossary](../GLOSSARY.md).

| Existing components | Treatment to verify |
| --- | --- |
| Sign-in, service status, and navigation | Use charcoal for sign-in and the workspace, and paper white for service status. On wide screens, pair sign-in with a green gradient and show how PDF and Word extraction reduce manual entry by prefilling invoice fields for review. Keep the form, workspace access guidance, and service status link on narrow screens. Use green for primary actions, current navigation, and focus. Check signed-out, loading, sign-out, and service recovery states. |
| Forms and feedback | Reuse shared fields and service feedback. Keep labels readable with autofill, errors, native date hints, and disabled or pending controls. Use warning and danger colors with text. |
| Inbox and upload | Keep list rows divided and file metadata legible. Give the native picker a visible focus ring, a drag-over state, and per-file results and errors. |
| Review and source | Use a shared green treatment for the selected field and its source excerpt. Keep the PDF light and use a distinct warning for duplicate decisions and missing fields. |
| Data and record details | Match filter spacing, table headings, and row links across invoice and vendor views. Keep table scrolling focusable and give the approved grand total a clear place in the record. |

Group the Workspaces directory by organization. Search by workspace or organization name, and show each workspace's available actions. Create and Join open focused dialogs. Create offers Blank, Accounting, General Guidelines, and Brand Documents. An invitation link opens Join with the code filled in after sign-in. An organization owner gets Create. An empty directory offers Create a workspace to an owner and Join a workspace to anyone else.

Keep the workspace navigation in a sticky left sidebar at widths of 768 px and above. On smaller screens, Menu opens the same navigation in a left drawer. Escape returns focus to Menu, while choosing a destination focuses the content. The sidebar shows the Paperstride mark, the workspace name, its organization, and a link to the directory. The content header is Sign out. The destinations are Inbox, Records, and Settings. Accounting also lists Data. Inbox is shown for Upload or Verify. Records and Data are shown for Records access. Settings is shown for Manage types or for an organization owner. Mark the current destination visibly and with `aria-current="page"`.

Use a charcoal frame, a content surface beside the sidebar, and green accents throughout the signed-in workspace. Use a green gradient for the Inbox header and the same heading treatment on review, Records, Data, and Settings. Give keyboard users a link to skip directly to the workspace content. Use divided panels for queues, file results, and records. Keep the original PDF on a light paper surface so its contrast and markings remain visible.

Use plain text and an open mark for document statuses in the inbox, batch upload, and review. Use stacked lines for queued work, an open ring for processing, corner marks for review, an exclamation mark for failures, a check for verified submissions, and two diagonal strokes for dismissals. The visible labels are Queued, Processing, Needs review, Failed, Verified, and Dismissed as duplicate. The label carries the meaning in every color mode. Keep the status itself free of enclosing fills and borders.

The Inbox filters are Needs action, Processing, Resolved, and All. Needs action is submissions that need review and submissions that failed. Show the selected filter with an underline and set the file count directly beside its label. Keep file formats in the metadata line below the filename. Shortcuts jump to ready for review, processing, and upload issues. Count the files in the current inbox response and disclose the 100-file limit when reached. Keep batch upload beside the queue. A workspace with one published document type uses that type. A workspace with more than one asks for the type once for the batch. Show the latest verified invoice and its vendor to a member who can verify. Stack these panels below the queue on narrow screens. A filter with nothing in it says nothing needs attention and does not ask for an upload.

A verified invoice opens Data for a member with Records access, and opens the submission summary for a member without it. A dismissed submission opens its summary.

Every document type uses one review desk. Keep nearby queue files, editable suggestions, and the original in view side by side when space allows. Give fields with missing or ambiguous values their own group before the other suggestions. On narrow screens, stack the fields and source. Opening a source reference focuses its excerpt, and the excerpt offers a way back to the originating control. A member who can verify can re-extract missing suggestions from the existing original before verification. Confirm before discarding edits when re-extracting or leaving through the review desk's queue or duplicate links. Invoice duplicates, the grand total, and the link into Data appear only for an Accounting invoice.

Settings holds document types and members. Document types show for Manage types. Members, including local invitation links, show for an organization owner. Creating or editing a document type replaces those sections until the type is published or cancelled. The Invoice type appears in the list and cannot be edited or archived. Plans, billing, audit, and retention stay out of Settings.

Loading keeps the screen heading and shows a quiet placeholder. An empty Records list offers Open the Inbox to a member who can upload. Empty Data offers Open Needs action to a member who can verify. A member who cannot take that action sees only the sentence. A member without access is told which grant is missing and given a link to a screen they can open. An expired session returns to sign-in and then to the workspace address they asked for. One failed file in a batch stays failed while the other files continue. Service status reports checking, ready, or unavailable.

## Priorities for reducing manual work

| Priority | Product direction |
| --- | --- |
| 1. Make normal invoices require zero typing | Prefill every field supported by the source, show the evidence at the point of review, and ask staff to resolve only the fields that need attention. Corrections entered during review double as feedback. |
| 2. Remove repeat uploads | Measure where invoices already arrive. If one source accounts for enough volume, pilot a single approved intake connection such as a dedicated accounts payable mailbox or a shared folder. Keep batch drag-and-drop available. |
| 3. Read structured invoices directly | If common suppliers already provide structured invoice data, prioritize reading it. Evaluate the formats actually received, such as Factur-X/ZUGFeRD PDFs with embedded XML or Peppol UBL feeds. [Factur-X and ZUGFeRD](https://www.ferd-net.de/en/downloads/publications/details/zugferd-25-english) · [Peppol invoice syntax](https://docs.peppol.eu/poacc/billing/3.0/syntax/ubl-invoice/) |
| 4. Reduce the queue to exceptions | Keep one human approval per invoice in the first release. After measuring the customer preview, evaluate automatic acceptance into the searchable records workflow for a narrow, proven set of invoices under an explicit accounts payable policy. Keep payment authorization outside this workflow. |

## First-release acceptance scenarios

| Scenario | Expected result |
| --- | --- |
| Synthetic digital PDF with `INV-0042` and a total of `125.40 USD` | The submitter supplies only the file. The reviewer can verify the suggested values against the PDF, approve in a single action with zero typing, and find the record by `INV-0042`. |
| Scanned PDF with a subtotal of `100.00 USD` and total of `125.40 USD` | The app runs OCR. If it suggests the subtotal, the reviewer can correct it and find the approved grand total in search. |
| DOCX with invoice fields in a table and no due date | The app reads the table and offers the original for comparison. The reviewer can approve with a blank due date and find the record by vendor or invoice date. |
| Unreadable scanned PDF | The submitter sees an error and can upload a readable replacement. The failed attempt creates no approved invoice. |
| The same invoice arrives as a PDF and a DOCX | The reviewer can dismiss the second submission after checking the duplicate flag. Search shows one approved invoice. |
| A batch contains a valid PDF, an unreadable scan, and a valid DOCX | The two readable invoices proceed independently. The submitter sees which file needs replacement without resubmitting the others. |

## SaaS launch acceptance scenarios

| Scenario | Expected result |
| --- | --- |
| New customer creates a workspace from the public site | The customer can verify the account, create a workspace, and reach the first upload with visible supported formats and limits. |
| Owner invites a reviewer and later removes access | The reviewer can accept the invitation, reach the right workspace, and review authorized work. Revocation takes effect for subsequent API requests, original-file access, and exports. |
| Two customer teams submit invoices with the same vendor and invoice number | Each team sees its own records, counts, source files, and duplicate suggestions. Switching workspaces clears prior workspace results and limits actions to the current membership. |
| Customer returns to a batch or record after an interruption | The user can sign in again and return to an authorized destination. Completed uploads and approvals remain available, and unresolved work has a clear next action. |
| Customer changes or closes an account | The owner can see plan and usage, reach help, and understand the effect on access and data. Authorized export and closure provide confirmation and progress. A paid launch also verifies payment retry, cancellation, and reactivation. |

See [architecture](architecture.md) for processing states and [learning and evaluation](learning-and-evaluation.md) for how review data is used.
