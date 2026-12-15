# Stakeholder Register — Relay One-Click MCP Connector

| Stakeholder | Role | Interest | Influence | Needs | Engagement |
|---|---|---|---|---|---|
| Firdaus | Requester, product owner, gate holder | Wants one-click connection that actually finishes; protects token budget | H | Working flow, honest states, no dead ends, gate approvals | Approves G0–G5; reviews every gate; final acceptance |
| Relay end user (SME operator) | Primary user | Connect their AI client without reading docs | M | One click, clear consent, visible Connected state, safe disconnect | Usability test in clean-VM acceptance |
| DeepSeek Harness Lead | Executor | Deliver within scope, budget and gates | M | Frozen scope, context packs, verification commands | Executes WPs; reports Done/Next/Needs; never self-approves |
| Claude Desktop / Cursor / Claude Code vendors | External platform owners | Stable config formats; no broken integrations | H | Correct config usage, no undocumented hacks | WP-00 spike; version detection; fallback when formats change |
| Other MCP client vendors (Codex, VS Code, Grok, ChatGPT, n8n, DeepSeek Harness) | External platform owners | Their users can connect or get an honest manual path | M | Truthful tiering; no unsupported Auto claim | Compatibility matrix; Guided/Manual/Unsupported labels |
| Relay support/operator | First-line support | Fewer “Connect does nothing” tickets | M | Clear status, logs, repair/disconnect instructions | Handover guide; support runbook |
| Security/privacy reviewer | Reviewer | Tokens and local config changes are safe | M | Scoped short-lived tokens, redaction, rollback, least privilege | Review token flow and config writes at G2 and G3 |
| Windows/installer owner | Build/release | Installer, protocol registration and signing work | M | Test matrix, signing path, uninstaller | Signs or documents unsigned build; clean-VM test |

## Executor limits

The DeepSeek Harness Lead may:

- read and write only the files named in the active WP card;
- run verification commands and clean-VM checks;
- propose gates and WP acceptance with evidence.

The Lead may not:

- approve a gate;
- change the frozen scope or contracts without a CR;
- add a dependency, paid service or client outside the matrix;
- claim a client is Auto without WP-00 evidence;
- put an owner token in a prompt, log or document.

## Escalation

Escalate to Firdaus when:

1. A client has no supported install path and the tier must change.
2. A contract or data model change is needed.
3. A WP fails verification twice.
4. Token spend reaches 80% of budget.
5. Code signing, SmartScreen or antivirus blocks the installer.
6. A security issue could expose a token or corrupt a client config.

Format: **Situation · Options · Recommendation · Impact**.
