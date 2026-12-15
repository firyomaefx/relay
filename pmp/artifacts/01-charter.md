# Charter — Relay One-Click MCP Connector

**Project:** Relay One-Click MCP Connector  
**Project ID:** RELAY-CONNECT-01  
**Gate holder:** Firdaus (human)  
**Executor:** DeepSeek Harness Lead  
**Date:** 7 November 2026

## Purpose

Relay currently presents a catalog of MCP clients with Connect and Copy config buttons, but users can finish with nothing connected. This project gives Relay one honest connection flow: detect what is installed, configure what can be configured, guide what cannot, and verify every result.

## SMART objectives

| # | Objective | Measure | Target | Deadline |
|---|---|---|---|---|
| O1 | Replace the catalog with one Connect Relay entry point | Connect buttons that end in a terminal state | 100% | G3 |
| O2 | Automate the highest-value desktop clients | Claude Desktop, Cursor, Claude Code connected with one approval | 3 clients | WP-03 accept |
| O3 | Give every remaining client a truthful path | Guided, Manual or Unsupported state for each listed client | 100% of matrix | WP-04/05 accept |
| O4 | Prove the connection works | Relay MCP `initialize` + `tools/list` success for every connected client | 100% | WP-07 accept |
| O5 | Prove the whole flow on a clean machine | Clean Windows VM cold-start connect, disconnect, reconnect | Pass | G4 |

## High-level scope

- One **Connect Relay** entry point.
- A signed Windows Connector launched by `relay://connect`.
- One-time, short-lived, scoped connect sessions.
- Auto adapters for Claude Desktop, Cursor and Claude Code.
- Guided/manual paths for Codex, VS Code, DeepSeek Harness, Grok/Grokbot, ChatGPT, n8n and other CLI/Desktop clients.
- Config backup, atomic write, rollback and clean disconnect.
- MCP verification and per-client status.
- Installer, uninstaller and operator documentation.

## Explicit non-goals

- macOS or Linux.
- Installing third-party client applications.
- A Relay-owned desktop chat app.
- Changes to publishing, provider OAuth, billing or waitlist.
- Auto claims for clients without a proven install path.
- Paid infrastructure or paid model calls.
- Features not traceable to a REQ-ID.

## Success criteria

| Charter outcome | Done means |
|---|---|
| One entry point | No eight-card catalog as the primary setup UI |
| One approval for Auto clients | Claude Desktop, Cursor and Claude Code configured after one consent |
| No dead ends | Every matrix row ends Connected, Guided, Copied or Unsupported |
| Verified connection | MCP `initialize` and `tools/list` pass for every Connected row |
| Clean-machine proof | Cold-start acceptance passes on a clean Windows VM |
| Safe manual path | Manual prompt/config uses a scoped short-lived token, never the owner token |

## Assumptions

1. Claude Desktop and Cursor expose stable local config paths during the project window.
2. Claude Code exposes a supported CLI command for MCP registration.
3. At least one other client (Codex or VS Code) has a usable local install path.
4. Windows users can install a small signed or clearly explained unsigned Connector.
5. A browser deep link can hand off to the Connector; if not, a download + launch fallback is acceptable.
6. The existing Relay MCP endpoint and connect-token system can be extended without changing publishing behavior.

## Constraints

- Browser sandbox: no native app enumeration or file writes from the web page.
- Windows-first; protocol registration and SmartScreen behavior must be tested.
- Each client's config format and reload behavior is different.
- No owner token in prompts, logs or URLs.
- 150,000 token budget; 22,500 reserve; 10 working days.
- Code signing certificate may not exist; unsigned build must be documented.

## Top five risks

| ID | Risk | P | I | Score | Response |
|---|---|---:|---:|---:|---|
| R-01 | A client has no stable MCP install path, but is marketed as Auto | 4 | 4 | 16 | WP-00 compatibility spike; downgrade to Guided/Manual/Unsupported |
| R-02 | Windows protocol registration or SmartScreen blocks the Connector | 4 | 3 | 12 | Installer registers HKCU; clean-VM test; manual launch fallback |
| R-03 | Config write corrupts an existing client configuration | 3 | 5 | 15 | Backup, atomic write, rollback, dry-run detection |
| R-04 | Connect token leaks through a copied prompt or log | 3 | 5 | 15 | One-time scoped token; expiry; redaction; no owner token |
| R-05 | Scope creep to every client and every platform | 5 | 4 | 20 | Tiered matrix, explicit non-goals, CR required for additions |

## Milestones

| Milestone | Gate | Exit |
|---|---|---|
| Intake approved | G0 | Scope, budget and client tiers agreed |
| Charter approved | G1 | Objectives, risks and stakeholders agreed |
| Plan and architecture frozen | G2 | Requirements, WBS, contracts, token plan approved; code allowed |
| Each work package accepted | WP-Accept | Acceptance evidence recorded |
| Release candidate | G3 | Must-WPs pass, regression and trace audit clean |
| Acceptance | G4 | Clean Windows VM acceptance signed off |
| Closure | G5 | Handover, lessons learned, Jev end gate |

## Budget summary

| Bucket | Tokens |
|---|---:|
| Init + G0/G1/G2 | 22,500 |
| Execution | 82,500 |
| Monitoring/control | 15,000 |
| Closing | 7,500 |
| Reserve | 22,500 |
| **Total** | **150,000** |

## Priority question

If only one requirement could ship, the priority is: **Claude Desktop auto-connect with a verified Relay MCP handshake.**

If three could ship: **Claude Desktop + Cursor auto-connect + the manual prompt/config path for all remaining clients.**

This is recorded as the default; the gate holder may change it at G1.

## Approval

Gate G1 is proposed only after the charter and stakeholder register are written. The human gate holder approves with `/pmp approve G1`.
