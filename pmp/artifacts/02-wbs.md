# WBS and Dictionary — Relay One-Click MCP Connector

## 100% rule

The work packages below cover every in-scope deliverable and every Must/Should requirement in `02-requirements.md`. Anything not listed is out of scope or belongs in `pmp/icebox.md`.

## Work package list

| WP | Name | Depends on | REQ coverage | Token estimate | Context fit |
|---|---|---|---|---|---|
| WP-00 | Client compatibility spike | — | REQ-004, REQ-009–015, REQ-022, REQ-023 | 6,000 | 1 matrix, evidence notes; no product code |
| WP-01 | Connect session + scoped token | WP-00 | REQ-002, REQ-003, REQ-030 | 6,000 | 1 API surface, 2 tests |
| WP-02 | Connector shell + protocol + installer skeleton | WP-01 | REQ-003, REQ-021, REQ-027 | 10,000 | 1 executable, 1 installer script, 2 tests |
| WP-03 | Auto framework + Claude Desktop adapter | WP-02, WP-00 | REQ-006, REQ-019, REQ-024 | 9,000 | 1 adapter interface, 1 config adapter, rollback tests |
| WP-04 | Cursor + Claude Code adapters | WP-03 | REQ-007, REQ-008 | 9,000 | 2 adapters, 2 integration tests |
| WP-05 | Guided/Manual matrix + prompt/config generator | WP-00, WP-01 | REQ-009–015, REQ-022, REQ-023 | 10,000 | 1 matrix, 1 generator, 3 fixtures |
| WP-06 | Web Connect UX + status + disconnect | WP-02, WP-03, WP-04, WP-05 | REQ-001, REQ-005, REQ-017, REQ-018 | 10,000 | 1 page, 1 state machine, 2 UI tests |
| WP-07 | Verification, failure handling and redacted logs | WP-03, WP-04 | REQ-016, REQ-019, REQ-020, REQ-024, REQ-030 | 8,000 | 1 verify module, 1 log redactor, failure tests |
| WP-08 | Packaging, installer, uninstaller, signing path | WP-02, WP-06 | REQ-021, REQ-027 | 8,000 | 1 installer, 1 uninstaller, 1 release note |
| WP-09 | Clean-VM acceptance, docs, handover | All | REQ-025, REQ-026, REQ-028, REQ-029 | 6,500 | 1 acceptance report, 1 runbook, test matrix |
|  | **Total** |  |  | **82,500** | Each WP ≤ 8k context and ≤ 400 changed lines |

## WBS dictionary

### WP-00 — Client compatibility spike

**Purpose:** replace assumptions with evidence. Determine, for each matrix client, whether a stable local MCP install path exists and which tier is truthful.

**Work:**
- Inspect official docs and, where safe, local config paths for Claude Desktop, Cursor, Claude Code, Codex, VS Code, DeepSeek Harness, Grok/Grokbot, ChatGPT, n8n and generic clients.
- Record detection path, install mechanism, reload/restart behavior, auth support, failure mode and evidence link.
- Produce the client capability matrix that drives all later UI and code.

**Acceptance:** every matrix row has a tier, a mechanism or an explicit Unsupported reason, and a source/evidence note. No product code.

**Context/estimate:** 6,000 tokens; no changed product lines.

### WP-01 — Connect session and scoped token

**Purpose:** create the one-time handoff between Relay web and the Connector.

**Work:**
- Add `connect_session` create/read/consume API.
- Issue a one-time scoped token with ≤15-minute expiry and tenant binding.
- Add verification endpoint authentication using that token, never the owner token.
- Tests: single use, expiry, wrong tenant, replay.

**Acceptance:** Given a session, when created, then it is single-use and expires; when consumed twice, then the second use fails; when verification runs, then the scoped token is sufficient.

**Context/estimate:** 6,000 tokens; ≤250 lines.

### WP-02 — Connector shell, protocol and installer skeleton

**Purpose:** make `relay://connect` launch a local Connector that can fetch a session and serve a consent page.

**Work:**
- Single-instance executable, `relay://` argument parsing.
- Local loopback consent server with random port and origin check.
- HKCU protocol registration and uninstall path.
- Manual-launch/download fallback contract.
- Smoke tests for protocol and session fetch.

**Acceptance:** Given the protocol is registered, when `relay://connect?session=...` opens, then the Connector starts once and shows the session; given no protocol, then the web fallback is shown.

**Context/estimate:** 10,000 tokens; ≤400 lines.

### WP-03 — Auto framework and Claude Desktop adapter

**Purpose:** first walking-skeleton auto connection.

