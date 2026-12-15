# Architecture — Walking-Skeleton Test

## Slice

Browser → Connect Session API → `relay://connect` → Connector → Claude Desktop config → Relay MCP verify → web Connected.

## Steps

1. Web creates a `ConnectSession` for tenant T and returns `sessionId`, scoped token, deep link.
2. `relay://connect?session=...` starts the Connector.
3. Connector fetches `/api/connect/session/:id` with the scoped token.
4. Connector detects Claude Desktop from its config path.
5. Consent page lists Claude Desktop as Auto.
6. Installer plan: backup config → add Relay entry → restart Claude Desktop.
7. Connector posts `ReportResult` with `state=connected`, `stage=verify` only after verification.
8. Verify API calls Relay MCP `initialize` and `tools/list` with the scoped token.
9. Web polls the session and renders **Connected** for Claude Desktop.
10. Disconnect removes Relay’s entry and preserves other servers.

## Contract walk

| WP | Uses | Contract change needed? |
|---|---|---|
| WP-01 | `CreateSessionRequest/Response`, `SessionLookupResponse` | No |
| WP-02 | `SessionLookupResponse`, `ConnectorPlan`, deep-link format | No |
| WP-03 | `ClientAdapter`, `DetectedClient`, `PlannedAction`, `ReportResultRequest`, `VerifyRequest` | No |
| WP-04 | Same adapter contract for Cursor/Claude Code | No; if CLI needs a new result field, CR |
| WP-05 | `ClientCapability`, `TerminalState` | No |
| WP-06 | `ClientRowState`, `TerminalState` | No |
| WP-07 | `VerifyResponse`, error codes | No |
| WP-08 | Installer/deep-link contract only | No |
| WP-09 | All of the above, read-only | No |

## Preconditions

- G2 passed; architecture frozen.
- Test tenant and staging MCP endpoint available.
- Claude Desktop fixture config with at least one unrelated server.
- Windows test VM or disposable local environment.

## Pass criteria

- The sequence completes on a clean Windows 11 VM.
- Config backup exists and parses.
- Relay entry is present; unrelated server is preserved.
- `initialize` and `tools/list` succeed.
- Web displays Connected only after step 8.
- Disconnect removes only Relay’s entry.
- No token appears in logs or config.

## Failure to expect

If Claude Desktop cannot restart programmatically, the Connector must return **Guided: restart Claude Desktop**, not Connected. If the config cannot be written, it must return **Failed** after restoring the backup. If `tools/list` fails, it must not show Connected.

## Result

Pending execution at WP-03/WP-06/WP-07. This is a design-time walk; no product code has been run.
