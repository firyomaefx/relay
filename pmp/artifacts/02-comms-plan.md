# Communications Plan — Relay One-Click MCP Connector

## Principle

Short, evidence-first updates. No “working on it” messages without a gate, WP or decision attached. The gate holder should be able to read the first line and know whether the project is on track.

## Status cadence

| When | Channel | Content | Max length |
|---|---|---|---|
| Start of each WP | Chat | WP id, REQ coverage, file scope, token estimate | 4 lines |
| End of each WP | Chat + `04-status/` | Result, evidence, token actual, next WP | 8 lines |
| Gate proposed | Chat + artifact | Gate checklist, evidence paths, violations (if any) | 10 lines |
| Gate approved | State update | Gate status, next phase | 2 lines |
| Risk trigger / blocker | Chat immediately | Situation, options, recommendation, impact | 8 lines |
| Scope change request | Chat + CR | What changed, why, token/schedule impact, recommendation | 8 lines |
| Daily slip > 1 day | Chat | Cause, recovery, revised date | 4 lines |

## Status line format

`[WP-00N · PHASE · GATE · TOKENS spent/budget · RAG]`

Example:

`[WP-03 · Phase 3 · G2 passed · 18,400/150,000 · scope GREEN · tokens GREEN · quality GREEN · risk AMBER]`

## RAG rules

- **Scope:** GREEN if every change traces to a REQ; AMBER if a CR is pending; RED if work is outside scope.
- **Tokens:** GREEN <70%; AMBER 70–80%; RED >80%.
- **Quality:** GREEN = DoD + tests pass; AMBER = one Sev-3 open; RED = Sev-1/2 or failed acceptance.
- **Risk:** GREEN = no trigger; AMBER = trigger likely; RED = trigger fired and response not yet working.

## Gate reports

Each gate report contains:

1. Gate id and checklist result.
2. Artifact paths.
3. Evidence commands/results.
4. Open risks and defects.
5. Token spend and EAC.
6. Recommendation: propose or hold.
7. The exact human command needed.

No gate is described as “done” while it is only proposed.

## Escalation

Escalate immediately when:

- a client has no supported install path and the tier must change;
- a contract, data model or dependency change is needed;
- a WP fails verification twice;
- token spend reaches 80%;
- a token or secret could leak;
- a clean-VM acceptance fails;
- the deadline cannot hold without cutting a Must requirement.

Format:

**Situation** — one sentence.  
**Options** — A/B/C with cost.  
**Recommendation** — one.  
**Impact** — tokens, schedule, scope.

## Decision log

Every material decision is recorded in the relevant artifact or `04-status/`:

- decision,
- date,
- alternatives considered,
- reason,
- consequence.

Chat messages do not override artifacts.

## Human response expectations

- Gate approval: one working day is assumed; work stops at that gate until approved.
- Scope/CR decision: one working day; work pauses only for the affected WP.
- Security or token incident: immediate stop; no workaround without approval.

## What the executor will not do

- Send progress messages that only say “still working.”
- Bury a failed test in a summary.
- Claim a gate passed without the human command.
- Ask the same question repeatedly after a default was accepted.
- Open a new browser session or use computer-use for server-side work.