**Work:**
- Adapter interface: detect, plan, install, verify, remove, rollback.
- Claude Desktop config path detection, JSON backup, atomic write, Relay entry, restart.
- Failure handling for missing/parse-invalid config.
- Tests with fixture configs and rollback.

**Acceptance:** Given Claude Desktop installed, when approved, then Relay is present, app restarts, and backup/rollback works; given malformed config, then no overwrite occurs.

**Context/estimate:** 9,000 tokens; ≤350 lines.

### WP-04 — Cursor and Claude Code adapters

**Purpose:** prove the adapter interface generalizes beyond one client.

**Work:**
- Cursor MCP config detection, backup, write, reload guidance.
- Claude Code `mcp add` invocation and `mcp list` verification.
- Version/availability detection.
- Integration tests and fixture configs.

**Acceptance:** Given either client installed, when approved, then Relay is registered and verified; if the CLI or config is unavailable, then a truthful Guided/Failed state is returned.

**Context/estimate:** 9,000 tokens; ≤400 lines.

### WP-05 — Guided/Manual matrix and generator

**Purpose:** ensure no client is a dead end.

**Work:**
- Single source-of-truth matrix for all clients and tiers.
- Prompt/config generator for Guided/Manual clients using a scoped token.
- n8n workflow snippet; generic CLI/Desktop template.
- Unsupported reason copy and no-Connect rendering.
- Snapshot tests for generated artifacts and token redaction.

**Acceptance:** Given any matrix client, when opened, then it has exactly one terminal path and one copyable artifact or an explicit unsupported reason; no owner token appears.

**Context/estimate:** 10,000 tokens; ≤400 lines.

### WP-06 — Web Connect UX and status

**Purpose:** replace the catalog with one entry point and a result list.

**Work:**
- Connect Relay action, consent handoff, loading/expired/cancelled states.
- Per-client result list: Connected, Guided, Copied, Not installed, Failed, Unsupported.
- Disconnect and repair actions.
- Keyboard and text status.
- UI tests with mocked Connector responses.

**Acceptance:** Given the Accounts page, when it loads, then one primary Connect action exists; when the flow ends, then every row has one state and a next action; disconnect works.

**Context/estimate:** 10,000 tokens; ≤400 lines.

### WP-07 — Verification, failure and redacted logs

**Purpose:** prove “Connected” means the Relay MCP endpoint answered.

**Work:**
- `initialize` + `tools/list` verification.
- Per-client verification result storage.
- Log redaction for tokens/secrets.
- Repair flow: restore backup, retry, report.
- Failure tests for timeout, bad token, invalid config, app restart failure.

**Acceptance:** Given a configured client, when verification runs, then both MCP calls succeed and the result is stored; given a failure, then the exact stage is reported and no secret is logged.

**Context/estimate:** 8,000 tokens; ≤350 lines.

### WP-08 — Packaging, installer and uninstaller

**Purpose:** make the Connector installable and removable on Windows.

**Work:**
- Installer with protocol registration, per-user install, version metadata.
- Uninstaller removes handler and files; leaves client configs unless user chose cleanup.
- Signing path or documented unsigned warning.
- Release note and checksum.

**Acceptance:** Given a clean VM, when installed, then `relay://` works; when uninstalled, then handler/files are gone; no admin-only writes.

**Context/estimate:** 8,000 tokens; ≤300 lines + packaging scripts.

### WP-09 — Clean-VM acceptance and handover

**Purpose:** prove the charter outcomes.

**Work:**
- Clean Windows 10 and 11 VM runs.
- Claude Desktop + Cursor auto; Claude Code CLI; every remaining client terminal state.
- Disconnect/reconnect, failure injection, 60-second timing.
- Acceptance report and operator runbook.

**Acceptance:** all charter done-means pass; zero open Sev-1/2; report and runbook written.

**Context/estimate:** 6,500 tokens; docs + test evidence, no product feature code.

## Dependency order

`WP-00 → WP-01 → WP-02 → WP-03 → WP-04 → WP-05 → WP-06 → WP-07 → WP-08 → WP-09`

WP-05 may start after WP-00/WP-01 in parallel with WP-03/04, but WP-06 waits for the matrix and adapter contracts. WP-08 may start after WP-02. WP-09 is last.

## Work-package rules

- One WP per turn; no two WPs in one turn.
- Each WP gets a context pack ≤8k tokens and a file list before coding.
- Each WP must fit ≤400 changed lines; split if larger.
- No WP may add a dependency, client or contract not in the plan.
- Every changed unit carries a `// REQ-00N` tag.
- A WP is accepted only with test evidence and no open Sev-1/2.
- Two failed verification loops stop the WP and escalate.
