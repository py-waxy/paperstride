# Development lessons

Record consequential or recurring issues after verifying their cause. Link each entry to a safeguard and capture an owner for follow-up work.

## Entry template

- **Date and title**
- **What happened**
- **Verified cause**
- **Safeguard and link to the change**
- **Verification and follow-up owner**

## 2026-12-20 · Keep workspace menu focus on the page after close

- The narrow browser check opened the workspace menu and chose Inbox with the keyboard. The drawer closed, but `main` never stayed focused, so CI failed on `toBeFocused`.
- Choosing a destination focused the page, then Base UI restored focus after the close animation. Clearing the destination flag in the close-complete callback let that later restore send focus back to Menu. Returning `main` from `finalFocus` also missed, because `main` has `tabIndex={-1}` and Base UI then focused the first tabbable control inside the page.
- Keep the destination flag set until the menu opens again, skip Base UI focus restore after a destination choice, and focus `main` when the close animation finishes. Escape still returns focus to Menu. [Workspace shell](../frontend/features/workspace/shell.tsx) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)
- The Chrome suite passed against a fresh synthetic stack, including the keyboard Inbox choice at 320 px. Follow-up owner: none.

## 2026-12-06 · Verify shared theme components in the production build

- Paperstride’s first branded build failed while prerendering sign-in. The pinned Once UI `Logo` calls the toast hook with any props. The app now supplies its required provider inside the existing layout adapter. [Root layout](../frontend/app/layout.tsx)
- A single light background value on the root theme also applied inside the dark workspace. Define both light and dark surfaces in the shared theme. The Inbox browser check asserts the dark background while the root remains light. [Theme tokens](../frontend/app/globals.css) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)

## 2026-12-06 · Wait for sign-in before opening review links in tests

- The mixed-batch browser check submitted the reviewer’s credentials and immediately opened a review URL. The test could navigate while the sign-in request was still in progress, so the review fields sometimes failed to appear.
- The sign-in helper now waits for the role’s landing page before tests navigate again. All six Chrome workflows passed against a fresh synthetic database. [Browser checks](../frontend/tests/invoice-workflow.spec.ts)

## 2026-12-06 · Verify Fast Refresh at the loopback URL

