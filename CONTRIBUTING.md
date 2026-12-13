# Contributing

Follow the current [roadmap milestone](docs/roadmap.md) and the [shared project instructions](AGENTS.md). Use synthetic invoice files during development. The [data governance checklist](docs/data-governance.md#decisions-before-real-data) governs real invoices.

## Run the local stack

Start Docker Desktop and open the repository in VS Code. Choose **Tasks: Run Task** from the Command Palette, then **Docker: Start Dev**. To run the same task from a terminal, use this command from the project root.

```sh
docker compose -f compose.yaml -f compose.dev.yaml up --build --watch
```

Compose builds the frontend and backend from their lockfiles, waits for PostgreSQL, and applies the database migrations and queue initialization before starting the API and worker. The frontend waits for the API and exposes its health endpoint on the same origin. Open [the local workspace](http://127.0.0.1:3000), or use the frontend port shown by `docker compose port frontend 3000`.

Save changes under `frontend/app/` or in `frontend/once-ui.config.ts` to update the browser through Next.js Fast Refresh. Changes under `backend/src/` restart the API and worker. Your session is stored in PostgreSQL and survives an API restart. For dependency, Docker configuration, migration, or other changes outside the watched paths, stop the task with Ctrl+C and run it again.

Use the [service status page](http://127.0.0.1:3000/status) to verify connectivity.

Both Compose commands in this guide use the same local project. PostgreSQL data persists in the Compose volume, and private invoice files persist in `.local/invoices`. An ignored `.env` file can hold local startup options. [Example settings](.env.example)

## Provision a development account

After Compose starts, open a terminal in the project root. Replace the example address with the email you want to use for sign-in and enter a password of at least 15 characters at the prompt.

```sh
docker compose exec api python -m invoice_app create-account --email you@your-org.example --role reviewer
```

The account belongs to **Development** and starts with access to **Accounting**. Provision a separate email with `--role submitter` or `--role records` to exercise either permission set. [Sign in locally](http://127.0.0.1:3000/login) and upload the [synthetic digital invoice](backend/tests/fixtures/invoice-0042.pdf).

Use Docker to manage local accounts. Grant the Development Administrator designation to an existing account with the command below. Use `--revoke` to remove it. The account's assigned invoice role controls what it can open, submit, or approve.

```sh
docker compose exec api python -m invoice_app set-administrator --email you@your-org.example --grant
```

The migration assigns earlier local invoices and vendors to Development and preserves their originals. Reviewers can open these records. Earlier submitter uploads were recorded by role, so a new submitter account sees only uploads made with that account.

## Work with document workspaces

1. Grant an existing Development account permission to create workspaces. Replace the example email with your local sign-in address.

   ```sh
   docker compose exec api python -m invoice_app grant-organization-owner --email you@your-org.example
   ```

2. Sign in and select **Create a workspace**. Choose Accounting, General Guidelines, Brand Documents, or a blank workspace. Select the document permissions you want for that workspace.
3. Open **Settings → Document types** to publish a type with the fields you need. Edits publish a new version. Existing uploads keep the version selected when they were uploaded.
4. Open **Upload**, select a type, and add synthetic PDF or DOCX files. In **Inbox**, open a file marked **Needs review**. Compare the suggested fields with the original, confirm any optional fields that are absent, and select **Verify document**. Open **Records** to find the verified result.
5. To test workspace invitations with a second login, provision it without an existing workspace membership. In the workspace settings, create an invitation for the same email address. Open the invitation link while signed in as that teammate.

   ```sh
   docker compose exec api python -m invoice_app create-account --email teammate@your-org.example --role submitter --no-membership
   ```

### Optional local model

The default extractor reads labeled values such as `Title: Team handbook` locally. To try model-assisted extraction, start the Ollama profile and download the model weights. Use synthetic documents during evaluation.

```sh
docker compose --profile local-model up -d ollama
docker compose --profile local-model exec ollama ollama pull qwen2.5:7b
```

Set `PAPERSTRIDE_LOCAL_MODEL_URL=http://ollama:11434` in your ignored `.env` file and restart the development task. The worker sends text only to the local model endpoint. If that service is unavailable, reviewers can still verify readable documents using the original. To return to label-based extraction, remove that setting and restart the task.

## Verify a change

For changes to the dev setup, open the workspace at `127.0.0.1` in a browser and save a temporary edit to the sign-in heading. Verify that the heading changes without reloading the page, then revert the edit.

Stop the watch task before starting the production build used by CI. Run these commands from the project root.

```sh
docker compose up --build --wait
docker compose run --rm --no-deps frontend sh -ec 'npm run lint && npm run typecheck'
docker compose exec -T -e TEST_DATABASE_URL=postgresql://invoice:invoice@db:5432/invoice api \
  sh -ec 'ruff check . && ruff format --check . && pytest'
```

The frontend image build runs `npm run build`. The integration suite creates and drops its own databases in local PostgreSQL. It verifies recovery and cleanup after an interruption, concurrent duplicate approval, and the [synthetic extraction cases](backend/tests/fixtures/invoice-formats.expected.json). Run the OCR checks in Docker to use the worker image's Tesseract installation.

Run the browser suite against a fresh synthetic database and original-file directory. It uploads and approves fixed fixtures. Run it in CI or use a separate copy of the project with a distinct Compose project name and host ports. In that copy, provision the synthetic accounts from the project root.

```sh
for role in reviewer submitter records; do
  printf '%s\n' 'invoice-browser-test-password' |
    docker compose exec -T api python -m invoice_app create-account \
      --email "$role@invoice.test" --role "$role" --password-stdin
done
docker compose exec -T api python -m invoice_app grant-organization-owner --email reviewer@invoice.test
```

From `frontend/`, run the browser suite.

```sh
npm ci
npx playwright install chromium
npm run test:e2e
```

Set `INVOICE_TEST_URL` if the frontend port differs from 3000. Set `INVOICE_TEST_CHANNEL=chrome` to use installed Google Chrome. Stop the production-build stack with `docker compose down`.

## Once UI development

Edit the shared theme in [frontend/once-ui.config.ts](frontend/once-ui.config.ts). The [root layout](frontend/app/layout.tsx) applies that theme at initialization and provides the Next.js adapter and Once UI styles. Follow the [workspace UI guidance](docs/product.md#workspace-ui) when adapting a block.

Run these commands from the repository root to install the locked frontend dependencies and check the root layout and Inbox. Pass other frontend-relative paths to check the UI files you change.

```sh
npm --prefix frontend ci
npm --prefix frontend run once-ui:validate -- app/layout.tsx 'app/(workspace)/documents/page.tsx'
```

The validator is heuristic. Check shared loading feedback in the browser. Use the native picker to upload original bytes and the direct file links to open a PDF or download a DOCX from its authorized endpoint.

Agents can read the pinned harness directly as described in [AGENTS.md](AGENTS.md#design-the-workspace). [Once UI AI coding guide](https://docs.once-ui.com/ai-coding)

## Troubleshooting

- If Docker cannot connect to its socket, start Docker Desktop and retry. If a host port is occupied, set `INVOICE_WEB_PORT`, `INVOICE_API_PORT`, or `INVOICE_DB_PORT` in `.env`. The containers continue to use their internal ports.
- If startup fails, run `docker compose ps -a` and check `docker compose logs migrate api frontend db`. The `migrate` container normally exits with code 0 after setup.
- If a selectable-text PDF repeatedly fails processing, try exporting it again with lower-resolution images while preserving selectable text. Embedded images can trigger OCR even when the page already has text. [OCR memory investigation](docs/lessons.md#2026-11-29--embedded-graphics-can-trigger-an-ocr-memory-kill)
- Restart a force-stopped worker with `docker compose start worker`. The running worker checks for stalled invoice jobs every 10 seconds after the old heartbeat expires. To trigger a recovery check manually, run `docker compose exec -T api python -m invoice_app recover-stalled`. When upgrading Procrastinate, review its SQL migrations before restarting the worker. [Procrastinate schema migrations](https://procrastinate.readthedocs.io/en/stable/howto/production/migrations.html)

## Record the change

Add notable changes to the [Unreleased changelog](CHANGELOG.md#unreleased) in the same change. For a consequential or recurring mistake, document its cause and safeguard in the [lessons log](docs/lessons.md). Update the [roadmap](docs/roadmap.md) when a milestone check passes or a decision is resolved. In review, report the checks you ran and anything still unverified.
