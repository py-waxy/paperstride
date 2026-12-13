# Paperstride

Paperstride is how an organization turns documents into verified records. These terms name the product, not the screens or libraries that implement it.

## Language

**Organization**:
The group that owns private **Workspaces** and the accounts that can enter them.
_Avoid_: Tenant, company, account

**Owner**:
An account that can create **Workspaces** in an **Organization** and can invite or remove its members.
_Avoid_: Admin, manager

**Workspace**:
A private collection of document types, submissions, and verified records for one team inside an **Organization**. Accounting, General Guidelines, and Brand Documents are workspaces.
_Avoid_: App, project, folder

**Accounting**:
A **Workspace** with invoice rules, duplicate review, and an invoice and vendor directory.
_Avoid_: Invoice app, separate product

**Inbox**:
A **Workspace**'s submissions, including files that are still processing, waiting for review, failed, verified, or dismissed.
_Avoid_: Review queue, dashboard

**Submission**:
A file uploaded into a **Workspace**. It becomes a **Record** when it is verified. A dismissed duplicate stays a submission.
_Avoid_: Upload, document

**Record**:
A verified **Submission** in a **Workspace**. It stays tied to its original and its review history.
_Avoid_: Approval, file

**Records**:
The searchable set of **Records** in a **Workspace**.
_Avoid_: Data, archive

**Data**:
The invoice and vendor directory inside an **Accounting** workspace. A verified invoice is still a **Record**.
_Avoid_: Data workspace, second workspace

**Upload**:
The grant to add **Submissions** to a **Workspace**.
_Avoid_: Submitter

**Verify**:
The grant to check a **Submission** and make it a **Record**.
_Avoid_: Reviewer, approver

**Records access**:
The grant to search and open **Records**. In an **Accounting** workspace it includes **Data**.
_Avoid_: Records user

**Manage types**:
The grant to publish and archive custom document types in a **Workspace**.
_Avoid_: Administrator
