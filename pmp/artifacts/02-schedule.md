# Schedule — Relay One-Click MCP Connector

## Calendar assumption

Start: **Monday 9 November 2026**  
Finish: **Friday 20 November 2026**  
Ten working days. No work scheduled on weekends.

Planning is complete before Day 1; G2 must pass before WP-01 begins.

## Work-package schedule

| Day | Date | Work | Gate / output |
|---|---|---|---|
| — | Fri 6 Nov | G0 intake, G1 charter | G0, G1 passed |
| — | Fri 6 Nov | Requirements, scope, WBS | planning artifacts |
| 1 | Mon 9 Nov | G2 review; WP-00 compatibility spike | G2 passed; client matrix |
| 2 | Tue 10 Nov | WP-01 connect session + scoped token | WP-01 accept |
| 3 | Wed 11 Nov | WP-02 connector shell + protocol + installer skeleton | WP-02 accept |
| 4 | Thu 12 Nov | WP-03 auto framework + Claude Desktop | WP-03 accept; walking skeleton |
| 5 | Fri 13 Nov | WP-04 Cursor + Claude Code | WP-04 accept |
| 6 | Mon 16 Nov | WP-05 guided/manual matrix + generator | WP-05 accept |
| 7 | Tue 17 Nov | WP-06 web Connect UX + status + disconnect | WP-06 accept |
| 8 | Wed 18 Nov | WP-07 verification, failure, redacted logs | WP-07 accept |
| 9 | Thu 19 Nov | WP-08 packaging, installer, uninstaller | WP-08 accept |
| 10 | Fri 20 Nov | WP-09 clean-VM acceptance; G3/G4/G5 | acceptance report; gates |

## Critical path

`WP-00 → WP-01 → WP-02 → WP-03 → WP-04 → WP-05 → WP-06 → WP-07 → WP-08 → WP-09`

Every WP is on the critical path because the same executor runs one WP at a time and each WP consumes the previous contract. There is **zero schedule float**.

## Vertical slices

### Slice 1 — walking skeleton

WP-01 + WP-02 + WP-03 + minimal status:

- browser creates session,
- `relay://` opens Connector,
- Claude Desktop is detected,
- consent is shown,
- config is written,
- Relay MCP `initialize`/`tools/list` succeeds,
- web shows Connected.

This proves the riskiest integration before adding clients.

### Slice 2 — second client

WP-04 adds Cursor and Claude Code through the same adapter interface. If the interface cannot absorb them without a contract change, stop and raise a CR.

### Slice 3 — no dead ends

WP-05 adds the matrix and generated prompts/configs for Codex, VS Code, DeepSeek Harness, Grok/Grokbot, ChatGPT, n8n and generic clients.

### Slice 4 — user surface

WP-06 turns the result into one entry point, per-client states, disconnect and repair.

### Slice 5 — proof

WP-07 adds MCP verification and failure evidence. WP-08 packages. WP-09 proves on clean VMs.

## Milestones

| Milestone | Date | Exit criterion |
|---|---|---|
| M0 — Planning frozen | 9 Nov | G2 passed; contracts and WBS locked |
| M1 — Walking skeleton | 12 Nov | Claude Desktop connects and verifies end-to-end |
| M2 — Multi-client | 13 Nov | Cursor and Claude Code connect through same interface |
| M3 — No dead ends | 16 Nov | Every matrix client has a terminal state and artifact |
| M4 — Verified UX | 18 Nov | Web shows verified states; disconnect/repair works |
| M5 — Release candidate | 19 Nov | Installer/uninstaller pass; G3 ready |
| M6 — Acceptance | 20 Nov | Clean-VM acceptance; G4/G5 ready |

## Schedule risks and responses

| Risk | Trigger | Response |
|---|---|---|
| WP-00 finds fewer Auto clients than planned | A matrix row lacks a stable install path | Downgrade to Guided/Manual; do not spend WP-03/04 budget on it |
| Claude Desktop config changes | Detection or parse fails | Adapter version check; fallback to Guided; raise risk |
| Protocol/installer blocked by Windows | Clean-VM `relay://` fails | Manual-launch fallback; keep WP-02 within budget |
| WP slips > 1 day | SPI < 1.0 at daily check | Drop Could items first: n8n workflow polish, generic template extras; protect Must clients |
| Token spend > 80% | Running total | Stop, re-plan, descope Could/Should; do not silently overrun |

## Schedule-control rules

- Status after every WP with SPI and remaining days.
- Any slip of one day is reported the same day.
- A slip of two days triggers a re-plan before the next WP.
- Adding a client or platform is a CR, not a schedule adjustment.
- The deadline is **20 November 2026**; if the critical path cannot hold, escalate before cutting a Must requirement.
