# Architecture — System Context and Components

## Context

```
User browser
  │  clicks Connect Relay
  ▼
Relay Web (relay.duitpoket.fun)
  │  POST /api/connect/session  (tenant session)
  │  opens relay://connect?session=...
  ▼
Relay Connector (Windows, local)
  │  GET session, detect clients, consent
  ├── writes/updates client config or runs client CLI
  ├── restarts/reloads the client
  └── POST /api/connect/result + verify
        │
        ▼
Relay API / MCP endpoint (cloud-mcp.duitpoket.fun/mcp)
  │  initialize + tools/list
  ▼
Client app (Claude Desktop, Cursor, Claude Code, etc.)
```

The browser is only the entry point and status surface. The Connector performs local detection and configuration. Relay never receives a client's credentials or config contents.

## Components

| Component | Responsibility | Trust boundary |
|---|---|---|
| Relay Web Connect UI | One Connect action, consent handoff, per-client status, disconnect/repair | Browser; untrusted input |
| Connect Session API | Create one-time scoped session; read/consume; store results | Server; tenant-scoped |
| MCP Verify API | Verify Relay MCP `initialize` + `tools/list` with scoped token | Server; no owner token |
| Connector Core | Protocol handler, session fetch, consent HTTP server, orchestration | Local user; least privilege |
| Client Adapters | Detect, plan, install, verify, remove for each client | Local; per-client config |
| Backup/Rollback | Backup before write; restore on failure | Local; file-level |
| Installer | Per-user install, HKCU `relay://`, uninstall | Local; no admin |
| Capability Matrix | Single source of tier and support per client | Checked-in data |

## Trust boundaries

1. **Browser → Relay:** authenticated console session; connect session is tenant-bound.
2. **Browser → Connector:** only a one-time session id; no owner token.
3. **Connector → Relay:** scoped bearer token; no owner token.
4. **Connector → client config:** local user files; backup, atomic write, explicit path allowlist.
5. **Relay → MCP:** existing tenant auth; verification only.

## Key decisions

- Local Connector is mandatory; browser-only cannot detect or write configs.
- One-time, short-lived, scoped token; never the owner token.
- Tiered matrix: Auto, Guided, Manual, Unsupported.
- Verification is a first-class API, not a UI claim.
- No publishing path is modified.

## Failure boundaries

- Connector missing: download/manual launch.
- Session expired: new session; no stale token.
- Client missing: Not installed.
- Config invalid: backup/restore, Failed.
- App cannot restart: Guided restart.
- MCP verify fails: Failed with stage and retry.
