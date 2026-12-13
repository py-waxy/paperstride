# Learning and evaluation

The app improves through reviewer-confirmed values. Begin with template or field rules and keep each release versioned. Use the same evaluation and human approval process for a rule update and a trained model.

## From corrections to examples

1. Record the original suggestion, source reference when available, approved value, reviewer, and extractor version. Capture confirmed values as well as corrections so the dataset includes examples the current extractor got right.
2. Include approved examples only where the [data owner permits reuse](data-governance.md#decisions-before-real-data). Exclude duplicate dismissals, unreadable sources, and unresolved values. Distinguish an optional due date confirmed absent from a due date the extractor missed.
3. Group reuploads, alternate formats, and copies of the same invoice together. Keep each group wholly in development or wholly in held-out evaluation. Version the split and keep the held-out examples out of template tuning and model fitting. Include digital PDFs, scanned PDFs, and DOCX, with unfamiliar layouts represented.

## Candidate evaluation and release

Use the current extraction rules as the baseline. Run the baseline and candidate on the same versioned held-out set. Report exact match after normalization, missing values where a field is present, and suggestions for optional fields confirmed absent. Show results by field and input type, with totals and currency called out. Track the customer preview’s reviewer correction rate as the share of suggestions changed plus present fields added by reviewers, divided by reviewed field instances where a value was suggested or present. Report example counts alongside rates.

Measure the share of approved invoices that required zero typing, median active staff time per invoice, and the share routed for a field correction, duplicate decision, or replacement. Track arrival channel and format in aggregate to see where automatic intake or better extraction would remove the most work. Include time spent on failures and corrections when comparing candidates. Track wrong approved totals and currencies separately so a faster workflow cannot hide a decline in accuracy.

Consider `scikit-learn` if labeled examples are sufficient to test whether a lightweight model can improve candidate ranking. Use its grouped splitting tools if needed, with a fixed seed and a versioned split manifest. Compare the model to the rules baseline through the same extraction interface. [Grouped splitting documentation](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.GroupShuffleSplit.html)

The technical lead and accounts payable owner set minimum evaluation coverage and numeric release thresholds after the baseline and before promoting the first candidate. The technical lead records the dataset and extractor versions, results, and changes. The accounts payable owner approves promotion only after the candidate meets the agreed thresholds and review requirements. Monitor correction rates and critical errors after release. The technical lead can restore the last approved extractor for future runs and record the rollback. Prior approved invoice values are preserved in their records.

Before considering automatic acceptance, run the proposed routing rules alongside human review and measure how many invoices would have been accepted with a wrong required field, overall and by input type. Set the allowed error rate and minimum sample size with the accounts payable owner. Require complete, source-backed fields and passing validation. Keep duplicates, conflicting evidence, and unproven layouts in review. If enabled later, audit a sample of automatically accepted records and route all invoices back to human review if the error limit is exceeded.

## Custom document types

Keep a held-out set of at least 60 synthetic documents with representation from Accounting, Guidelines, and Brand workspaces. Record each file’s type version, expected typed values, and source locations. Include missing fields, conflicting values, scanned PDFs, DOCX tables, and unfamiliar layouts. Keep alternate copies of the same document in the same split.

Compare the default label rules and the optional local model on the same documents. Count a suggestion as correct only when its normalized value matches the expected value and the supplied excerpt supports it. Before starting a customer pilot, require at least 95% suggestion precision, at least 75% recall, zero accepted invalid evidence references, and passing invoice regressions. For the pilot, compare active staff time against manual entry on at least 30 representative documents, with a target of 25% less time. Report corrections by field and format. Keep one human verification per document.

## Example

A synthetic scanned invoice shows a subtotal of `100.00 USD` and a grand total of `125.40 USD`. The active rules suggest `100.00`. The reviewer checks the PDF, enters `125.40`, and approves the invoice. The correction records both values and the extractor version. If the invoice is assigned to development, use it to refine how the rules locate the grand total. Evaluate the candidate on other invoice groups in the held-out set and record the approval decision before rollout.
