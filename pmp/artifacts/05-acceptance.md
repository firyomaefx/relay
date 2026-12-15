# Acceptance Record — Relay One-Click MCP Connector

**Date:** 8 November 2026  
**Owner:** Firdaus  
**Scope baseline:** `bc06a9fa5b4b019dc51934cf2289511829e36d7502d7c24242f922c4b9b2908b`

## Accepted

| WP | Result | Evidence |
|---|---|---|
| WP-00 | Accepted | Client matrix, tiers, detection and compatibility spike |
| WP-01 | Accepted | Scoped connect session, one-time token, expiry |
| WP-02 | Accepted | Connector shell, deep link, protocol, manage server |
| WP-03 | Accepted | Claude Desktop adapter with backup/idempotency |
| WP-04 | Accepted | Cursor and Claude Code adapters |
| WP-05 | Accepted | Guided/Manual artifacts for all 11 clients |
| WP-06 | Accepted | One Connect Relay hero, per-client status, Repair, Disconnect |
| WP-07 | Accepted | MCP initialize/tools-list verification, redacted logs |
| WP-08 | Accepted | SEA executable and Inno installer/uninstaller |
| WP-09 | **Accepted with exceptions** | Docs + clean-VM proof; see exceptions |

## Acceptance evidence

- Full suite: **197 passed, 0 failed**.
- TypeScript builds pass for connector, connector-app and web.
- Installer SHA-256: `47680F485F0FB230B07A228E6FCD2473FB7BE50E052C4CC824382937CF5ABB45`.
- Clean GCP Windows Server 2022 VM #1:
  - silent installer exit 0
  - `%LOCALAPPDATA%\Relay\Connector\relay-connector.exe` present
  - HKCU `relay` command points at the installed exe
  - `--help` passes
  - uninstaller exit 0; exe and registry key removed
- Clean GCP Windows Server 2022 VM #2:
  - Node 24.13.1 / Claude Code 2.1.319
  - `claude mcp add --transport http --scope user relay …` succeeded
  - `.claude.json` modified; `claude mcp list` shows Relay as “Needs authentication”
- Both VMs and temporary GCS bucket deleted; no acceptance VM remains.
- Trace audit: 110 files scanned, 110 tagged, 0 untraceable.

## Explicit exceptions (remaining)

1. **REQ-026** — exact Windows 10 passes; **Windows 11** was not tested. GCP public images only provide Windows Server; no Windows 11 image was imported.
2. Publicly trusted **code-signing certificate** — `signtool` is available but no issued certificate is installed. A self-signed certificate would not remove SmartScreen warnings.
3. SEA `--register-protocol` helper still fails on the host with `reg.exe: Access is denied`; the installer registration path is proven.

## Closed after original acceptance

- **REQ-025** — exact Windows 10 host, real production session: Claude Code install 2.0 s; MCP initialize/tools-list 0.4 s with 28 tools; UI 1/1 verified; Connected badge; total 2.4 s.
- **REQ-028** — keyboard-only production pass: 18 unique stops; Connect Relay, Repair, Disconnect, Copy setup reachable; `role=status` + `aria-live=polite`.

## Decision

WP-09 and the overall product are accepted by the owner. Windows 11 and a publicly trusted signing certificate remain external blockers; no claim should state those passed.
