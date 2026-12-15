# Resource Plan — Relay One-Click MCP Connector

## Resource summary

| Resource | Type | Allocation | Responsibility |
|---|---|---|---|
| Firdaus | Human sponsor / gate holder | Gate reviews and final acceptance | Approve G0–G5; decide scope changes; accept clean-VM result |
| DeepSeek Harness Lead | Primary executor | One WP at a time | Requirements, architecture, code, tests, evidence, status |
| Reviewer subagent (optional) | Isolated reviewer | Only at G2 and G3 | Review contracts and diff; no write access |
| Windows test VM A | Environment | WP-09 and failure tests | Windows 11 + Chrome, clean state |
| Windows test VM B | Environment | WP-09 | Windows 10 + Edge, clean state |
| Relay staging | Environment | WP-01 onwards | Session API, MCP endpoint, test tenant |
| Existing Relay repo | Codebase | All WPs | Node 24, TypeScript ESM workspace |
| GCP `relay-prod` | Production | Read-only verification | Confirm staging behavior; no unreviewed deploy |

## Human responsibilities

- Owns the gates. Nothing moves without `/pmp approve G#`.
- Answers the three G2 questions if defaults are not acceptable.
- Supplies or confirms a code-signing certificate; otherwise accepts the documented unsigned-build warning.
- Provides the clean Windows VM or approves the available test machine.
- Stops the project if scope or token budget is exceeded.

## Executor responsibilities

- Read only the active WP context pack and named files.
- Implement the smallest diff that passes the WP acceptance criteria.
- Write tests with the code; run them before claiming success.
- Record actual tokens and evidence in `04-status/`.
- Stop after two failed verification loops.
- Never self-approve a gate or a WP.

## Executor limits

- No new dependency without a procurement-plan entry and human approval if paid.
- No contract change after G2 without a CR.
- No client, platform or feature outside the matrix.
- No owner token in code, logs, prompts or artifacts.
- No production deploy as part of a WP unless the WP explicitly says so.

## Optional subagents

Use only for isolated, read-only work:

- **Contract reviewer** at G2: check interfaces and data model against requirements.
- **Diff reviewer** at G3: check for scope creep, secret leakage, missing REQ tags.
- **Test author** for a single WP only if the main executor’s context is exhausted; the Lead still runs the tests and owns the evidence.

Subagents do not write product code and do not approve gates.

## Tools and environments

| Tool | Use | Constraint |
|---|---|---|
| Node 24 + npm workspaces | Build, test | Existing repo; no new runtime |
| TypeScript ESM / `tsc` | Compile | Existing config |
| `node:test` | Unit/contract/integration tests | Existing test runner |
| Windows 10/11 VM | Clean-VM acceptance | Must be clean before each run |
| Chrome + Edge | Browser matrix | Current stable versions |
| Relay staging | API/MCP verification | Test tenant only |
| GCP `gcloud` | Inspect/staging deploy if approved | No production change without explicit instruction |
| Inno Setup or equivalent | Installer | Free; no paid license |
| Code-signing certificate | Signed release | Optional; separate approval if purchased |
| Jev | Start/end verification | Existing workspace tool |

## Model tiering

| Work | Tier | Reason |
|---|---|---|
| Requirements, architecture, security review | Strong model (Lead) | High consequence, contract-shaping |
| Adapter implementation, tests | Lead | Needs repo context and verification |
| Formatting, changelog, simple fixtures | Cheaper model or script | Low consequence, mechanical |
| Independent review | Strong reviewer subagent | Catches blind spots; read-only |

No paid model API is added to the product. Model use is development-time only.

## Capacity and constraints

- One executor, one WP at a time; no parallel product writes.
- Ten working days, zero float; any slip is reported the same day.
- The human gate holder is the only approver; reviews may take one working day.
- If the human is unavailable for a gate, work stops at that gate.
- No after-hours production deploy or unattended connector installation.

## Resource risks

| Risk | Response |
|---|---|
| Clean VM unavailable | Use a disposable local VM; record OS/browser versions; do not substitute the dev machine |
| No code-signing certificate | Ship unsigned with a documented warning; do not buy one without approval |
| Context exhaustion in a WP | Split the WP by contract boundary; do not raise the context limit silently |
| Reviewer unavailable | Lead self-review with checklist; record the limitation at G3 |
| Staging unavailable | Use local Relay with a test tenant; do not test against a real customer |
