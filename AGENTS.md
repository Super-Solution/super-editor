# Agent guide: super-editor

| Path | What |
|---|---|
| `packages/core` | document model, operations, revisions; no DOM, React, HTTP or filesystem |
| `packages/ui` | the DOM layer without a framework; all editor behaviour lives here |
| `packages/bindings/<framework>` | thin components over `ui` (and `core`) |
| `packages/formats` | export and import (zip/OOXML, Word) |
| `packages/integrations` | super-chat plugin |
| `backends/typescript` | HTTP and MCP servers (AGPL) |
| `backends/go`, `backends/python` | the same core, tested against `conformance/` |

## Rules

- Behaviour goes in `core` or `ui`, not in one binding. A model change lands in TypeScript, Go and Python with a
  conformance case.
- A refused operation says why and what to do next.
- Releases are the owner's: `docs/RELEASING.md`.

## Checks

```sh
npm ci --ignore-scripts
npm run check          # build and tests
npm run release:check  # packs every package and tries it in a fresh project
cd backends/go && go test ./...
cd backends/python && python -m pytest -q
```
