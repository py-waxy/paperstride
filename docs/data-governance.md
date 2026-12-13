# Data governance

Use synthetic invoices for development and design examples. The first SaaS release serves customer organizations in isolated workspaces. Resolve the decisions below before loading real invoices, including real invoices used for evaluation.

## Access and processing

| Role | Access needed |
| --- | --- |
| Submitter | Upload invoices and see the status of their own submissions. |
| Reviewer | Open assigned or authorized submissions and originals, correct suggestions, and approve or dismiss invoices. |
| Records user | Search authorized approved invoices and open their originals. |
| Extraction maintainer | Use approved training and evaluation examples and see aggregate results. Access to originals requires separate authorization. |
| Administrator | Provision access and investigate audit events. Business access to invoice contents follows the same explicit permissions as other roles. |
| Workspace owner | Manage ownership, memberships, workspace settings, and permitted account lifecycle actions. Assign billing permissions according to the launch model. |

Apply verified workspace membership and action permissions on the server to records, search, source file delivery, exports, and audits. Duplicate notices follow the same workspace and access rules as invoice search. Keep originals, extracted text, OCR copies, corrections, and evaluation data in private storage with encryption in transit and at rest. Give background workers access only to the workspace data they process. Keep document contents and extracted fields out of logs and telemetry. Control access to audit records and keep them limited to the workspace, actor, action, time, record ID, and outcome where possible.

Audit uploads, source-file access, approvals, duplicate decisions, correction history, exports of records or learning data, access changes, and deletion. Keep field values and corrections in access-controlled records. Keep OCR intermediates for the duration of processing and clean them up when the job finishes or fails.

## Retention and deletion

Set retention by data type for originals, approved records, processing artifacts, correction history, evaluation datasets, audit events, and backups. When deletion is authorized, follow links from the source to derived records and learning examples. Remove affected examples from future datasets and invalidate snapshots that are still in use. Review affected model or rule versions using the approved removal policy and document whether to retire or rebuild them. Handle backup expiry and restored copies under the same deletion procedure. Keep only the audit information that the approved policy permits.

## Decisions before real data

| Decision | Owner role | Due |
| --- | --- | --- |
| Hosting, storage location, isolation of file-processing workers, and workspace isolation | Technical lead with security review | Before provisioning the real-data customer preview |
| Permission to use external OCR or extraction providers, including permitted inputs and data handling | Data owner with security review | Before any real document content is sent to a provider |
| Workspace ownership, access assignments, reviewer scope, source-file access, and support access | Product owner with the customer’s accounts payable owner and security review | Before granting customer access |
| Retention periods, deletion procedure, backups, and treatment of trained versions | Data owner | Before any real invoices are ingested |
| Permission to reuse corrections or documents for evaluation and training | Data owner | Before creating the first real-data dataset |
| Approved intake mailbox or folder and the connector's read scope | Accounts payable owner with security review | Before connecting a live intake source |
| Policy, audit sampling, and stop criteria for automatic record acceptance | Accounts payable owner | Before enabling automatic acceptance |

See [architecture](architecture.md) for where data is processed and [learning and evaluation](learning-and-evaluation.md) for dataset handling.
