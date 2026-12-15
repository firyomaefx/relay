# Architecture — Folder and Naming Conventions

## Workspace layout

```
packages/
  core/                    existing shared types, errors, crypto
  cloud/                   existing cloud API/store (session + result APIs live here)
  connector/               NEW: connector core, adapters, backup, verify
apps/
  web/                     existing Relay console (Connect UI)
  connector/               NEW: Windows executable entry and packaging
  mcp/                     existing MCP server (verify endpoint may reuse client)
pmp/                       governance artifacts, context packs, status
```

## Connector package

```
packages/connector/src/
  index.ts                 exports public connector API
  session.ts               session fetch/lookup, scoped token handling
  clients.ts               capability matrix loader
  detect.ts                client detection
  backup.ts                backup, atomic write, restore
  adapters/
    claude-desktop.ts
    cursor.ts
    claude-code.ts
    codex.ts
    vscode.ts
    manual.ts              prompt/config generator for guided/manual
  verify.ts                initialize + tools/list
  redact.ts                secret redaction
  server.ts                loopback consent HTTP server
```

## App entry

```
apps/connector/src/
  main.ts                  relay:// parsing, single instance, launch consent
  protocol.ts              Windows registration/readback
  installer/               Inno Setup script, uninstall entry
```

## Naming rules

- Client ids: kebab-case, stable (`claude-desktop`, `claude-code`, `deepseek-harness`).
- Adapter files: `<client-id>.ts`.
- Types/interfaces: PascalCase; functions/vars: camelCase; constants: UPPER_SNAKE.
- Error codes: lower_snake, stable strings, never UI copy.
- API routes: `/api/connect/...`; no version prefix until a public API exists.
- Tests: `<unit>.test.mjs` next to the existing test tree; fixtures under `tests/fixtures/connect/`.
- Every changed source unit carries `// REQ-00N` immediately above the relevant export or branch.
- No secrets in fixtures; use `test-token` / `test-tenant` placeholders.

## Boundaries

- `packages/connector` does not import `apps/web` or `apps/mcp`.
- `apps/web` does not write client configs; it only calls the Connect API and renders state.
- Server code never receives config contents or backup paths.
- Adapters receive `AdapterContext`; they do not create their own tokens or HTTP clients.
- Installer code does not contain client-specific logic beyond launching the Connector.

## Configuration

- Connector data: `%LOCALAPPDATA%\Relay\` (logs, backups, install metadata).
- No machine-wide writes; no admin requirement.
- Relay API base URL is compiled or supplied by the signed deep link; no user-editable arbitrary endpoint.
- Token is memory-only; never written to disk by the Connector.

## Change rule

Folder/interface changes after G2 require a contract CR. Adding an adapter file is a CR unless the client is already in the matrix and the adapter interface is unchanged.
