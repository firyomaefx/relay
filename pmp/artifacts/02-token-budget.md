# Token Budget — Relay One-Click MCP Connector

## Total

**150,000 tokens**  
Reserve: **22,500 (15%)**  
Planned spend ceiling before reserve: **127,500**

## Phase allocation

| Phase | Purpose | Tokens | Share |
|---|---|---:|---:|
| Init + G0/G1 | Intake, charter, stakeholders | 4,500 | 3.0% |
| Planning + G2 | Requirements, scope, WBS, schedule, quality, risks, architecture, baseline | 18,000 | 12.0% |
| Execution | WP-00 to WP-09 | 82,500 | 55.0% |
| Monitoring/control | Daily status, WP reviews, gate checks, EVM, rework | 15,000 | 10.0% |
| Closing | Acceptance, handover, lessons learned, G4/G5 | 7,500 | 5.0% |
| Reserve | Unplanned but justified work | 22,500 | 15.0% |
| **Total** |  | **150,000** | **100%** |

## Per-work-package allocation

| WP | Name | Context pack | Expected output | Verification | Planned total |
|---|---|---:|---:|---:|---:|
| WP-00 | Compatibility spike | 2,500 | 2,000 | 500 | 6,000 |
| WP-01 | Connect session + token | 2,500 | 2,500 | 1,000 | 6,000 |
| WP-02 | Connector shell + protocol | 4,000 | 4,000 | 2,000 | 10,000 |
| WP-03 | Auto framework + Claude Desktop | 3,500 | 3,500 | 2,000 | 9,000 |
| WP-04 | Cursor + Claude Code | 3,500 | 3,500 | 2,000 | 9,000 |
| WP-05 | Guided/manual matrix + generator | 4,000 | 4,000 | 2,000 | 10,000 |
| WP-06 | Web Connect UX | 4,000 | 4,000 | 2,000 | 10,000 |
| WP-07 | Verification + failure + logs | 3,000 | 3,000 | 2,000 | 8,000 |
| WP-08 | Packaging + installer | 3,000 | 3,000 | 2,000 | 8,000 |
| WP-09 | Clean-VM acceptance + docs | 2,500 | 2,500 | 1,500 | 6,500 |
|  | **Execution total** |  |  |  | **82,500** |

Each WP fits one context pack ≤8,000 tokens and ≤400 changed lines.

## Cost controls

- **70% spent (105,000):** amber; review remaining WPs and cut Could items first.
- **80% spent (120,000):** stop; re-plan before any new WP. Do not touch reserve without a CR.
- **Per-WP overrun >20%:** stop that WP, write a variance note, ask the human.
- **Two failed verification loops:** stop; no third silent loop.
- **No paid dependency:** any paid service or model call requires a CR and explicit approval.
- **Reserve use:** only for a named risk, with a CR and a revised EAC.

## Measurement

- Actual token spend is recorded after each WP in `04-status/`.
- EVM-lite uses planned tokens as PV/EV and actual spend as AC.
- CPI < 0.9 or SPI < 0.9 triggers a re-plan; CPI/SPI < 0.8 stops execution.
- Closing reconciles actual vs planned; any overspend needs an approved CR.
