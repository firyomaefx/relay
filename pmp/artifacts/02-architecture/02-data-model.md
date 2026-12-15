# Architecture — Data Model

## ConnectSession

| Field | Type | Notes |
|---|---|---|
| `id` | string | `cs_<random>`; public to browser/connector |
| `tenantId` | string | Customer/tenant binding |
| `tokenHash` | string | SHA-256 of scoped token; plaintext never stored |
| `createdAt` | ISO string | creation time |
| `expiresAt` | ISO string | ≤15 minutes |
| `usedAt` | ISO string \| null | set on first consume |
| `requestedClients` | `ClientId[]` | optional filter |
| `status` | `pending` \| `consumed` \| `expired` \| `cancelled` | lifecycle |

Invariants: single use; tenant-bound; token plaintext returned once; no owner token.

## ClientCapability

| Field | Type | Notes |
|---|---|---|
| `id` | `ClientId` | stable kebab id |
| `displayName` | string | UI label |
| `tier` | `auto` \| `guided` \| `manual` \| `unsupported` | source of truth |
| `detect` | object \| null | path/CLI/version detection |
| `install` | object \| null | config write or CLI command |
| `verify` | object | verify method |
| `reason` | string \| null | required when unsupported |
| `officialUrl` | string \| null | install/help link |

Invariants: one tier per client; no `auto` without an install and verify method; `unsupported` requires a reason.

## ConnectionResult

| Field | Type | Notes |
|---|---|---|
| `sessionId` | string | FK to ConnectSession |
| `clientId` | `ClientId` | matrix row |
| `state` | `connected` \| `guided` \| `copied` \| `not-installed` \| `failed` \| `unsupported` | one terminal state |
| `stage` | `detect` \| `consent` \| `backup` \| `write` \| `reload` \| `verify` \| `done` | last stage reached |
| `detail` | string | human-readable, no secrets |
| `errorCode` | string \| null | from error enum |
| `verifiedAt` | ISO string \| null | set only after MCP verify |
| `createdAt` | ISO string | |

## ConnectorPlan

| Field | Type | Notes |
|---|---|---|
| `sessionId` | string | |
| `detected` | `DetectedClient[]` | id, version, path/CLI, confidence |
| `selected` | `ClientId[]` | user-selected |
| `actions` | `PlannedAction[]` | backup, write, cli, reload, verify |

## ClientConfigBackup

| Field | Type | Notes |
|---|---|---|
| `clientId` | `ClientId` | |
| `originalPath` | string | allowlisted path |
| `backupPath` | string | `%LOCALAPPDATA%\Relay\backups\...` |
| `sha256` | string | original hash |
| `createdAt` | ISO string | |
| `restoredAt` | ISO string \| null | |

## Error codes

`session_expired`, `session_used`, `session_invalid`, `client_not_installed`, `config_not_found`, `config_invalid_json`, `config_readonly`, `backup_failed`, `write_failed`, `cli_missing`, `reload_failed`, `verify_failed`, `verify_timeout`, `token_scope`, `unsupported_client`, `consent_cancelled`.

## Retention

- Session: 24 hours after expiry/use, then deleted.
- Result: retained with tenant connection history; no config contents.
- Backup: kept until successful disconnect/repair or 30 days; local only.
- Logs: no token values; retain 30 days.
