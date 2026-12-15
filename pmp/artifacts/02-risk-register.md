# Risk Register — Relay One-Click MCP Connector

Scoring: probability 1–5 × impact 1–5. Owner is the person accountable for the response, not the person who notices the risk.

| ID | Risk | Cause | P | I | Score | Response | Trigger | Owner | Status |
|---|---|---|---:|---:|---:|---|---|---|---|
| R-01 | A client has no stable MCP install path, but is shipped as Auto | Assumption instead of evidence | 4 | 4 | 16 | WP-00 proves each client; downgrade to Guided/Manual/Unsupported; no Auto claim without evidence | WP-00 cannot find a config path or CLI | Lead | Open |
| R-02 | Connector config write corrupts an existing client config | Non-atomic write, bad merge, missing backup | 3 | 5 | 15 | Backup before write; atomic replace; parse-back; rollback on any failure; fixture tests | Config parse fails after write, or user reports missing servers | Lead | Open |
| R-03 | Windows blocks `relay://` or SmartScreen blocks the installer | Protocol registration, unsigned binary, AV | 4 | 3 | 12 | HKCU registration; manual-launch fallback; clean-VM test; documented unsigned warning | `relay://` does not open on clean VM | Lead | Open |
| R-04 | Connect token leaks through prompt, log or URL | Token copied into manual artifact; verbose logging | 3 | 5 | 15 | One-time ≤15-min scoped token; redaction tests; no owner token; log review | Token appears in fixture, log or copied prompt | Lead | Open |
| R-05 | Scope creep to all clients and both platforms | User asks for “just one more” during execution | 5 | 4 | 20 | Frozen matrix; CR required; Icebox; gate holder approval | New client/platform requested after G2 | Firdaus / Lead | Open |
| R-06 | Architecture change after G2 | Adapter interface cannot absorb Cursor/Claude Code | 3 | 4 | 12 | Walking skeleton first; contract review at G2; CR if interface must change | WP-04 needs a contract edit | Lead | Open |
| R-07 | Hallucinated client API behaviour | Docs differ from actual app; no version pin | 3 | 4 | 12 | WP-00 evidence; version detection; test on real app; guided fallback | Detection succeeds but registration fails | Lead | Open |
| R-08 | Token budget overrun | Rework, repeated GUI debugging, scope creep | 4 | 4 | 16 | Per-WP budget; 70/80% alerts; stop after two failed loops; descope Could first | Spend ≥105k or WP overrun >20% | Lead | Open |
| R-09 | Context loss across turns | Long project, many artifacts | 3 | 3 | 9 | Context packs; `nextAction`; state/artifacts as source of truth; one WP per turn | WP starts without its context pack | Lead | Open |
| R-10 | Clean-VM acceptance cannot run | No VM, no install rights, time | 3 | 4 | 12 | Reserve VM early; disposable local VM; record limitation; do not substitute dev machine | VM unavailable at WP-09 | Firdaus / Lead | Open |
| R-11 | False “Connected” state | UI trusts config write, not MCP handshake | 3 | 5 | 15 | Verification is a REQ; `initialize` + `tools/list` required; no UI-only success | Connected shown without verify result | Lead | Open |
| R-12 | Client update breaks adapter mid-project | Vendor changes config format/reload behaviour | 4 | 4 | 16 | Version detection; explicit failure; Guided fallback; no silent overwrite | Adapter fixture or real app fails after update | Lead | Open |
| R-13 | Paid dependency or model call appears silently | Convenience library or hosted API added | 2 | 4 | 8 | Procurement gate; no new paid service; CR required | New dependency not in procurement plan | Lead | Open |
| R-14 | Rate limit or antivirus blocks the flow | Client/OS security policy | 2 | 3 | 6 | Retry/backoff; clear error; document AV exclusion only if safe; no bypass | 429/403 or AV quarantine | Lead | Open |
| R-15 | Untestable acceptance criterion | Vague “works” statement | 2 | 4 | 8 | Given/When/Then required; reject vague REQ at G2 | Reviewer cannot write a test | Lead | Open |

## Risks scoring ≥15 and their status

| Risk | Score | Response status |
|---|---:|---|
| R-01 client tier | 16 | Response defined; WP-00 must close |
| R-02 config corruption | 15 | Response defined; tests in WP-03/04 |
| R-04 token leak | 15 | Response defined; redaction tests in WP-07 |
| R-05 scope creep | 20 | Response defined; CR gate active |
| R-08 token overrun | 16 | Response defined; 70/80% controls |
| R-11 false Connected | 15 | Response defined; verification in WP-07 |
| R-12 client update | 16 | Response defined; version detection |

No score ≥15 is left without a response. Residual risk is accepted only at G2 by the human.

## Risk review cadence

- Review at every WP status.
- Re-score at G2 and G3.
- Any trigger fired is reported the same day.
- A new risk with score ≥15 requires a response before the next WP starts.
