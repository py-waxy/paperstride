# Frontend folder structure

Research note for the long-term layout of `frontend/`. The folder move and shadcn/ui rebuild described here have landed. Treat the target tree and import rules as the current contract. Historical “current structure” and migration sections below record the path taken; prefer the target tree when placing new code.

The layout is one Next.js app, organized so invoice review, upload, and the multi-workspace shell can grow without a second route tree owning the components. Next.js does not require a monorepo, a `src/` directory, or a global components dump. Those are optional, and this app should not take them.

## Recommendation

Keep application code in `frontend/` next to `package.json`. Keep `app/` for routes and layouts. Put shared workflows in `features/`, copied shadcn controls in `components/ui`, and the API client in `lib/api`. Route groups choose a layout and a URL. They do not own the invoice workflow.

That matches three official patterns at once:

- Next.js allows project files outside `app`, and treats `components` and `lib` as names with no framework meaning. "While you can colocate your project files in `app` you don't have to." ([Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure), Colocation and Examples)
- The Next.js interactive-apps guide builds a feature this way: "Everything for the task domain (queries, Server Functions, and components) lives under `features/task/`. Shared UI primitives live in `components/ui/`, and pages in `app/` compose feature components." ([Building interactive apps](https://nextjs.org/docs/app/guides/interactive-apps), Example)
- shadcn/ui copies component source into the project. The Next.js install imports `Button` from `@/components/ui/button`. The CLI places files wherever `aliases.ui` points, and the default shown throughout the docs is `components/ui`. ([Next.js installation](https://ui.shadcn.com/docs/installation/next), Existing Project; [components.json](https://ui.shadcn.com/docs/components-json), `aliases.ui`)

React does not specify this layout. The React docs say to split a component into its own file when a file gets hard to scan, and that a framework with file-based routing, "such as Next.js," owns the root component per page. They do not publish a folder taxonomy. ([Importing and Exporting Components](https://react.dev/learn/importing-and-exporting-components), The root component file)

## What the docs allow, and what this repo should pick

Next.js is "unopinionated about how you organize and colocate your project files" and lists three strategies: files outside `app`, shared folders at the root of `app`, or shared code in `app` with the rest split by route. "Choose a strategy that works for you and your team and be consistent." Folder names such as `ui`, `utils`, `hooks`, and `styles` are examples, not conventions. ([Project structure](https://nextjs.org/docs/app/getting-started/project-structure), Organizing your project)

For Paperstride, "outside `app`" is the one that fits. The same review desk, upload form, and vendor table are mounted on two URL trees. Colocating them inside one route segment would leave the other tree importing across groups, which is what the code does today. A top-level folder inside `app` (`app/platform/`, `app/workspace-api.ts`) is legal, because a folder is not a route until it contains `page` or `route`. It is a poor long-term home: those files sit beside real segments, and a future `page.tsx` would publish them. Private folders exist to avoid "naming conflicts with future Next.js file conventions," but they are "not required for colocation." Use them for a file that truly belongs to one segment. Do not use them as the shared feature layer. ([Project structure](https://nextjs.org/docs/app/getting-started/project-structure), Colocation, Private folders)

Do not add `src/`. Next.js supports it so application code can sit apart from config, and `public/`, `package.json`, `next.config.js`, and `tsconfig.json` stay at the project root. `src/app` is ignored if a root `app` directory exists. ([src Folder](https://nextjs.org/docs/app/api-reference/file-conventions/src-folder)) This repo already isolates the Next.js app in `frontend/`. A `src/` move would relocate `app` and `public` and rewrite aliases for no routing benefit. shadcn's existing-project guide supports `@/*` pointing at `./*` without `src/`; `--src-dir` is the alternative, not the requirement. ([Next.js installation](https://ui.shadcn.com/docs/installation/next), Existing Project)

Do not split a `packages/ui` workspace. shadcn documents a monorepo (`apps/web` plus `packages/ui`, and a `--monorepo` flag) for people who already want that layout. It is not how a single Next.js app is installed. ([Monorepo](https://ui.shadcn.com/docs/monorepo); [Next.js installation](https://ui.shadcn.com/docs/installation/next), Use the CLI)

Next.js 16 does not change this organization guidance. The live unversioned docs (project structure, last updated 21 July 2026) describe the same colocation, route groups, private folders, and `src/` folder as the versioned 15 docs. There is no `/docs/16` tree. The Next.js 16 file-convention change that does show up is the rename of Middleware to Proxy: "`proxy.ts` (or `.js`) in the project root, or inside `src`," and "Starting with Next.js 16, Middleware is now called Proxy." ([Proxy](https://nextjs.org/docs/app/getting-started/proxy), Convention) This app does not use that file. `frontend/next.config.ts` rewrites `/api/:path*` to FastAPI. Leave that rewrite where it is. Do not add `app/api` route handlers for the same paths.

## Current structure

`frontend/package.json` is Next.js `16.4.6`, React `^19.2.0`, TypeScript, and `@once-ui-system/core` `3.1.1`. There is no `src/`, no `components/`, no path alias in `frontend/tsconfig.json`, and no Tailwind config. `frontend/next.config.ts` proxies `/api` to `BACKEND_URL` (default `http://127.0.0.1:8000`). Playwright tests live in `frontend/tests/`, outside the router. The PDF worker is copied to `frontend/public/pdf.worker.min.mjs`.

```
frontend/
  app/
    layout.tsx                  # Server Component; Once UI providers, Geist
    page.tsx                    # redirect("/workspaces")
    styles.css
    fonts/
    icon.png
    brand.tsx
    service-status.tsx
    workspace-api.ts            # "use client": types, fetch("/api…"), useResource
    workspace-scope.ts          # "use client"
    workspace-role.ts           # "use client"
    workspace-components.tsx    # "use client": DocumentStatus, headers, empty states
    platform/
      workspace-shell.tsx
      document-review.tsx
      permissions.tsx
      type-editor.tsx
    login/page.tsx
    status/page.tsx
    (workspace)/                # older accounting URLs
      layout.tsx                # "use client"
      documents/                # inbox, upload, [id], review-desk, pdf-preview
      data/                     # invoices, vendors
      invoices/page.tsx         # Server Component; redirects to /data
    (document-platform)/        # multi-workspace URLs
      layout.tsx                # "use client"
      workspaces/page.tsx
      w/[workspaceId]/
        page.tsx                # inbox
        upload/page.tsx
        documents/[id]/page.tsx # re-exports (workspace) document page
        records/page.tsx
        settings/page.tsx
        data/                   # layout, page, vendors, invoices re-export (workspace)
  public/pdf.worker.min.mjs
  tests/invoice-workflow.spec.ts
  next.config.ts
  once-ui.config.ts
```

The two groups do not define the same URL, so they do not hit the route-group conflict rule. They do duplicate the product. `(document-platform)` re-exports the accounting pages for the document screen, the data layout, the invoice list, and both vendor routes. Upload, the inbox, records, and settings are written again under `w/[workspaceId]`. Shared modules sit as loose files on `app/`.

`app/layout.tsx` is a Server Component. Both group layouts, and almost every page under them, start with `"use client"`. `workspace-api.ts` is also `"use client"` because the hook lives in the same module as the types and `fetch`.

## Where the repo and the docs disagree

[Architecture](architecture.md) still says: "Use Server Components for page layouts and Client Components for interactions such as drag-and-drop, field edits, and evidence navigation," and the library table still names Once UI Core. The group layouts are Client Components today. [ADR 0001](adr/0001-shadcn-ui.md) is the newer decision: "The frontend leaves Once UI Core for shadcn/ui… This decision stands before that rebuild." This note follows the ADR for which controls exist, and the architecture sentence for which component runs on the server. The folder layout has to survive replacing Once UI without moving routes again.

[Architecture](architecture.md) still describes `/login`, `/documents`, `/documents/new`, `/documents/[id]`, and `/data`. The home page redirects to `/workspaces`, and the signed-in shell for new work is `/w/[workspaceId]/…`. Both URL trees are real. The structure below does not pick a winner. It stops the components from living in only one of them.

## Target tree

Paths are under `frontend/`. Files that exist only to illustrate an entry point are marked. Do not create empty directories ahead of the move.

```
frontend/
  app/
    layout.tsx                         # Server Component. Fonts, metadata, html/body.
    globals.css                        # Tailwind entry when the rebuild starts.
    page.tsx                           # stays a redirect
    login/page.tsx
    status/page.tsx
    icon.png
    fonts/
    (platform)/                        # one signed-in layout; URLs unchanged
      layout.tsx                       # Server Component; renders the client shell
      workspaces/page.tsx
      w/[workspaceId]/
        layout.tsx                     # Server Component; reads the id, sets scope
        page.tsx                       # inbox
        upload/page.tsx
        documents/[id]/page.tsx
        records/page.tsx
        settings/page.tsx
        data/page.tsx
        data/invoices/[id]/page.tsx
        data/vendors/page.tsx
        data/vendors/[id]/page.tsx
    (workspace)/                       # temporary. Same features, old URLs.
      layout.tsx
      documents/page.tsx
      documents/new/page.tsx
      documents/[id]/page.tsx
      data/…
      invoices/page.tsx                # already redirects
  components/
    ui/                                # shadcn source only. CLI target.
      button.tsx
    document-status.tsx                # product status mark + visible label
    brand.tsx
    service-status.tsx
  features/
    session/
      login-form.tsx                   # "use client"
    workspace/
      shell.tsx                        # "use client". Pathname nav only.
      scope.tsx                        # "use client". Workspace path context.
      permissions.tsx
    documents/
      inbox.tsx
      upload.tsx                       # "use client". Drop zone.
      review-desk.tsx                  # "use client". Field edits.
      pdf-preview.tsx                  # "use client". pdfjs, canvas.
      document-review.tsx
    invoices/
      invoice-table.tsx
      invoice-detail.tsx
      vendors.tsx
    document-types/
      type-editor.tsx                  # "use client"
  lib/
    api/
      types.ts                         # no directive. Status, Invoice, Permissions.
      browser.ts                       # "use client". fetch("/api…") and useResource.
      server.ts                        # add with the first Server Component fetch.
    utils.ts                           # cn(), when Tailwind is installed
  hooks/                               # only hooks the shadcn CLI installs
  public/
  components.json                      # written by shadcn init, at frontend root
  next.config.ts
  tsconfig.json                        # "@/*": ["./*"]
```

`(platform)` is a rename of today's `(document-platform)` when that move happens. The parentheses are not part of the URL. ([Route Groups](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups), Convention)

`components/ui` is only the copied primitives. `DocumentStatus` stays a product component beside that folder, with its visible label, because the status treatment is a Paperstride rule rather than a shadcn control. Inbox filters and the original-document link stay in the document feature for the same reason. shadcn will not put them in `components/ui` unless someone adds them by hand.

`lib/api/types.ts` has no `"use client"` and no `server-only` import, so both environments can share the invoice and permission types. `browser.ts` is the client boundary. `server.ts` is added only when a Server Component fetches, and it starts with `import "server-only"` so a client import fails the build. ([Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components), Preventing environment poisoning) The `server-only` package is optional in Next.js; install it when that module exists. Do not install it early.

`hooks/` exists for the CLI alias (`aliases.hooks`, shown as `@/hooks`). A hook used by one feature stays in that feature. Next.js gives the folder name no special meaning.

A component used by a single page can sit in that segment, in a private folder if the name might collide with a future convention: `app/(platform)/w/[workspaceId]/documents/[id]/_components/…`. The review desk is not that component. It is mounted from both groups, so it lives in `features/documents`.

## Import rules

These rules are a project constraint. Next.js does not enforce a feature DAG. It does enforce the client boundary, and the rules exist so that boundary stays small.

Allowed:

| From | May import |
| --- | --- |
| `app/**` pages and layouts | `features/*`, `components/*`, `lib/*` |
| `features/*` | `components/*`, `lib/*`, and another feature's specific file |
| `components/ui/*` | `lib/utils` (the `cn` helper shadcn generates) and other `components/ui` files |
| `components/document-status.tsx`, `brand.tsx` | `components/ui`, `lib` types. Not features. |
| `lib/*` | other `lib/*` modules. Not features, not `app`, not components. |

Forbidden:

- `features/` importing from `app/`. Routes are the edge. Today `(document-platform)` imports `(workspace)/documents/invoice-upload` and re-exports `(workspace)` pages. That dependency flips: both groups import `features/documents` and `features/invoices`.
- `components/ui` importing a feature, an API type's runtime module, or anything under `app`.
- A barrel `index.ts` that re-exports a client component and a server module together. `"use client"` marks a module graph, not a folder. "Once a file is marked with `"use client"`, all of its imports and the components it directly renders are included in the client bundle." ([Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components), Using Client Components) Import `pdf-preview.tsx` or `server.ts` by its own path.
- Feature-to-feature cycles. `invoices` may import the document preview so the original stays on screen next to the approved record. `documents` does not import the vendor directory. `workspace` may import `session` types. `session` does not import `workspace`.

One feature may import another feature's concrete file. It may not import that feature's client entry just to reuse a type. Types live in `lib/api/types.ts`.

## Server and client boundaries

Layouts and pages are Server Components unless the file starts with `"use client"`. ([Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components), opening) Use a Client Component for state, event handlers, effects, browser APIs, and custom hooks. Use a Server Component to fetch, to keep secrets off the client, and to ship less JavaScript. The same page shows the intended shape: a server page fetches and renders a client `LikeButton`, and the button file alone has the directive.

Put the directive on the interactive file, not on the layout. The layout example in that doc keeps the layout as a Server Component and imports a client `Search`. "Add `'use client'` at the top of the files that define your interactive components instead of marking large parts of your UI as Client Components." ([Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components), Reducing JS bundle size)

For this app that means:

- `app/layout.tsx` and `(platform)/layout.tsx` stay Server Components. The shell that reads `usePathname` is `features/workspace/shell.tsx` with `"use client"`. Pass the signed-in workspace and permissions in as props, or as `children` rendered by the server layout. A client parent can display server-rendered children without importing them: "Code crosses through imports… Data crosses through props." ([The Server and Client Boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary), Crossing the boundary)
- Context providers are Client Components and should wrap `{children}` rather than the whole document. ([Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components), Context providers) `WorkspaceScope` belongs in `features/workspace/scope.tsx`, mounted inside the workspace layout, not at the root.
- Upload, the review desk, and `pdf-preview.tsx` stay Client Components. They own drag-and-drop, field edits, and a browser canvas. pdfjs is a third-party client module; the Next.js pattern is to wrap that kind of dependency in a client file so a Server Component can render it. ([Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components), Third-party components) Do not mark `pdf-preview.tsx` with the `client-only` package. That package errors when a Server Component imports the module. `"use client"` is the directive that lets a server page render it.
- Ordinary forms stay local state, as the architecture note already says. A form does not need a client component when the browser can submit it. This review desk needs one, because the fields are controlled and the preview follows the selected evidence. ([The Server and Client Boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary), State and interactivity)
- Do not fetch the session from a module that also exports `useResource`. Splitting `browser.ts` and `server.ts` is what lets a later layout read the cookie on the server without pulling the hook into that graph. Props passed to a Client Component are serialized; pass the fields the shell uses. ([The Server and Client Boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary), How data enters the tree)

When shadcn is initialized, set `"rsc": true`. "The CLI automatically adds a `use client` directive to client components when set to `true`." ([components.json](https://ui.shadcn.com/docs/components-json), `rsc`) That keeps the copied primitives importable from Server Components. It does not make feature components into Server Components.

Keep a single root layout. Route-group layouts nest inside it. A second root layout, created by removing the top-level `layout.js` and adding one per group, forces a full page load when navigation crosses groups. "This only applies to multiple root layouts." ([Route Groups](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups), Caveats) Sign-in, service status, and the workspace share fonts and the document shell, so they stay under `app/layout.tsx`. The two groups exist to opt different URL prefixes into different nested layouts, which is the route-group use case: "Opting specific route segments into sharing a layout, while keeping others out."

Do not let `(platform)` and `(workspace)` grow the same URL. "Routes in different groups should not resolve to the same URL path… and cause an error." ([Route Groups](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups), Caveats)

## What not to do

- Do not create `packages/`, a Turborepo, or a second frontend app. Nothing in the Next.js or shadcn docs requires that for one app and a Python API.
- Do not add `src/`.
- Do not put invoice screens, the review desk, or `DocumentStatus` in `components/ui`. That directory is the shadcn copy target. A global `components/` dump of every screen recreates today's `workspace-components.tsx`, only larger.
- Do not organize only by technical type (`components/`, `hooks/`, `types/`, `utils/` as the whole tree). The interactive-apps guide colocates a feature's queries and components. A `types/` directory for every interface, or a `hooks/` directory for `useWorkspaceResource`, spreads one workflow across folders that have no routing meaning.
- Do not keep shared modules as loose files on `app/` (`workspace-api.ts`, `platform/`). Safe today, easy to turn into a route tomorrow.
- Do not mark a layout `"use client"` so the nav can call `usePathname`. Extract the nav.
- Do not give sign-in and the workspace each a root layout.
- Do not add Next.js route handlers under `app/api` for FastAPI routes. The rewrite already owns `/api`.

## Migration sequence

Each step leaves the current URLs working. Do not rename routes and move files in the same change.

1. **Aliases, no UI yet.** Add `compilerOptions.paths` of `"@/*": ["./*"]` in `frontend/tsconfig.json`. That is the existing-project setup in the shadcn Next.js guide. Do not run `shadcn init` until a screen is actually leaving Once UI. Do not add empty `components/ui` files by hand.
2. **Move shared modules without changing behavior.** Split `workspace-api.ts` into `lib/api/types.ts` and `lib/api/browser.ts`. Move `workspace-scope.ts`, `workspace-role.ts`, `platform/workspace-shell.tsx`, and `platform/permissions.tsx` into `features/workspace/`. Move `DocumentStatus` and the page header into `components/`. Update imports. Pages stay where they are. This step removes the loose files on `app/` and does not change a URL.
3. **Move workflows into features.** Move the review desk, PDF preview, upload, inbox pieces, invoice table, and type editor into `features/documents`, `features/invoices`, and `features/document-types`. Replace cross-group `export { default } from "(workspace)/…"` with both pages importing the feature. The `(workspace)` pages become thin, same as the platform pages. Behavior and URLs stay.
4. **Rebuild one screen at a time.** When a screen leaves Once UI, run the CLI so `components.json` records `rsc: true`, `aliases.ui` as `@/components/ui`, `aliases.lib` as `@/lib`, `aliases.utils` as `@/lib/utils`, and `tailwind.css` as `app/globals.css`. Add only the primitives that screen uses. Set the CSS path explicitly; the docs default that mentions `src/styles/globals.css` assumes `src/`, which this app is not using. ([components.json](https://ui.shadcn.com/docs/components-json), `tailwind.css` and `aliases`)
5. **Peel `"use client"` off one layout.** Start with `(platform)/layout.tsx`: make it a Server Component that renders `features/workspace/shell.tsx`. Leave the accounting layout client-side until that shell is proven. Then do `(workspace)/layout.tsx` the same way, or delete it in step 6 if the old URLs are already redirects.
6. **Retire the extra URL tree only after product says so.** `(workspace)/invoices/page.tsx` is already a redirect. The same pattern can turn `/documents` and `/data` into redirects onto `/w/[workspaceId]/…` once those platform pages cover the workflow. Delete `(workspace)` after nothing links to the old paths. Do this last. Architecture still documents the old paths.

Step 2 and step 3 are the structure migration. Step 4 is the design-system migration. They can proceed in parallel only on files that are not both moving and being restyled.

## Open questions

- **Which URL tree is canonical.** Home sends people to `/workspaces`. Architecture still specifies `/documents` and `/data`. The folder layout works either way. Deleting `(workspace)` waits on that product decision.
- **Where the session is read.** The target folders allow the current browser fetch to remain in `lib/api/browser.ts`. They also allow a Server Component layout to call `lib/api/server.ts` later. This note does not decide that. It only stops the hook and the types from sharing a file, which is what blocks the server option today.
- **Custom document types.** `type-editor.tsx` and the settings page are a second workflow beside invoices. `features/document-types` is enough while settings is one screen. Fold it into `features/workspace` only if settings stays a single form with no further routes.
- **`aliases.ui`.** The CLI accepts a custom directory, including `@/app/ui`. Keep the documented default, `@/components/ui`, so install examples and the interactive-apps guide match the repo. Revisit only if the CLI cannot see `frontend/` as its root.
- **Tests.** Playwright stays in `frontend/tests/`. Colocate a unit test next to a feature only when this repo gains a unit runner. No official Next.js rule picks the test directory.

## Sources

Primary docs only. Quotes below are the lines this note relies on.

- Next.js, [Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure) (last updated 21 July 2026). Colocation: "project files can be safely colocated inside route segments in the `app` directory without accidentally being routable." Private folders: "not required for colocation" and useful for "Avoiding potential naming conflicts with future Next.js file conventions." `src`: "separates application code from project configuration files." Examples: "their naming has no special framework significance."
- Next.js, [Route Groups](https://nextjs.org/docs/app/api-reference/file-conventions/route-groups) (last updated 16 June 2025). "This convention indicates the folder is for organizational purposes and should not be included in the route's URL path." Caveat: "If you navigate between routes that use different root layouts, it'll trigger a full page reload… This only applies to multiple root layouts." Caveat: "Routes in different groups should not resolve to the same URL path."
- Next.js, [src Folder](https://nextjs.org/docs/app/api-reference/file-conventions/src-folder) (last updated 17 October 2025). "`/public` should remain in the root." "`src/app` or `src/pages` will be ignored if `app` or `pages` are present in the root directory."
- Next.js, [Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) (last updated 25 November 2026). "By default, layouts and pages are Server Components." "`"use client"` is used to declare a boundary between the Server and Client module graphs." "`server-only`" causes "a build-time error" if imported from a Client Component. "In Next.js, installing `server-only` or `client-only` is optional."
- Next.js, [The Server and Client Boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary) (last updated 5 October 2026). "You only need `'use client'` at the entry to a client subtree, not on every file inside it." "Code crosses through imports. Whatever a Client Component imports is pulled into the client bundle." "A form does not require a Client Component when the browser provides all the required behavior."
- Next.js, [Building interactive apps](https://nextjs.org/docs/app/guides/interactive-apps) (last updated 12 October 2026). "The app is organized by feature… under `features/task/`. Shared UI primitives live in `components/ui/`, and pages in `app/` compose feature components."
- Next.js, [Proxy](https://nextjs.org/docs/app/getting-started/proxy) (last updated 29 October 2026). "Starting with Next.js 16, Middleware is now called Proxy." "Create a `proxy.ts` (or `.js`) file in the project root, or inside `src` if applicable."
- Next.js 15, [Project structure and organization](https://nextjs.org/docs/15/app/getting-started/project-structure). Same colocation, private-folder, route-group, and `src/` guidance as the unversioned page. Checked so the 16-era page is not a silent break. No separate 16 docs tree was found.
- React, [Importing and Exporting Components](https://react.dev/learn/importing-and-exporting-components). "If you use a framework with file-based routing, such as Next.js, your root component will be different for every page." No recommended application folder layout.
- shadcn/ui, [Next.js installation](https://ui.shadcn.com/docs/installation/next), Existing Project. "`@/*`" maps to `./*`, or to `./src/*` "If you used `--src-dir`." The button example imports from `@/components/ui/button`.
- shadcn/ui, [components.json](https://ui.shadcn.com/docs/components-json). "`aliases.ui`": "The CLI will use the `aliases.ui` value to determine where to place your `ui` components." "`rsc`": "The CLI automatically adds a `use client` directive to client components when set to `true`." "`components.json` is optional" if components are copied by hand.
- shadcn/ui, [Monorepo](https://ui.shadcn.com/docs/monorepo). Describes `apps/web` and `packages/ui` when a monorepo is created. Not used for this recommendation.
- Repo: [ADR 0001](adr/0001-shadcn-ui.md). "The frontend leaves Once UI Core for shadcn/ui." "This decision stands before that rebuild."
- Repo: [Architecture](architecture.md), Application boundaries and Library choices. Server Components for layouts; Client Components for drag-and-drop, field edits, and evidence navigation; `/api` on the same origin; UI primitives row still names Once UI. The layout sentence is the target. The Once UI row is superseded by ADR 0001.
- Repo, read for this note: `frontend/package.json`, `frontend/tsconfig.json`, `frontend/next.config.ts`, `frontend/app/layout.tsx`, `frontend/app/page.tsx`, both group layouts, and the `(document-platform)` re-exports of `(workspace)` pages.

### Claims not verified against a primary source

- No standalone Next.js "private folders" API page. `https://nextjs.org/docs/app/api-reference/file-conventions/private-folders` returned 404. The convention is documented on the project-structure page, which is what this note cites. The glossary mentions private folders and does not add rules beyond that page.
- No official statement that `features/` must not import `app/`, or that features must not import each other. That DAG is a project rule inferred from the client-boundary docs and from the current cross-group imports.
- The live unversioned docs were compared with `/docs/15`, not with a tagged 16.4.6 docs snapshot. The Proxy page is explicitly about Next.js 16. The project-structure page is not labeled with a version.
- shadcn does not document a `features/` directory. The feature folders come from the Next.js interactive-apps guide, placed beside the `components/ui` path shadcn does document.
