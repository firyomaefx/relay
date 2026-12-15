# Requirements — Relay One-Click MCP Connector

Status: draft for G2  
Scope source: `00-intake.json`, `01-charter.md`  
Priority: M = Must, S = Should, C = Could, W = Won't (icebox)

## Persona walk-through

**SME owner on Windows, no JSON experience.** Opens Relay Accounts, clicks Connect Relay, sees “Claude Desktop found”, approves once, sees Connected, and asks Claude to list Relay tools. They never open a config file.

**Developer with Cursor.** Clicks Connect, connector detects Cursor, writes `mcp.json`, reloads Cursor, verifies Relay handshake, shows Connected.

**ChatGPT user.** Clicks Connect, sees “ChatGPT needs a manual connector step”, copies one prompt/config, pastes it, returns to Relay and clicks Verify. They are not told ChatGPT is auto-configured.

**Operator supporting a failed customer.** Opens status details, sees whether the failure was detection, config write, app reload or MCP handshake, and can repair or disconnect without editing JSON by hand.

## Data walk-through

1. Web creates a `connect_session` with tenant, one-time token, expiry and requested clients.
2. Browser hands the session ID to the Connector via `relay://connect`.
3. Connector fetches session metadata; it never receives the owner token.
4. Connector detects clients and builds a plan.
5. User approves the plan.
6. Connector backs up config, writes/updates Relay entry, reloads app.
7. Connector calls Relay verification endpoint and records per-client result.
8. Web reads results and shows terminal state.
9. Session token is consumed or expires; no reuse.

## Failure walk-through

- Connector not installed → download page, then retry.
- Protocol handler blocked → manual launch fallback with session code.
- Client not installed → Not installed, with official download link.
- Config path missing → Not installed/Unsupported, not a false success.
- Config invalid JSON → back up, do not overwrite, show repair.
- App cannot restart → Guided “restart this app”, state Waiting.
- MCP handshake fails → Failed with reason and Retry.
- Session expired → new session, no stale token.
- User denies consent → cancelled, nothing changed.
- Disconnect fails → restore backup and report.

## Non-functional sweep

- Security: one-time scoped tokens; no owner token in prompt/log/URL; redact secrets.
- Safety: backup and atomic write; no destructive edit without backup.
- Privacy: logs contain client names and status, not token values or config contents.
- Reliability: idempotent install; reconnect does not duplicate entries.
- Performance: Auto flow under 60 seconds after consent.
- Compatibility: Windows 10/11, current Chrome/Edge.
- Operability: installer, uninstaller, repair, clear logs.
- Accessibility: keyboard-operable consent and status; no color-only state.
- Cost: no paid infrastructure or model calls.

## Pre-mortem

1. We claim Auto for a client that has no stable install path. → WP-00 proves each tier; fallback downgrade.
2. Connector corrupts a user’s Claude config. → backup + atomic write + rollback test.
3. Windows blocks the custom protocol or installer. → HKCU registration, manual launch fallback, clean-VM test.
4. The web shows Connected without an app-level handshake. → verification is a REQ, not a UI label.
5. A copied prompt leaks the owner token. → scoped short-lived token only; redaction.
6. Scope expands to every client. → matrix + CR + non-goals.
7. Client update changes config format. → adapter version checks and explicit failure, not silent overwrite.

## Requirements

