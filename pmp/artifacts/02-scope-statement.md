# Scope Statement — Relay One-Click MCP Connector

## Product scope

Relay will provide one **Connect Relay** entry point for Windows users. The flow detects supported MCP clients, configures the ones with a proven install path after one approval, gives every remaining client a Guided, Manual or Unsupported outcome, and verifies the Relay MCP connection.

The Connector is the local executor. The Relay web app is the entry point and status surface. The existing remote MCP endpoint and connect-token system are extended with a one-time connect session; publishing behavior is unchanged.

## In scope

- One primary Connect Relay action; the client grid becomes result/setup detail.
- One-time, short-lived, scoped connect session.
- `relay://connect` handoff with manual-launch/download fallback.
- Windows Connector: detection, consent, backup, config write/CLI call, reload, rollback, disconnect.
- Auto tier: Claude Desktop, Cursor and Claude Code.
- Guided/Manual tier: Codex, VS Code, DeepSeek Harness, Grok/Grokbot, ChatGPT, n8n and other CLI/Desktop clients.
- Per-client terminal state: Connected, Guided, Copied, Not installed, Failed, Unsupported.
- MCP verification: `initialize` and `tools/list`.
- Installer, uninstaller, logs with secret redaction.
- Clean Windows VM acceptance.

## Deliverables

| ID | Deliverable | Traces to |
|---|---|---|
| D1 | Connect session API and scoped token | REQ-002, REQ-030 |
| D2 | Windows Connector + `relay://` handler + installer | REQ-003, REQ-021, REQ-027 |
| D3 | Auto adapters: Claude Desktop, Cursor, Claude Code | REQ-006, REQ-007, REQ-008 |
| D4 | Guided/manual matrix and adapters | REQ-009 to REQ-015, REQ-022, REQ-023 |
| D5 | Consent, status and disconnect UI | REQ-001, REQ-005, REQ-017, REQ-018 |
| D6 | Verification and failure handling | REQ-016, REQ-019, REQ-020, REQ-024 |
| D7 | Acceptance report and handover | REQ-025, REQ-026, REQ-028, REQ-029 |

## Acceptance summary

- A clean Windows VM completes one-click connect for Claude Desktop and Cursor, and a guided/manual path for every other matrix client.
- Every row ends in exactly one terminal state; no Connect action returns to an unchanged screen.
- Relay MCP `initialize` and `tools/list` succeed for every Connected row.
- Disconnect removes only Relay’s entry; reconnect is idempotent.
- No owner token appears in prompts, logs or URLs.

## Exclusions

- macOS and Linux.
- Auto-install of third-party client applications.
- A Relay-owned desktop chat app.
- Changes to publishing, provider OAuth, billing or waitlist.
- Auto tier for ChatGPT, Grok/Grokbot, n8n or any client without a proven install mechanism.
- Paid infrastructure or paid model calls.
- Any feature not traceable to a REQ-ID.

## Assumptions

1. Claude Desktop and Cursor have stable local config paths during the project window.
2. Claude Code has a supported MCP CLI.
3. At least one of Codex or VS Code has a usable local install path.
4. Windows users accept a small Connector install; unsigned build is documented if no certificate.
5. Relay’s existing MCP endpoint can add a verification call without changing publishing.

## Constraints

- Browser cannot enumerate apps or write configs; Connector is mandatory.
- Windows 10/11 and current Chrome/Edge first.
- No owner token in prompts/logs; scoped tokens only.
- 150,000 token budget, 10 working days, no paid dependency.
- Contracts are frozen at G2; changes require an approved CR.

## Scope-control rule

**Anything not traceable to a REQ-ID is out of scope.** A new client, platform, paid dependency, contract change or acceptance criterion requires a Change Request. “While we’re here” work goes to `pmp/icebox.md`.
