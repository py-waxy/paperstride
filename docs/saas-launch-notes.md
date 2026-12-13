# SaaS launch planning notes

Earlier proposals for the customer launch. Use the [active roadmap](roadmap.md#m3-local-document-workspaces) for current priorities and the [data governance checklist](data-governance.md#decisions-before-real-data) before processing real invoices.

## SaaS launch page map

This map proposes customer routes and permissions for M3.2–M3.5. `W` is `/w/[workspaceId]`. The Development workspace uses the local paths. A fragment denotes a section or dialog on its parent route.

| Permission | Scope |
| --- | --- |
| Public | Public information and account entry. Verification, reset, and invitation links also require a valid token for the intended account. |
| Account | Signed-in account actions. A verified account is required to create or enter a workspace. |
| Member | Verified member of the current workspace, within the permissions granted there. |
| Submit | Upload and track the member's own files and batches. |
| Review | Review assigned or authorized files and open source evidence within that scope. |
| Records | Find and view authorized approved records, vendors, and source links. |
| Export, Correct, or Manage vendors | Separate capabilities to export records, amend approved values, or change vendor links within authorized records. |
| Manage workspace or Manage members | Edit workspace settings or manage membership, invitations, and permission grants within delegated scope. |
| Owner | Manage the workspace and its membership, transfer ownership, request workspace-wide export or deletion, and close the workspace. |
| Audit or Billing | Separate capabilities to view authorized audit events or manage SaaS billing. |

A member may hold several capabilities. Workspace owners can grant Submit, Review, and Records access separately when inviting or updating members. Delegated membership administrators can grant permissions only within their authorized scope. Assign document access independently of ownership and administration, including permission to download an export containing documents. Check membership, action permission, and object access on the server, including source delivery, exports, notification links, and duplicate matches. After sign-in, continue to the requested destination only when the URL and access both validate. Otherwise, return to the workspace picker or the eligible workspace landing page. Submitters and reviewers land in Inbox, and records-only users land in Data.

### Public site and help routes

| Roadmap surface | Route | Entry | Return or next destination | Permission |
| --- | --- | --- | --- | --- |
| Public home | `/` | Public entry or site logo | Product, Plans, Help, or Sign up | Public |
| Product overview | `/product` | Public navigation | Public home or Sign up | Public |
| Supported formats and limits | `/product/formats` | Product or Upload help | Product overview or originating Upload | Public |
| Plans and pricing | `/plans` | Public navigation | Sign up or authorized Workspace plan | Public |
| Help center | `/help` | Public navigation or In-app help | Help article or Support contact | Public |
| Help article | `/help/[articleSlug]` | Help center or task help | Help center or originating task | Public |
| Support contact | `/help/contact` | Help center or In-app help | Contact confirmation and Help center | Public |
| Service status | `/status` | Public or workspace Help | Help or Incident details | Public |
| Incident details | `/status/[incidentId]` | Service status | Service status | Public |
| Privacy | `/privacy` | Public footer or Sign up | Originating page | Public |
| Terms | `/terms` | Public footer or Sign up | Originating page | Public |

### Account and onboarding routes

| Roadmap surface | Route | Entry | Return or next destination | Permission |
| --- | --- | --- | --- | --- |
| Sign up | `/signup` | Public home, Plans, or invitation | Email verification | Public |
| Email verification | `/verify-email` | Sign up or email link | Workspace picker or Sign in | Public and valid verification token to complete |
| Sign in | `/login` | Public entry, invitation, or expired session | Authorized intended destination or Workspace picker | Public |
| Account recovery request | `/recover` | Sign in or Account security | Recovery confirmation or Sign in | Public |
| Account reset | `/reset` | Recovery link | Sign in or request a fresh recovery link | Public and valid recovery token to complete |
| Invitation acceptance | `/invite/[token]` | Workspace invitation link | Invited workspace or Sign in | Verified intended account and valid invite |
| Workspace picker | `/workspaces` | Sign-in fallback, Workspace switcher, or workspace closure | Selected workspace landing or Create workspace | Account |
| Create workspace | `/workspaces/new` | Workspace picker | First-use setup | Verified account |
| First-use setup | `W/onboarding` | Workspace creation | Authorized landing or first Upload | Owner for setup, Submit for uploading |
| Personal profile | `/account/profile` | Account menu | Originating workspace or Workspace picker | Account |
| Account security | `/account/security` | Personal profile | Personal profile or Sign in | Account |
| Notification preferences | `/account/notifications` | Notifications or Account menu | Originating Notifications or Personal profile | Account, with membership for workspace preferences |

### Inbox, upload, and review routes

| Roadmap surface | Route | Entry | Return or next destination | Permission |
| --- | --- | --- | --- | --- |
| Inbox | `W/inbox` | Workspace landing or navigation | Upload, Batch details, Document details, or Review queue | Submit or Review within scope |
| Upload | `W/inbox/upload` | Inbox or First-use setup | Batch details or Inbox | Submit |
| Batch details and resume | `W/inbox/batches/[batchId]` | Upload response or Inbox batch link | Inbox or Document details | Submit for own batch, Review for authorized files |
| Document details and recovery | `W/documents/[documentId]` | Inbox, Batch details, or Activity | Originating queue, replacement upload, Review editor, or permitted approved record | Submit for own file or Review |
| Review queue | `W/review` | Workspace navigation or Inbox | Review editor, then return to the saved queue position | Review |
| Review editor | `W/review/[documentId]` | Review queue or Document details | Review outcome or saved queue position | Review |
| Original evidence panel | `W/review/[documentId]#evidence` | Field evidence action | Return focus to the originating field | Review and authorized source access |
| Duplicate comparison | `W/review/[documentId]#duplicate` | Duplicate notice | Review editor or Review outcome | Review and authorized candidate access |
| Review outcome | `W/review/[documentId]#outcome` | Approve, dismiss, or concurrent decision | Next invoice, saved Review queue, or permitted approved record | Review |

### Data, activity, and settings routes

| Roadmap surface | Route | Entry | Return or next destination | Permission |
| --- | --- | --- | --- | --- |
| Approved invoice list | `W/data` | Data navigation or approved-record return | Invoice detail, Vendor directory, or Export request | Records |
| Approved invoice detail | `W/data/invoices/[invoiceId]` | Data, Vendor detail, or Review outcome | Originating list, Vendor detail, or authorized original | Records |
| Approved record correction | `W/data/invoices/[invoiceId]#correct` | Invoice detail action | Invoice detail and correction history | Correct and Records |
| Vendor directory | `W/data/vendors` | Data navigation | Vendor detail or invoice list | Records |
| Vendor detail | `W/data/vendors/[vendorId]` | Vendor directory or invoice detail | Originating list or linked invoice | Records |
| Vendor link management | `W/data/vendors/[vendorId]#manage-links` | Vendor detail action | Vendor detail and updated linked invoices | Manage vendors and Records |
| Export request | `W/data/exports#request` | Approved invoice list or Data and retention settings | Export history or originating list | Export and Records for records, Owner for workspace export |
| Export history and result | `W/data/exports` | Export confirmation or Data | Originating list and authorized download | Export within scope or Owner for workspace export |
| Activity | `W/activity` | Workspace navigation | Authorized linked task or Inbox | Member and permission for each event |
| Notifications | `W/activity/notifications` | Workspace notification entry | Authorized linked task or Notification preferences | Member and permission for each notice |
| Workspace settings overview | `W/settings` | Workspace navigation | Allowed settings section or workspace landing | Manage workspace or delegated settings access |
| Members and roles | `W/settings/members` | Workspace settings | Workspace settings or Invitations | Owner or Manage members |
| Invitations and resend | `W/settings/invitations` | Members and roles or First-use setup | Members and roles or First-use setup | Manage members or Owner |
| Ownership transfer | `W/settings/members#transfer` | Members and roles | Members and roles with transfer outcome | Owner |
| Audit log | `W/settings/audit` | Workspace settings | Audit event detail or Workspace settings | Audit |
| Audit event detail | `W/settings/audit/[eventId]` | Audit log | Audit log or authorized linked record | Audit and permission for linked records |
| Data and retention settings | `W/settings/data` | Workspace settings | Export request, Deletion request, or Workspace settings | Owner or delegated data-settings access |
| Deletion request and progress | `W/settings/data/requests/[requestId]` | Data and retention settings or request confirmation | Data and retention settings | Owner and request access |

### Plans, billing, and closure routes

| Roadmap surface | Route | Entry | Return or next destination | Permission |
| --- | --- | --- | --- | --- |
| Workspace plan and usage | `W/settings/plan` | Settings or usage-limit notice | Originating task, Workspace settings, or paid Checkout | Member for visible limits, Billing or Owner for plan actions |
| Checkout | `W/settings/plan/checkout` | Workspace plan and usage | Checkout return or Workspace plan | Billing, paid launch |
| Checkout return | `W/settings/plan/checkout/return` | Payment provider | Billing management or Workspace plan | Billing, paid launch |
| Billing management | `W/settings/billing` | Workspace settings or Checkout return | Billing history or Workspace plan | Billing, paid launch |
| Billing history | `W/settings/billing/invoices` | Billing management | Billing management or subscription invoice | Billing, paid launch |
| Workspace closure | `W/settings/close` | Workspace settings or Data and retention | Export, Workspace settings, or Closure status | Owner |
| Workspace closure status | `W/settings/close/status` | Closure confirmation | Workspace picker | Account with authorized closure request access |
| Personal account closure | `/account/close` | Account security | Account security or closure confirmation | Account and account closure eligibility |
| In-app help | `W/help` | Workspace navigation or task help | Originating task, public Help, or Service status | Member |

### Shared state surfaces

| State | Route or surface | Entry | Return or next destination | Permission |
| --- | --- | --- | --- | --- |
| First use | Parent page state | First sign-in or new workspace | Applicable setup or first task | Parent permission |
| Empty results | List state | Empty list or unmatched filters | Add item or clear filters | Parent permission |
| Loading | Parent page transient state | Initial load or refresh | Completed parent view or retry | Parent permission |
| Form validation | Form state | Invalid input or response | Affected field and resubmit | Parent permission |
| Saving or submitting | Action state | Form or confirmation submitted | Confirmation or recovery | Parent permission |
| Success and confirmation | Parent result state | Action completed | Result or next task | Parent permission |
| Partial failure and retry | Batch or list state | Mixed result | Retry eligible work or open completed item | Parent permission |
| Page or record unavailable | Requested route fallback | Stale or missing resource | Authorized landing or prior list | Access check on return |
| Denied or revoked access | Requested route fallback | Action denied or access removed | Workspace picker or authorized landing | Access check on return |
| Expired session | `/login` with safe return intent | Protected request requires sign-in | Verified authorized destination or Workspace picker | Public entry, then recheck permission |
| Unavailable service | Parent error surface | Service unavailable | Status page or retry parent view | Public status, protected retry |
| Degraded processing | Inbox, Batch details, or Document details | Processing delayed | Same item when service recovers | Parent permission |
| Offline recovery | Active parent view | Connection lost | Resume recoverable work on reconnect | Parent permission rechecked |
| Original unavailable | Evidence or record source state | Original delivery fails | Evidence panel or authorized retry | Source access |
| Download expired | Export result state | Download link expires | Request fresh authorized download | Export within scope |

## Later launch milestones and inventories

### M3.2. Public entry, accounts, and workspaces

- [ ] Build the public product pages, supported-format and limits information, plan information, help, service status, and approved privacy and terms pages. Connect sign-up, sign-in, and invite links to the appropriate destination.
- [ ] Build account registration, email verification, sign-in and sign-out, account recovery, profile, and safe return after session expiry. Give clear recovery paths for expired or used links and revoked access.
- [ ] Let customers create or join a workspace, invite their first teammate, choose among workspaces they belong to, and follow a short first-invoice setup. Provide an optional synthetic sample alongside real upload when the workspace is ready for customer data.
- [ ] Enforce workspace isolation at the API, database queries, private storage and downloads, queue jobs, duplicate detection, searches, caches, exports, and audit events. Scope customer actions to a verified membership and its permissions. Use provisioned accounts for local development.

**Exit check.** A new customer can register, verify access, create a workspace, and reach its inbox. An invitee can join with the intended role. Two test organizations can use identical invoice and vendor identifiers independently, with direct links and background jobs covered by isolation tests.

### M3.3. Inbox, upload, and review

- [x] Verify the local review desk with nearby queue links, fields grouped for attention, and keyboard navigation between fields and source evidence. Check desktop and 320px and 390px layouts. [Review workflow](product.md#workspace-ui) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- [ ] Build a durable inbox with server-side search, filters, sort, and pagination. Show accurate counts and separate actionable work from processing and resolved files. Provide a path to resume a batch after leaving the page and recover individual failures while keeping completed files available.
- [ ] Build a review workspace with next and previous navigation, clear missing and conflicting field states, original PDF or DOCX evidence, keyboard controls, and a usable narrow-screen layout. Define how edits survive navigation or session recovery. Let reviewers compare duplicate candidates in context and confirm distinct records or dismiss copies.
- [ ] Make approval results and errors explicit. Preserve one human approval and zero typing on routine invoices. Use server-side checks to keep approval and retry safe when reviewers act concurrently or a response is lost.

**Exit check.** A customer can upload a mixed-result batch, return later, resolve failed files, and approve or dismiss the remaining invoices. A reviewer can complete the routine and exception journeys using the keyboard and find older work beyond the current 100-result cap.

### M3.4. Data, collaboration, and administration

- [ ] Complete **Data** with invoice and vendor lists, shareable search and filters, sort, pagination, record details, source links, and approval and correction history. Define the permissioned process for correcting an approved record and managing vendor links. Add audited export for authorized records users.
- [ ] Add **Activity** and notifications for review work, processing failures, approvals, and workspace events. Link notices to the relevant task, preserve permissions on deep links, and let users control notification preferences.
- [ ] Build **Settings** for workspace profile, members, invitation status and resend, roles, access removal, and ownership transfer. Add permissioned audit views and flows for authorized data export, deletion requests, and workspace closure. Show the consequences and progress of destructive actions.

**Exit check.** A workspace owner can manage a team, and each role can complete its daily tasks. Users can trace a record to its original and history, find it beyond the first page, and export only data they are authorized to access. Revocation and deletion are tested across the UI and API.

### M3.5. Plans, billing, support, and customer lifecycle

- [ ] Implement the selected plans, trial or free access, and seat and document limits. Enforce entitlements on the server. Show current usage and the next action where the limit matters.
- [ ] For a paid launch, build checkout and the billing area for payment methods, subscription invoices, plan changes, failed payments, cancellation, and reactivation. Scope billing to the SaaS account and give billing actions their own permissions.
- [ ] Provide an accessible help entry point, setup and troubleshooting guides, support contact, and service status. Design service-outage, degraded-processing, and account-closure experiences, including what happens to access, exports, and document retention at each stage.

**Exit check.** A customer can understand their plan and recover from an account or usage issue. For a paid launch, test the full subscription lifecycle in a billing test environment and verify workspace access through payment failures and cancellation.

### M3.6. Customer preview and launch verification

- [ ] Verify private storage, encryption, worker isolation, sensitive-data handling, audit coverage, and cleanup. Test both workspace boundaries and role boundaries for browser journeys and direct API access.
- [ ] Document deployment and rollback, prove backup restoration, and monitor queue failures, processing delays, security events, and support requests. Assign incident, support, and extraction-quality owners.
- [ ] Rehearse the full journey with synthetic data on desktop, mobile, and keyboard. Verify each applicable [page and state](#launch-page-and-surface-inventory) and [component](#once-ui-and-app-component-inventory) in its customer journey. Cover multiple workspaces, account recovery, invitations, interrupted work, expired sessions, and the applicable billing lifecycle. Then run a limited customer preview under the approved data policies. [SaaS acceptance scenarios](product.md#saas-launch-acceptance-scenarios)
- [ ] Measure zero-typing rate, median active staff time, exception rate, and incorrect approved totals or currencies by input type. Review accessibility, support issues, and recovery results with the product owner before opening wider access.

**Exit check.** The product owner, technical lead, and accounts payable representative sign off on the customer journeys, measured invoice workflow, access and data controls, and recovery tests. Publish the customer-facing release with dated changelog notes.

### Launch page and surface inventory

Check each item when its live actions, permissions, and relevant states pass acceptance checks. Paths in this list identify existing local routes. Related surfaces can share a page or dialog. Record applicability for items marked **Paid launch** once the launch plan is decided.

#### Public site and help · M3.2 and M3.5

- [ ] **Public home.** Build the public entry and link to sign-up, sign-in, plans, and help. The current `/` redirects to `/documents`.
- [ ] **Product overview.** Explain upload, extraction, source evidence, review, and Data.
- [ ] **Supported formats and limits.** Explain accepted files, practical limits, and replacement guidance.
- [ ] **Plans and pricing.** Show included capacity, limits, and the available start or upgrade action.
- [ ] **Help center.** Organize setup, upload, review, and troubleshooting guides.
- [ ] **Help article.** Provide a readable article page with navigation back to the relevant guide or task.
- [ ] **Support contact.** Provide a contact path and a submission or handoff confirmation.
- [ ] **Service status.** Extend `/status` with customer-readable availability and processing health.
- [ ] **Incident details.** Show incident updates, impact, and the next available action.
- [ ] **Privacy.** Publish the approved policy and link it from public entry and account creation.
- [ ] **Terms.** Publish the approved terms and link them from public entry and account creation.

#### Account and onboarding · M3.2 and M3.4

- [ ] **Sign up.** Register an account and explain verification.
- [ ] **Email verification.** Handle success, expiration, repeat use, and resend.
- [ ] **Sign in.** Extend the `/login` entry with customer identity, clear errors, and a safe return path.
- [ ] **Account recovery request.** Let customers start the supported recovery process.
- [ ] **Account reset.** Show provider-supported reset, expired-link recovery, and return to sign-in.
- [ ] **Invitation acceptance.** Show the workspace and handle expired, revoked, used, or wrong-account invites.
- [ ] **Workspace picker.** List accessible workspaces and guide customers who need to create or join one.
- [ ] **Create workspace.** Set up the workspace and establish its initial owner.
- [ ] **First-use setup.** Offer a teammate invite and guide the customer to a first upload or an optional synthetic sample.
- [ ] **Personal profile.** Manage personal account details.
- [ ] **Account security.** Surface provider-supported security and recovery actions and sign-out.
- [ ] **Notification preferences.** Manage the available channels and event preferences.

#### Inbox, upload, and review · M3.3

- [ ] **Inbox.** Extend `/documents` with role-specific work, accurate counts, server-side search, filters, sort, and pagination.
- [ ] **Upload.** Extend `/documents/new` and the inbox uploader with per-file validation, limits, and batch submission.
- [ ] **Batch details and resume.** Restore per-file results and progress after departure or interruption.
- [ ] **Document details and recovery.** Extend `/documents/[id]` with progress, failure explanations, retry or replacement, and the approved record link.
- [ ] **Review queue.** Extend `/documents?status=needs_review` and restore filters and queue position when returning from a document.
- [ ] **Review editor.** Extend the reviewer view of `/documents/[id]` with suggestions, field errors, draft recovery, and next and previous navigation.
- [ ] **Original evidence panel.** Show the relevant PDF page or DOCX excerpt with access to the authorized original.
- [ ] **Duplicate comparison.** Compare authorized candidates and their sources before a reviewer confirms or dismisses a match.
- [ ] **Review outcome.** Show approval, dismissal, or a concurrent decision with the next applicable action.

#### Data, activity, and settings · M3.4

- [ ] **Approved invoice list.** Extend `/data` with shareable filters, sort, pagination, and authorized export.
- [ ] **Approved invoice detail.** Extend `/data/invoices/[id]` with confirmed fields, the vendor, the original, and approval and correction history.
- [ ] **Approved record correction.** Allow permitted amendments and preserve the record history.
- [ ] **Vendor directory.** Extend `/data/vendors` with search, filters, sort, and pagination.
- [ ] **Vendor detail.** Extend `/data/vendors/[id]` with navigable linked invoices.
- [ ] **Vendor link management.** Show the effect of permitted vendor or invoice-link changes and confirm the action.
- [ ] **Export request.** Show the authorized scope and confirm submission.
- [ ] **Export history and result.** Show pending, failed, completed, and expired exports and provide authorized downloads.
- [ ] **Activity.** Surface workspace events with permissioned links to the relevant work.
- [ ] **Notifications.** Show review tasks, file failures, and approvals with read state and a link to preferences.
- [ ] **Workspace settings overview.** Present available settings and editable workspace profile fields.
- [ ] **Members and roles.** Show workspace access, role changes, and revocation.
- [ ] **Invitations and resend.** Show invitation status and provide eligible invite and resend actions.
- [ ] **Ownership transfer.** Show eligibility, consequences, and confirmation.
- [ ] **Audit log.** List authorized events by actor, action, time, and outcome.
- [ ] **Audit event detail.** Show the authorized event and verify access on linked details.
- [ ] **Data and retention settings.** Show the applicable retention policy and authorized workspace export and deletion actions.
- [ ] **Deletion request and progress.** Confirm the scope and show the request status and outcome.

#### Plans, billing, and closure · M3.5

- [ ] **Workspace plan and usage.** Show the plan, trial or free access, seats and document usage, limits, and the next action at a limit.
- [ ] **Checkout.** Show the offer and payment handoff. **Paid launch.**
- [ ] **Checkout return.** Verify the result and show success, cancellation, or payment recovery. **Paid launch.**
- [ ] **Billing management.** Cover payment methods, plan changes, failed payment recovery, cancellation, and reactivation. **Paid launch.**
- [ ] **Billing history.** Provide access to subscription invoices for authorized users. **Paid launch.**
- [ ] **Workspace closure.** Show access and retention effects, offer authorized export, and confirm the request.
- [ ] **Workspace closure status.** Show request progress and the final outcome.
- [ ] **Personal account closure.** Explain the effect on memberships and ownership and confirm the permitted closure request.
- [ ] **In-app help.** Link the current task to guides, support, and service status without exposing document contents.

#### Shared page states · M3.1 and M3.6

- [ ] **First use.** Show the next action on each applicable new-account or empty-workspace screen.
- [ ] **Empty results.** Distinguish an empty workspace from a search with no matches and provide a relevant action.
- [ ] **Loading.** Identify the part of the page that is waiting for data.
- [ ] **Form validation.** Preserve entered values, show errors, and guide focus to the next correction.
- [ ] **Saving or submitting.** Show pending actions and prevent unintended repeat submissions.
- [ ] **Success and confirmation.** State the outcome and where to find the result.
- [ ] **Partial failure and retry.** Preserve completed work and provide recovery for the affected items.
- [ ] **Page or record unavailable.** Provide a fallback for a missing resource or stale link.
- [ ] **Denied or revoked access.** Explain the next authorized step.
- [ ] **Expired session.** Reauthenticate and return users to the permitted destination.
- [ ] **Unavailable service.** Show the relevant status and retry path.
- [ ] **Degraded processing.** Explain delays and show how to resume when processing recovers.
- [ ] **Offline recovery.** Communicate connection loss and preserve recoverable work.
- [ ] **Original unavailable.** Explain the source error and the permitted recovery path.
- [ ] **Download expired.** Offer the appropriate authorized request or refresh action.

### Once UI and app component inventory

Use the listed Once UI Core primitives directly or extend an existing app component where it fits. Build shared components alongside their first real screen. Check a component when its applicable states, keyboard and focus behavior, and small-screen layout pass. Keep access to records, originals, and plans enforced by the server. Use visible text and open marks for document status and underlined inbox filters with plain counts. [Once UI component documentation](https://docs.once-ui.com/basics/components) · [Workspace UI guidance](product.md#workspace-ui)

#### Layout and navigation

Once UI primitives include `Row`, `Column`, `Grid`, `Heading`, `Text`, `Nav`, `NavItem`, `SmartLink`, `Breadcrumbs`, `Drawer`, and `Tabs` for in-page views.

- [ ] **Public header and navigation.**
- [ ] **Public footer and policy links.**
- [ ] **Workspace shell with shared page layout.**
- [ ] **Role-aware workspace navigation.**
- [ ] **Responsive navigation drawer.**
- [ ] **Breadcrumb trail for nested screens.**
- [ ] **Account menu with sign-out.**
- [ ] **Workspace switcher with active workspace context.**
- [ ] **Settings subnavigation.**
- [ ] **Data navigation for invoices and vendors.**

#### Actions and overlays

Once UI primitives include `Button`, `IconButton`, `Dropdown`, `Dialog`, and `Drawer`.

- [ ] **Row-action menu.**
- [ ] **Permission-aware action group with pending and disabled reasons.**
- [ ] **Confirmation dialog with focus restoration.**

#### Forms and filters

Once UI primitives include `Form`, `Field`, `Input`, `Select`, `Textarea`, `Checkbox`, `Switch`, `RadioGroup`, `DateInput`, and `FormErrorSummary`.

- [ ] **Shared form field with label, hint, and validation.**
- [ ] **Account form layout for identity and recovery screens.**
- [ ] **Settings form sections.**
- [ ] **Search input and clear action.**
- [ ] **Filter controls with apply and reset.**
- [ ] **Underlined inbox status filters with plain counts.**
- [ ] **Date range control.**
- [ ] **Form error summary with links to affected fields.**

#### Records and activity

Once UI primitives include `Table`, `Pagination`, `List`, and `Timeline`.

- [ ] **Document list row.**
- [ ] **Approved invoice table.**
- [ ] **Vendor list row.**
- [ ] **Server-driven pagination.**
- [ ] **Server-driven sort controls.**
- [ ] **Activity entry with an authorized destination.**
- [ ] **Notification entry with read state and an authorized destination.**
- [ ] **Audit event entry.**
- [ ] **Membership row.**
- [ ] **Invitation row with current state and allowed actions.**
- [ ] **Export history row.**

#### Feedback and progress

Once UI primitives include `Feedback`, `EmptyState`, `Skeleton`, `Spinner`, `Toast`, `ProgressBar`, and `VisuallyHidden`.

- [ ] **`DocumentStatus` with inline text and the existing open marks.**
- [ ] **Loading and pending indicators.**
- [ ] **Empty state with a relevant action.**
- [ ] **Inline error notice with retry where applicable.**
- [ ] **Page error and access fallback.**
- [ ] **Save and success feedback.**
- [ ] **Usage and limit indicator with visible text.**

#### Public and onboarding

Once UI primitives include `Heading`, `Text`, `Button`, `Accordion`, `Form`, and `Feedback`.

- [ ] **Product introduction.**
- [ ] **Plan summary.**
- [ ] **Help index.**
- [ ] **Help article layout.**
- [ ] **Incident list with current and resolved states.**
- [ ] **Support contact form or handoff panel.**
- [ ] **Invitation acceptance state panel.**
- [ ] **First-upload guidance with an optional synthetic sample.**
- [ ] **Verification message template.**
- [ ] **Account recovery message template.**
- [ ] **Workspace invitation message template.**

#### Document intake

Once UI primitives include `Button`, `List`, `Feedback`, and `ProgressBar`. Keep a native file input for unchanged PDF and DOCX originals. [Once UI image upload scope](https://docs.once-ui.com/modules/mediaUpload)

- [ ] **`InvoiceUpload` picker and keyboard-accessible drop area.**
- [ ] **Selected file row with file-level validation.**
- [ ] **Per-file progress and result.**
- [ ] **Retry action for eligible files.**
- [ ] **Replacement upload action.**
- [ ] **Batch summary with resume and open-document actions.**

#### Evidence and review

Once UI primitives include `SplitView`, `Form`, `Field`, `Dialog`, and `Button`.

- [ ] **Responsive review layout.**
- [ ] **Invoice review form with suggestion and validation states.**
- [ ] **PDF preview with page navigation.**
- [ ] **DOCX evidence excerpts.**
- [ ] **Evidence locator linking a field to its source.**
- [ ] **Previous and next review controls.**
- [ ] **Draft status and recovery controls.**
- [ ] **Duplicate comparison panel.**
- [ ] **Approval and dismissal outcome feedback.**

#### Record integrity and customer lifecycle

Once UI primitives include `Table`, `Timeline`, `Dialog`, `Select`, and `Feedback`.

- [ ] **Approved record summary with vendor and source links.**
- [ ] **Approval and correction history.**
- [ ] **Approved record correction form.**
- [ ] **Vendor link change confirmation.**
- [ ] **Export scope selector.**
- [ ] **Export delivery and expired-download controls.**
- [ ] **Role and permission editor.**
- [ ] **Ownership transfer control.**
- [ ] **Plan and usage summary with the next action at a limit.**
- [ ] **Checkout handoff.** **Paid launch.**
- [ ] **Checkout outcome and recovery controls.** **Paid launch.**
- [ ] **Billing action controls.** **Paid launch.**
- [ ] **Subscription invoice history list.** **Paid launch.**
- [ ] **Closure or deletion confirmation.**
- [ ] **Closure or deletion progress and outcome.**
