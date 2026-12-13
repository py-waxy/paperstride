import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const fixture = (filename: string) => resolve("../backend/tests/fixtures", filename);
const pdf = fixture("invoice-0042.pdf");

const testPassword = "invoice-browser-test-password";

async function signIn(page: Page, role: "reviewer" | "submitter" | "records" = "reviewer") {
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email address").fill(`${role}@invoice.test`);
  await page.getByLabel("Password", { exact: true }).fill(testPassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
  await expect(page).toHaveURL(/\/workspaces$/);
  await page.goto(role === "records" ? "/data" : "/documents");
  await expect(page).toHaveURL(/\/w\/[^/]+/);
}

async function openUploadPage(page: Page) {
  await page.getByRole("link", { name: "Upload invoice" }).click();
  await expect(page.getByRole("heading", { name: "Upload documents", exact: true })).toBeVisible();
}

function workspacePaths(documentPath: string) {
  const match = documentPath.match(/^\/w\/([^/]+)\/documents\/([^/]+)$/);
  if (!match) throw new Error(`Expected a workspace document path, got ${documentPath}`);
  const [, workspaceId, documentId] = match;
  return {
    workspaceId,
    documentId,
    sourcePath: `/api/workspaces/${workspaceId}/documents/${documentId}/source`,
    documentApiPath: `/api/workspaces/${workspaceId}/documents/${documentId}`,
    invoicePath: `/w/${workspaceId}/data/invoices/${documentId}`,
  };
}

test("shares the Paperstride identity across sign-in and service status", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await expect(page).toHaveTitle("Paperstride");
  await expect(page.getByRole("main").getByText("Paperstride", { exact: true })).toBeVisible();
  await expect(page.locator(".sign-in-page")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".sign-in-page")).toHaveCSS("background-color", "rgb(16, 17, 19)");
  const preview = page.getByRole("complementary", { name: "Upload the document. Skip the typing." });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveCSS("background-image", /radial-gradient/);
  await expect(preview).toContainText("PDFs and Word documents");
  const example = preview.getByRole("figure", { name: /Field extraction example/ });
  await expect(example.getByText("Needs review", { exact: true })).toBeVisible();
  await expect(example.getByRole("region", { name: "Original PDF" })).toContainText("125.40 USD");
  const fields = example.getByRole("region", { name: "Prefilled fields" });
  await expect(fields).toContainText("INV-0042");
  await expect(fields).toContainText("125.40 USD");
  await expect(fields.getByText("Source: page 1")).toBeVisible();

  await page.setViewportSize({ width: 320, height: 740 });
  await expect(preview).toBeHidden();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByText("Need access? Contact your workspace administrator.")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const favicon = await page.locator('link[rel="icon"]').getAttribute("href");
  expect(favicon && (await page.request.get(favicon)).ok()).toBe(true);

  let available = false;
  await page.route("**/api/health", route => route.fulfill(available ? { json: { status: "ok" } } : { status: 503 }));
  const statusLink = page.getByRole("link", { name: "Service status" });
  await statusLink.press("Enter");
  await expect(page).toHaveURL(/\/status$/);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const main = page.getByRole("main");
  await expect(main.getByText("Paperstride")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Service status" })).toBeVisible();
  await expect(main.getByRole("alert")).toContainText("Services are unavailable");
  available = true;
  const retry = main.getByRole("button", { name: "Check again" });
  await retry.press("Enter");
  await expect(main.getByRole("status")).toContainText("Services are ready");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("keeps the workspace dark across loading, error, and empty inbox states", async ({ page }) => {
  const workspaceId = "11111111-1111-1111-1111-111111111111";
  const workspace = {
    id: workspaceId,
    name: "Accounting",
    organization_id: "22222222-2222-2222-2222-222222222222",
    organization_name: "Development",
    permissions: { can_submit: true, can_review: true, can_read_records: true, can_manage: false },
    can_manage_members: false,
    account_id: "33333333-3333-3333-3333-333333333333",
  };
  await page.route(`**/api/workspaces/${workspaceId}`, route => route.fulfill({ json: workspace }));
  await page.route(`**/api/workspaces/${workspaceId}/types`, route => route.fulfill({ json: [{ id: "type", version_id: "v1", version: 1, name: "Invoice", kind: "invoice", archived: false, fields: [] }] }));
  await page.route(`**/api/workspaces/${workspaceId}/invoices**`, route => route.fulfill({ json: [] }));
  let finishLoading!: () => void;
  const releaseResponse = new Promise<void>(resolve => { finishLoading = resolve; });
  let requests = 0;
  await page.route(`**/api/workspaces/${workspaceId}/documents**`, async route => {
    requests += 1;
    if (requests === 1) {
      await releaseResponse;
      await route.fulfill({ status: 503, json: { detail: "Queue unavailable" } });
    } else {
      await route.fulfill({ json: [] });
    }
  });

  await page.goto(`/w/${workspaceId}`);
  const scope = page.locator(".signed-in-workspace");
  const queue = page.getByRole("region", { name: "Recent documents" });
  try {
    await expect(scope).toHaveAttribute("data-theme", "dark");
    await expect(scope).toHaveCSS("background-color", "rgb(16, 17, 19)");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(queue.getByRole("status")).toHaveText("Loading documents…");
    await expect(page.getByRole("region", { name: "Inbox overview" })).toHaveAttribute("aria-busy", "true");
  } finally {
    finishLoading();
  }
  await expect(queue.getByRole("alert")).toContainText("Queue unavailable");
  await queue.getByRole("button", { name: "Try again" }).press("Enter");
  await expect(queue.getByText("Upload an invoice to get started.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ready for review 0" })).toBeVisible();
  const skip = page.getByRole("link", { name: "Skip to workspace content" });
  await skip.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});

test("approves a digital invoice with zero typing and dismisses a cross-format duplicate", async ({ page, browser, baseURL }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email address").fill("reviewer@invoice.test");
  await page.getByLabel("Password", { exact: true }).fill("incorrect");
  await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("The email or password is incorrect.");
  await signIn(page);
  const inboxHeading = page.getByRole("heading", { name: "Document inbox" });
  const workspaceNavigation = page.getByRole("navigation", { name: "Workspace" });
  await expect(inboxHeading).toBeVisible();
  const header = page.getByRole("banner");
  await expect(header.getByRole("button", { name: "Sign out" })).toBeVisible();
  const sidebar = page.getByRole("complementary", { name: "Workspace" });
  await expect(sidebar.getByRole("link", { name: "Paperstride", exact: true })).toBeVisible();
  await expect(sidebar.getByText("Development", { exact: true })).toBeVisible();
  await expect(workspaceNavigation.getByRole("link", { name: "Inbox", exact: true })).toHaveAttribute("aria-current", "page");
  await expect.poll(async () => {
    const [navigation, heading] = await Promise.all([workspaceNavigation.boundingBox(), inboxHeading.boundingBox()]);
    return Boolean(navigation && heading && navigation.x + navigation.width <= heading.x);
  }).toBe(true);
  await openUploadPage(page);
  const picker = page.getByLabel("Choose invoice files");
  await picker.focus();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), picker.press("Space")]);
  await chooser.setFiles(pdf);
  await page.getByRole("button", { name: "Upload document" }).press("Enter");

  const total = page.getByLabel("Grand total", { exact: true });
  await expect(total).toHaveValue("125.40");
  await expect(page.getByLabel("Invoice number", { exact: true })).toHaveValue("INV-0042");
  const documentPath = new URL(page.url()).pathname;
  const { sourcePath, documentApiPath, invoicePath } = workspacePaths(documentPath);

  const guest = await browser.newContext({ baseURL });
  try {
    expect((await guest.request.get(documentApiPath)).status()).toBe(401);
    expect((await guest.request.get(sourcePath)).status()).toBe(401);
    const guestPage = await guest.newPage();
    await guestPage.goto("/login");
    await signIn(guestPage, "records");
    await expect(guestPage.getByRole("heading", { name: "Approved invoices" })).toBeVisible();
    expect((await guest.request.get(documentApiPath)).status()).toBe(404);
    expect((await guest.request.get(sourcePath)).status()).toBe(404);
  } finally {
    await guest.close();
  }

  await page.setViewportSize({ width: 390, height: 740 });
  const evidenceButton = page.getByRole("button", { name: "View grand total evidence" });
  await evidenceButton.press("Enter");
  const evidence = page.getByRole("region", { name: "Grand total source evidence" });
  await expect(evidence).toBeFocused();
  await expect(page.getByText("Page 1 evidence")).toBeVisible();
  await expect(page.getByText("Page 1 evidence")).toBeInViewport();
  await expect(page.getByRole("img", { name: "Evidence highlighted on this page" })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ forcedColors: "active" });
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await expect(workspaceNavigation).toBeHidden();
  await menu.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Workspace menu" });
  await expect(drawer).toBeVisible();
  for (const label of ["Inbox", "Records", "Data"]) {
    const navLabel = drawer.getByText(label, { exact: true });
    await expect.poll(() => navLabel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await evidence.getByRole("button", { name: "Back to grand total" }).press("Enter");
  await expect(evidenceButton).toBeFocused();
  await page.emulateMedia({ forcedColors: "none" });
  await page.getByRole("button", { name: "Approve invoice" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Approved record" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(invoicePath);
  await expect(page.getByRole("link", { name: "Open original" })).toHaveAttribute("href", sourcePath);
  expect((await page.request.get(sourcePath)).headers()["content-type"]).toBe("application/pdf");

  await page.getByRole("link", { name: "Example Supply Co.", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Example Supply Co.", exact: true })).toBeVisible();
  await expect(page.locator(`a[href="${invoicePath}"]`)).toHaveText("INV-0042");
  await page.getByRole("link", { name: "Back to vendors" }).click();
  await page.getByLabel("Vendor name").fill("example supply");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("link", { name: "Example Supply Co.", exact: true })).toHaveCount(1);
  await page.getByRole("link", { name: "Example Supply Co.", exact: true }).click();
  await page.locator(`a[href="${invoicePath}"]`).click();

  await page.getByRole("link", { name: "Back to approved invoices" }).click();
  const fromDate = page.getByLabel("From date");
  await expect(fromDate).toHaveValue("");
  await expect.poll(() => fromDate.evaluate((input: HTMLInputElement) => {
    const label = input.labels?.[0];
    const bounds = input.getBoundingClientRect();
    return label != null && label.getBoundingClientRect().bottom < bounds.top + bounds.height / 2;
  })).toBe(true);
  await page.getByLabel("Invoice number").fill("INV-0042");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/invoice_number=INV-0042/);
  await page.goto("/invoices?invoice_number=INV-0042");
  await expect(page).toHaveURL(/\/w\/[^/]+\/data\?invoice_number=INV-0042$/);
  const result = page.locator(`a[href="${invoicePath}"]`);
  await expect(result).toHaveText("INV-0042");
  await expect(result.locator("../..")).toContainText("125.40 USD");

  await page.goto("/documents/new");
  await expect(page).toHaveURL(/\/w\/[^/]+\/upload$/);
  await page.getByLabel("Choose invoice files").setInputFiles(fixture("duplicate-0042.docx"));
  await page.getByRole("button", { name: "Upload document" }).click();
  await expect(page.getByRole("heading", { name: "Possible duplicate" })).toBeVisible();
  await expect(page.getByText("Same vendor and invoice number")).toBeVisible();
  await expect(page.getByRole("link", { name: "invoice-0042.pdf" })).toHaveAttribute("href", invoicePath);
  await page.getByRole("button", { name: "Dismiss as duplicate" }).click();
  await expect(page.getByText("Dismissed as duplicate", { exact: true })).toBeVisible();
  await page.goto("/data?invoice_number=INV-0042");
  await expect(page.getByRole("link", { name: "INV-0042", exact: true })).toHaveCount(1);
  await menu.press("Enter");
  await drawer.getByRole("link", { name: "Inbox", exact: true }).click();
  await expect(drawer).toBeHidden();
  const recent = page.getByRole("region", { name: "Recently approved" });
  await expect(recent.getByRole("link", { name: "INV-0042" })).toHaveAttribute("href", invoicePath);
  await expect(recent).toContainText("125.40 USD");
  const filters = page.getByRole("navigation", { name: "Document status" });
  await expect(filters.getByRole("link", { name: /^Needs action/ })).toHaveAttribute("aria-current", "page");
  await filters.getByRole("link", { name: /^Resolved/ }).click();
  const queue = page.getByRole("region", { name: "Recent documents" });
  await expect(queue.getByRole("link", { name: "View invoice invoice-0042.pdf" })).toHaveAttribute("href", invoicePath);
  const dismissed = queue.getByText("Dismissed as duplicate", { exact: true });
  await expect(dismissed).toBeVisible();
  await expect(dismissed).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(dismissed).toHaveCSS("border-radius", "0px");
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ forcedColors: "active" });
  const resolved = filters.getByRole("link", { name: /^Resolved/ });
  await expect(workspaceNavigation).toBeHidden();
  await expect(resolved).toHaveAttribute("aria-current", "page");
  await resolved.focus();
  await page.keyboard.press("Tab");
  const allFiles = filters.getByRole("link", { name: /^All files/ });
  await expect(allFiles).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(allFiles).toHaveAttribute("aria-current", "page");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await menu.press("Enter");
  await drawer.getByRole("link", { name: "Inbox", exact: true }).press("Enter");
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("main")).toBeFocused();
  await page.getByRole("link", { name: /^Ready for review/ }).press("Enter");
  await expect(page.getByRole("heading", { name: "Review queue" })).toBeVisible();
  await menu.press("Enter");
  await expect(drawer.getByRole("link", { name: "Inbox", exact: true })).toHaveAttribute("aria-current", "page");
});