- Compose synced frontend changes, but the browser stayed on the old page. Next.js blocked the Fast Refresh WebSocket from `127.0.0.1` because the server listens on `0.0.0.0` in the container.
- Allow `127.0.0.1` for Next.js development resources and check the browser when changing the dev setup. Chrome showed the edited heading while preserving the mounted page and frontend container. [Next.js configuration](../frontend/next.config.ts) · [Development verification](../CONTRIBUTING.md#verify-a-change)

## 2026-12-06 · Verify the dashboard at the default local URL

- The local Inbox still showed the top navigation and lacked overview cards after dashboard work. The source also kept workspace navigation in the header, so a rebuild alone would only restore the cards.
- The verification used an isolated frontend while the default Compose frontend kept serving an older image. The earlier browser checks covered the cards and routes but did not assert where the workspace navigation appeared.
- Rebuild the default frontend for user-facing local UI changes and check the actual route after sign-in. The browser regression now checks that navigation sits beside the Inbox on desktop and above it at 320 px. Chrome verified the sidebar, overview cards, and keyboard navigation at the default URL. [Local rebuild instructions](../CONTRIBUTING.md#run-the-local-stack) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)

## 2026-12-06 · Keep date labels clear when a field is empty

- An empty date filter drew its label over Chrome’s native date-format hint. Once UI leaves an unfocused label centered until the field has a value or a placeholder.
- Use the shared workspace input to float date labels in Review and Data. The Chrome workflow checks that an empty date filter positions its label above the field’s midpoint. Synthetic desktop and mobile captures confirmed readability. [Workspace input](../frontend/components/workspace.tsx) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)

## 2026-11-25 · Next.js lint dependency compatibility

- Installing ESLint 10 with the Next.js preset produced peer dependency warnings. The preset's import, accessibility, and React plugins declare support through ESLint 9.
- Use the standalone Next.js, TypeScript, and React Hooks rules with ESLint 10. Verify the pairing with a clean `npm ci` and `npm run lint`. The technical lead can revisit the bundled preset when its plugins support the newer major version. [Frontend manifest](../frontend/package.json) · [Next.js ESLint documentation](https://nextjs.org/docs/app/api-reference/config/eslint)

## 2026-11-28 · PDF viewer dependency audit

- The initial PDF.js package triggered an advisory during the image build. Upgrade the renderer and its local worker together, review the audit result, and run the browser evidence test before marking the viewer ready. The frontend build copies the worker directly from the locked package. [Advisory](https://github.com/advisories/GHSA-hq66-cqwq-w95j) · [Worker build step](../frontend/scripts/copy-pdf-worker.mjs) · [Browser test](../frontend/tests/invoice-workflow.spec.ts)

## 2026-11-28 · Origin checks in integration tests

- The API correctly rejected requests when the sandbox test stack used port 3002 and test clients supplied port 3000. Read the allowed origin from the app’s test settings and use a separate invalid origin to verify rejection. [PostgreSQL integration tests](../backend/tests/test_postgres.py)

## 2026-11-28 · OCR imports changed native PDF text

- Importing OCRmyPDF in the extraction process caused the digital invoice fixture to return character IDs for Helvetica. A clean-process comparison confirmed that OCRmyPDF replaced pdfminer's simple-font initializer at import time. Invoke OCRmyPDF in a subprocess and verify digital, scanned, and mixed fixtures in the same extraction suite. [OCR subprocess](../backend/src/invoice_app/ocr.py) · [Extraction checks](../backend/tests/test_extraction_formats.py)

## 2026-11-28 · Multipart overhead counted toward the proxy limit

- Next.js applies its default 10 MiB cap to the entire proxied body, including multipart framing. Give the proxy and API enough room for framing while enforcing the file limit after parsing. A Chrome acceptance test sends a synthetic PDF of exactly 10 MiB through the same-origin upload. [Next.js configuration](../frontend/next.config.ts) · [Browser checks](../frontend/tests/invoice-workflow.spec.ts)

## 2026-11-28 · Wait for the destination before selecting files in tests

- A browser test selected the inbox picker while the dedicated upload page was opening. The Playwright trace showed that both screens use the same labeled picker and the route still displayed the inbox at file selection. Wait for the upload page heading after clicking its link, and scope the inbox workflow to its upload panel. The Chrome suite exercises both entry points. [Browser checks](../frontend/tests/invoice-workflow.spec.ts)

## 2026-11-29 · Embedded graphics can trigger an OCR memory kill

- A PDF with selectable text reached the worker and received a generic retryable processing failure. The extractor sent its page to OCR because the page contained an embedded image. An isolated, network-disabled reproduction recorded an OCR exit status of `-9` and one kernel out-of-memory kill under the worker's 1 GiB limit. [Page-selection rule](../backend/src/invoice_app/extraction/invoice.py) · [OCR subprocess](../backend/src/invoice_app/extraction/ocr.py)
- Bound the page raster before allocation and provide a replacement message if OCR is forcibly stopped. The synthetic dense-graphic regression passed under the 1 GiB worker limit with the original and native evidence intact. [Raster limits](../backend/src/invoice_app/extraction/rasterizer.py) · [Synthetic regression](../backend/tests/test_extraction_formats.py)

## 2026-11-29 · Readable invoice produced blank suggestions

- The original had selectable text. The parser expected colon-separated labels and ISO dates, and the issuer appeared alongside the Bill to label. Verify the field rules against synthetic examples with the same structure and keep invoice total separate from the outstanding balance.
- The regression verifies all six fields when the document provides an explicit currency code. With only a dollar symbol the currency remains for review. Existing unapproved documents can be re-extracted without a second upload. [Extraction cases](../backend/tests/test_extraction_formats.py) · [Retry integration](../backend/tests/test_postgres.py)

## 2026-11-29 · A damaged text character stranded a processing job

- A PDF text reader emitted a null character for a visible glyph. PostgreSQL rejected the result when storing suggestions as JSONB, leaving the document in Processing after the queue job failed.
- Use a second text reader when a matched field contains an unreadable glyph. Accept a recovered value only if the same field label and the readable characters agree. Keep unresolved values in review and convert a result persistence error into a retryable failure. Synthetic cases cover a recovered separator, an unresolved separator, and PostgreSQL rejecting the suggestions. [Extraction cases](../backend/tests/test_extraction_formats.py) · [Worker integration](../backend/tests/test_postgres.py)