| ID | Statement | Source | Priority | Acceptance (Given/When/Then) | Test type | Status |
|---|---|---|---|---|---|---|
| REQ-001 | The system shall provide one primary **Connect Relay** entry point instead of a grid of independent Connect buttons. | Charter O1 | M | Given the Accounts page, when it loads, then one primary Connect Relay action is shown and client cards are results/setup detail, not the starting point. | UI test | Draft |
| REQ-002 | The system shall create a one-time connect session with a scoped, short-lived token and expiry. | Charter, R-04 | M | Given a connect request, when the session is created, then it has a single-use token, tenant scope, and expiry ≤ 15 minutes. | API test | Draft |
| REQ-003 | The system shall hand off from the browser to the Connector using `relay://connect` and provide a manual-launch fallback if the protocol is unavailable. | Charter | M | Given a supported browser, when the user clicks Connect, then the protocol opens; if not, a fallback page with a session code and download is shown. | Integration test | Draft |
| REQ-004 | The Connector shall detect installed supported clients and report each as detected, not installed, or unknown. | Charter O1 | M | Given a Windows machine, when detection runs, then each matrix client has one of those three states with a reason. | Unit + VM test | Draft |
| REQ-005 | The Connector shall show one consent screen listing detected clients, their proposed tier, and exactly what will be changed. | Charter | M | Given detected clients, when consent is shown, then the user can select/deselect each and no config is written before approval. | UI test | Draft |
| REQ-006 | The Connector shall configure Claude Desktop by backing up its config, adding a Relay MCP entry, and restarting the app. | Charter O2 | M | Given Claude Desktop installed and approved, when install runs, then the backup exists, the Relay entry is present, and the app restarts without config corruption. | Integration test | Draft |
| REQ-007 | The Connector shall configure Cursor by backing up and updating its MCP config and triggering reload. | Charter O2 | M | Given Cursor installed and approved, when install runs, then the Relay entry is present and Cursor reloads or shows a clear restart step. | Integration test | Draft |
| REQ-008 | The Connector shall configure Claude Code using its supported CLI, not by editing undocumented files. | Charter O2 | M | Given Claude Code installed and approved, when install runs, then the CLI registration succeeds and `claude mcp list` shows Relay. | CLI test | Draft |
| REQ-009 | The system shall provide a Guided path for Codex with the exact command/config and a Verify action. | Charter O3 | S | Given Codex is detected, when the user opens its card, then a copyable command/config and a Verify button are shown. | UI + manual test | Draft |
| REQ-010 | The system shall provide a Guided path for VS Code using its supported MCP configuration. | Charter O3 | S | Given VS Code is detected, when the user follows the step, then Relay appears in VS Code MCP servers and Verify succeeds. | Integration test | Draft |
| REQ-011 | The system shall provide a Guided path for DeepSeek Harness with its local MCP configuration or prompt. | Charter O3 | S | Given DeepSeek Harness is detected, when the user follows the step, then Relay can be selected as an MCP server and Verify succeeds. | Manual test | Draft |
| REQ-012 | The system shall provide a Guided or Manual path for Grok/Grokbot based on its actual MCP support. | Charter O3 | S | Given Grok/Grokbot is selected, when the user opens it, then the page shows either a verified guided step or an explicit unsupported reason; no dead Connect. | Manual test | Draft |
| REQ-013 | The system shall provide a Guided or Manual path for ChatGPT based on its actual connector/MCP support. | Charter O3 | S | Given ChatGPT is selected, when the user opens it, then the page shows a supported connector step or an explicit unsupported reason. | Manual test | Draft |
| REQ-014 | The system shall provide a Manual path for n8n with one copyable workflow/import instruction. | Charter O3 | C | Given n8n is selected, when the user opens it, then one copy action produces the workflow/config and a Verify action exists. | Manual test | Draft |
| REQ-015 | The system shall provide a generic Manual path for other CLI/Desktop clients with a client-specific prompt or config. | Charter O3 | S | Given an “Other” client, when selected, then the user can generate one prompt/config using a scoped token and copy it. | UI test | Draft |
| REQ-016 | The system shall verify each connected client with MCP `initialize` and `tools/list` against Relay. | Charter O4 | M | Given a client configured, when verification runs, then both calls succeed and the result is stored per client. | Integration test | Draft |
| REQ-017 | The system shall show exactly one terminal state per client: Connected, Guided, Copied, Not installed, Failed, or Unsupported. | Charter O1 | M | Given any client row, when the flow ends, then it has exactly one terminal state and a next action or reason. | UI test | Draft |
| REQ-018 | The system shall disconnect a client by removing only Relay’s entry and restoring/retaining the backup. | Charter | M | Given a connected client, when Disconnect is confirmed, then Relay’s entry is removed and the rest of the config is unchanged. | Integration test | Draft |
| REQ-019 | The system shall repair a failed config write by restoring the backup and reporting the failure. | Charter R-03 | M | Given a write failure, when repair runs, then the backup is restored and the client config is byte-equivalent to before. | Failure test | Draft |
| REQ-020 | The system shall write logs with client names and states but never token values, secrets or full config contents. | R-04 | M | Given a completed flow, when logs are inspected, then no token or secret value appears and status is still diagnosable. | Security test | Draft |
| REQ-021 | The system shall ship an installer that registers `relay://`, and an uninstaller that removes the registration and Connector files. | Charter | M | Given a clean Windows VM, when installed then `relay://` opens; when uninstalled, then the handler and files are removed. | VM test | Draft |
| REQ-022 | The web UI shall not expose a Connect button for a client with no implementable path. | Charter O1 | M | Given a client marked Unsupported, when the page renders, then no Connect button is shown; an explanation is shown instead. | UI test | Draft |
| REQ-023 | The system shall use one client capability matrix as the source of truth for tiers and support. | Charter | M | Given a client row, when the UI renders, then its tier and support label come from the matrix, not duplicated hard-coded copy. | Code review + test | Draft |
| REQ-024 | The system shall make connect/install idempotent and safe to retry. | Charter | M | Given Relay already configured, when Connect runs again, then no duplicate entry is created and the user sees the current state. | Integration test | Draft |
| REQ-025 | The system shall complete an Auto connection in under 60 seconds after consent on the reference VM. | Charter O5 | S | Given a clean VM and one Auto client, when consent is approved, then Connected is shown within 60 seconds. | Performance test | Draft |
| REQ-026 | The system shall work on Windows 10 and 11 with current Chrome or Edge. | Charter | M | Given either OS/browser, when the flow runs, then the supported path completes without browser-specific breakage. | VM matrix | Draft |
| REQ-027 | The Connector shall use least privilege and write only to the current user’s config locations. | Security | M | Given install/connect, when file access is audited, then no admin-only or machine-wide path is written. | Security review | Draft |
| REQ-028 | The system shall be keyboard-operable and show status with text, not color alone. | Accessibility | S | Given keyboard-only use, when navigating consent/status, then all actions are reachable and states are announced in text. | Accessibility test | Draft |
| REQ-029 | The system shall use no paid infrastructure, paid model calls or paid dependency for the core flow. | Intake | M | Given a clean build, when dependencies are reviewed, then no paid service is required for connect/verify. | Procurement review | Draft |
| REQ-030 | The system shall expose a test/verification endpoint that the Connector can call without the owner token. | R-04 | M | Given a connect session, when verification runs, then it authenticates with the scoped token and returns per-client results. | API test | Draft |

## Won't / icebox

- macOS and Linux support.
- Auto-install of Claude Desktop, Cursor, ChatGPT, Grok or any third-party app.
- Auto tier for ChatGPT, Grok/Grokbot, n8n or any client without a proven install mechanism.
- A Relay-owned desktop chat app.
- Changes to publishing, provider OAuth, billing or waitlist.
- Paid code-signing certificate unless separately approved.

## Open questions for G2

1. Is the charter default priority confirmed: one = Claude Desktop auto-connect; three = Claude Desktop + Cursor + manual path for all others?
2. Does Claude Code registration require a project-scoped or user-scoped config? WP-00 must decide.
3. Does ChatGPT currently expose a supported MCP connector path for the target account type? If not, it is Manual/Unsupported, not Auto.