test("shows missing fields and offers replacement for an unreadable PDF", async ({ page }) => {
  await page.goto("/login");
  await signIn(page);
  await openUploadPage(page);
  const contents = await readFile(pdf);
  const changed = Buffer.from(contents.toString("latin1").replace("Due date:", "Memo tag:")
    .replace("Invoice: INV-0042", "Ref. no: INV-0047"), "latin1");
  expect(changed.length).toBe(contents.length);
  await page.getByLabel("Choose invoice files").setInputFiles({ name: "missing-fields.pdf", mimeType: "application/pdf", buffer: changed });
  await page.getByRole("button", { name: "Upload document" }).click();
  const invoiceNumber = page.getByLabel("Invoice number", { exact: true });
  await expect(page.getByRole("region", { name: "Needs attention" }).getByLabel("Invoice number")).toBeVisible();
  await expect(invoiceNumber).toHaveValue("");
  await expect(invoiceNumber).toHaveAttribute("required", "");
  await expect(page.getByLabel("Due date", { exact: true })).toHaveValue("");
  await page.getByRole("button", { name: "Approve invoice" }).click();
  await expect(invoiceNumber).toBeFocused();
  await invoiceNumber.fill("INV-0047");
  await page.getByRole("button", { name: "Approve invoice" }).click();
  await expect(page.getByRole("heading", { name: "Approved record" })).toBeVisible();
  await expect(page.getByText("Not shown")).toBeVisible();

  await page.getByRole("link", { name: "Inbox", exact: true }).click();
  await openUploadPage(page);
  await page.getByLabel("Choose invoice files").setInputFiles({ name: "damaged.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\nunreadable") });
  await page.getByRole("button", { name: "Upload document" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Upload an unlocked, readable PDF");
  await expect(page.getByRole("button", { name: "Retry processing" })).toHaveCount(0);
  await page.getByRole("link", { name: "Upload a replacement" }).click();
  await expect(page.getByRole("heading", { name: "Upload documents" })).toBeVisible();
});

test("shows independent batch outcomes and source evidence for a mixed PDF and DOCX", async ({ page }) => {
  await page.goto("/login");
  await signIn(page, "submitter");
  const inbox = page.getByRole("navigation", { name: "Workspace" });
  await expect(inbox.getByRole("link", { name: "Inbox", exact: true })).toBeVisible();
  await expect(inbox.getByRole("link", { name: "Upload", exact: true })).toHaveCount(0);
  await expect(inbox.getByRole("link", { name: "Records", exact: true })).toHaveCount(0);
  await expect(inbox.getByRole("link", { name: "Data", exact: true })).toHaveCount(0);
  const names = ["invoice-mixed.pdf", "unreadable-scan.pdf", "invoice-table.docx"];
  const uploadArea = page.getByRole("complementary", { name: "Upload and recent activity" });
  await uploadArea.getByLabel("Choose invoice files").setInputFiles(names.map(fixture));
  await uploadArea.getByRole("button", { name: "Upload 3 files" }).click();
  const batch = uploadArea.getByRole("list", { name: "Selected files" });
  const [mixed, failed, word] = names.map(name => batch.getByRole("listitem").filter({ hasText: name }));
  await expect(mixed.getByText("Needs review", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(failed.getByText("No readable text was found. Upload a clearer PDF.")).toBeVisible({ timeout: 15_000 });
  await expect(failed.getByRole("button", { name: "Choose a replacement" })).toBeVisible();
  await expect(word.getByText("Needs review", { exact: true })).toBeVisible();
  const queue = page.getByRole("region", { name: "Recent documents" });
  await expect(queue.getByText("Needs replacement", { exact: true })).toBeVisible();
  await expect(queue.getByText("Awaiting review", { exact: true })).toHaveCount(2);
  const mixedPath = await mixed.getByRole("link").getAttribute("href");
  const wordPath = await word.getByRole("link").getAttribute("href");
  const failedPath = await failed.getByRole("link").getAttribute("href");
  if (!mixedPath || !wordPath || !failedPath) throw new Error("Batch results must link to their submissions.");

  const overview = page.getByRole("region", { name: "Inbox overview" });
  await expect(overview.getByRole("link", { name: "Awaiting review 2" })).toBeVisible();
  await expect(overview.getByRole("link", { name: "Processing 0" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Recently approved" })).toHaveCount(0);
  await overview.getByRole("link", { name: "Upload issues 1" }).press("Enter");
  const issues = page.getByRole("region", { name: "Failed" });
  await expect(issues.getByRole("link", { name: "Resolve unreadable-scan.pdf" })).toHaveAttribute("href", failedPath);
  await expect(issues.getByText("1 file", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page);
  await page.goto(mixedPath);
  await expect(page.getByLabel("Currency", { exact: true })).toHaveValue("USD");
  const total = page.getByLabel("Grand total", { exact: true });
  await expect(total).toHaveValue("125.40");
  const rail = page.getByRole("navigation", { name: "Review queue" });
  await expect(rail.locator('[aria-current="page"]')).toHaveText(names[0]);
  const wordLink = rail.getByRole("link", { name: names[2] });
  await total.fill("124.40");
  await wordLink.press("Enter");
  const discard = page.getByRole("dialog", { name: "Leave without saving?" });
  await discard.getByRole("button", { name: "Keep reviewing" }).click();
  await expect(wordLink).toBeFocused();
  await expect(total).toHaveValue("124.40");
  await wordLink.press("Enter");
  await discard.getByRole("button", { name: "Discard edits" }).click();
  await expect(page.getByRole("heading", { name: names[2] })).toBeFocused();
  await expect(page).toHaveURL(wordPath);
  await page.getByRole("navigation", { name: "Review queue" }).getByRole("link", { name: names[0] }).click();
  await expect(total).toHaveValue("125.40");
  await page.getByRole("button", { name: "View grand total evidence" }).click();
  await expect(page.getByText("Page 2 evidence")).toBeVisible();
  await expect(page.getByText("Page 2 of 2")).toBeVisible();
  await page.getByRole("button", { name: "Approve invoice" }).click();
  await expect(page.getByRole("heading", { name: "INV-0045" })).toBeVisible();

  await page.goto(wordPath);
  await expect(page.getByLabel("Due date", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("No due date on the original")).toHaveCount(0);
  await page.getByRole("button", { name: "View grand total evidence" }).click();
  await expect(page.getByText("Table 1, row 5 evidence")).toBeVisible();
  await expect(page.locator(".source-evidence")).toContainText("125.40");
  const wordSource = await page.getByRole("link", { name: "Download original" }).getAttribute("href");
  if (!wordSource) throw new Error("Original DOCX must have a download link.");
  const download = await page.request.get(wordSource);
  expect(download.headers()["content-disposition"]).toMatch(/^attachment/);
  expect(await download.body()).toEqual(await readFile(fixture("invoice-table.docx")));
  await page.getByRole("button", { name: "Approve invoice" }).click();
  await expect(page.getByRole("heading", { name: "INV-0046" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Download original" })).toHaveAttribute("href", wordSource);
  await page.getByRole("link", { name: "Example Supply Co.", exact: true }).click();
  await expect(page.getByRole("link", { name: "INV-0046" })).toBeVisible();
  await expect(page.getByRole("link", { name: "INV-0045" })).toBeVisible();
  await page.goto("/data?vendor=Example&date_from=2026-01-15&date_to=2026-01-15");
  await expect(page.getByRole("link", { name: "INV-0046" })).toBeVisible();

  await page.goto(failedPath);
  await expect(page.getByRole("link", { name: "Upload a replacement" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve invoice" })).toHaveCount(0);
});

test("approves a scanned invoice for the grand total shown on the original", async ({ page }) => {
  await page.goto("/login");
  await signIn(page);
  await openUploadPage(page);
  await page.getByLabel("Choose invoice files").setInputFiles(fixture("invoice-scan.pdf"));
  await page.getByRole("button", { name: "Upload document" }).click();
  await expect(page.getByLabel("Grand total", { exact: true })).toHaveValue("125.40", { timeout: 12_000 });
  await page.getByRole("button", { name: "View grand total evidence" }).click();
  await expect(page.getByText("Page 1 evidence")).toBeVisible();
  await page.getByRole("button", { name: "Approve invoice" }).click();
  await expect(page.getByRole("heading", { name: "INV-0044" })).toBeVisible();
  await page.goto("/data?invoice_number=INV-0044");
  await expect(page.getByRole("row").filter({ hasText: "INV-0044" })).toContainText("125.40 USD");
});

test("accepts the full 10 MiB file size through the frontend", async ({ page }) => {
  await page.goto("/login");
  await signIn(page);
  await openUploadPage(page);
  const original = await readFile(pdf);
  const trailer = original.indexOf("startxref");
  const limit = 10 * 1024 * 1024;
  const padding = Buffer.alloc(limit - original.length, 32);
  padding[0] = 37;
  padding[padding.length - 1] = 10;
  const buffer = Buffer.concat([original.subarray(0, trailer), padding, original.subarray(trailer)]);
  expect(buffer.length).toBe(limit);
  await page.getByLabel("Choose invoice files").setInputFiles({ name: "at-limit.pdf", mimeType: "application/pdf", buffer });
  await page.getByRole("button", { name: "Upload document" }).click();
  await expect(page).toHaveURL(/\/w\/[^/]+\/documents\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: "at-limit.pdf" })).toBeVisible();
});

test("creates a workspace and verifies a custom PDF record from source evidence", async ({ page, browser, baseURL }) => {
  await page.goto("/login");
  await signIn(page);
  await page.getByRole("link", { name: "Workspaces", exact: true }).click();
  await page.getByLabel("Search workspaces").fill("No matching workspace");
  await expect(page.getByText("No workspaces match your search.")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await page.getByRole("link", { name: "Accounting", exact: true }).click();
  const sidebar = page.getByRole("navigation", { name: "Workspace", exact: true });
  const heading = page.getByRole("heading", { name: "Document inbox" });
  for (const width of [1440, 1024, 768]) {
    await page.setViewportSize({ width, height: 740 });
    await expect.poll(async () => {
      const [navBounds, headingBounds] = await Promise.all([sidebar.boundingBox(), heading.boundingBox()]);
      return Boolean(navBounds && headingBounds && navBounds.x + navBounds.width <= headingBounds.x);
    }).toBe(true);
  }
  const content = page.getByRole("main");
  await content.evaluate(element => { element.style.minHeight = "170vh"; });
  await page.evaluate(() => window.scrollTo(0, 500));
  await expect.poll(async () => {
    const bounds = await page.getByRole("complementary", { name: "Workspace" }).boundingBox();
    return !!bounds && bounds.y >= 0 && bounds.y <= 1;
  }).toBe(true);
  await content.evaluate(element => { element.style.removeProperty("min-height"); });
  await page.getByRole("complementary", { name: "Workspace" }).getByRole("link", { name: "Workspaces", exact: true }).click();
  const create = page.getByRole("button", { name: "Create workspace", exact: true });
  await create.click();
  const setup = page.getByRole("dialog", { name: "Create a workspace" });
  await setup.getByLabel("Workspace name").fill("   ");
  await setup.getByRole("button", { name: "Create workspace", exact: true }).click();
  await expect(setup.getByRole("alert")).toBeVisible();
  await setup.getByLabel("Workspace name").fill("Brand verification");
  await setup.getByLabel("Starting template").selectOption("blank");
  await setup.getByRole("button", { name: "Create workspace", exact: true }).click();
  await expect(page).toHaveURL(/\/w\/[\w-]+$/);
  const workspaceUrl = page.url();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "New document type" }).click();
  await page.getByLabel("Document type name").fill("Reference document");
  await page.getByLabel("Field key").fill("reference");
  await page.getByLabel("Field label").fill("Invoice");
  await page.getByRole("checkbox", { name: "Required to verify" }).check();
  await page.getByRole("button", { name: "Publish type" }).click();
  await expect(page.getByText("Reference document · v1")).toBeVisible();

  await page.getByRole("navigation", { name: "Workspace", exact: true }).getByRole("link", { name: "Inbox", exact: true }).click();
  await page.getByRole("link", { name: "Upload documents" }).click();
  await page.getByLabel("Choose invoice files").setInputFiles(pdf);
  await page.getByRole("button", { name: "Upload document", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Verify extracted fields" })).toBeVisible({ timeout: 20000 });
  await expect(page.getByLabel("Invoice", { exact: true })).toHaveValue("INV-0042");
  await page.getByRole("button", { name: "View source for Invoice" }).press("Enter");
  await expect(page.locator(".platform-excerpt q")).toHaveText("INV-0042");
  await page.getByRole("button", { name: "Back to field" }).press("Enter");
  await expect(page.getByRole("button", { name: "View source for Invoice" })).toBeFocused();
  await page.getByRole("button", { name: "Verify document", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Verified record" })).toBeVisible();
  await page.getByRole("link", { name: "Records", exact: true }).click();
  await page.getByLabel("Search verified metadata").fill("INV-0042");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("link", { name: "invoice-0042.pdf" })).toHaveAttribute("href", /\/w\/[^/]+\/documents\/[\w-]+$/);
  await expect(page).toHaveURL(workspaceUrl + "/records");

  const inviteResponse = await page.request.post(`${baseURL}/api/workspaces/${new URL(workspaceUrl).pathname.split("/").at(-1)}/invitations`, {
    headers: { Origin: baseURL ?? "" },
    data: { email: "submitter@invoice.test", permissions: { can_submit: true } },
  });
  expect(inviteResponse.status()).toBe(201);
  const { token } = await inviteResponse.json();
  const guest = await browser.newContext({ baseURL });
  try {
    const invited = await guest.newPage();
    await invited.goto(`/workspaces#invite=${token}`);
    await expect(invited.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await invited.getByLabel("Email address").fill("submitter@invoice.test");
    await invited.getByLabel("Password", { exact: true }).fill(testPassword);
    await invited.getByRole("button", { name: "Sign in", exact: true }).click();
    const join = invited.getByRole("dialog", { name: "Join a workspace" });
    await expect(join.getByLabel("Invitation code")).toHaveValue(token);
    await join.getByLabel("Invitation code").fill("x".repeat(43));
    await join.getByRole("button", { name: "Join workspace", exact: true }).click();
    await expect(join.getByRole("alert")).toContainText("This invitation is unavailable.");
    await expect(join.getByLabel("Invitation code")).toHaveValue("x".repeat(43));
    await join.getByLabel("Invitation code").fill(token);
    await join.getByRole("button", { name: "Join workspace", exact: true }).click();
    await expect(invited).toHaveURL(workspaceUrl);
    const invitedNav = invited.getByRole("navigation", { name: "Workspace", exact: true });
    await expect(invitedNav.getByRole("link", { name: "Inbox", exact: true })).toBeVisible();
    await expect(invitedNav.getByRole("link", { name: "Upload", exact: true })).toHaveCount(0);
    await expect(invitedNav.getByRole("link", { name: "Records", exact: true })).toHaveCount(0);
    await invited.getByRole("complementary", { name: "Workspace" }).getByRole("link", { name: "Workspaces", exact: true }).click();
    await expect(invited.getByRole("button", { name: "Create workspace", exact: true })).toHaveCount(0);
  } finally {
    await guest.close();
  }

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await expect(sidebar).toBeHidden();
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await menu.press("Enter");
    await expect(page.getByRole("dialog", { name: "Workspace menu" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
