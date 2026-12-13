# Use shadcn/ui instead of Once UI Core

The frontend leaves Once UI Core for shadcn/ui. Screens will be built from controls we copy into the repo and style with Tailwind. The Paperstride look stays: charcoal for sign-in and the workspace, paper white for service status, green for the primary action and the current destination, Geist, open status marks, underlined inbox filters, the sidebar and left drawer, and a light surface for the original document.

## Considered options

- Stay on Once UI Core `3.1.1`. The screens, tokens, validator, and agent rules already depend on it. The controls still have to be composed by hand, and that package-specific workflow is what we are leaving.
- Adopt a packaged suite such as Mantine. That installs one complete library, and it would also hand the product's appearance to that library's theme.

## Consequences

Tailwind is part of the frontend. Copied controls live under `frontend/components/ui`. The Once UI package, config, and validator are removed. Agent instructions point at shadcn primitives, `frontend/features/`, and [frontend structure](../frontend-structure.md).
