# Quality Plan — Relay One-Click MCP Connector

## Quality objective

Every client state is earned by evidence, not by a label. “Connected” means the client is configured **and** Relay’s MCP endpoint answered `initialize` and `tools/list`. “Guided”, “Copied” and “Unsupported” must also be true statements, not fallbacks for unfinished code.

## Definition of Done — per work package

A WP is accepted only when all are true:

1. Every linked REQ acceptance criterion passes with recorded evidence.
2. Tests are added or updated and pass locally.
3. Every changed unit carries a `// REQ-00N` tag.
4. No contract edit, new dependency, new client or extra feature was added.
5. No `TODO`/`FIXME` remains without an Icebox entry.
6. Errors are handled as specified, including a truthful failure state.
7. Token actual is recorded and within 20% of the WP estimate.
8. The WP card’s file list is the only product surface changed.
9. A self-review is completed.
10. No open Sev-1 or Sev-2 defect.

## Test strategy

| Level | What it proves | Examples |
|---|---|---|
| Unit | Pure logic is correct | Config parse/serialize, token expiry, matrix lookup, redaction |
| Contract | Web ↔ Connector ↔ Relay shapes agree | Session create/read/consume, verify result schema |
| Integration | A real adapter changes a fixture config correctly | Claude Desktop backup/write/rollback; Cursor config |
| CLI integration | Supported CLI registration works | Claude Code `mcp add` / `mcp list` against a test profile |
| UI | One entry point and terminal states | Connect action, consent, result list, disconnect, keyboard use |
| Failure injection | Failures are honest and reversible | Bad JSON, missing path, expired token, app restart failure, timeout |
| Security | Secrets and configs stay safe | No owner token in logs/prompts; backup before write; path confinement |
| Clean VM | The product works outside the dev machine | Windows 10 + 11, fresh install, Chrome + Edge |
| Regression | Existing Relay behavior is untouched | Existing unit/integration suite; accounts and publishing smoke |

## Test environments

- **Dev:** fixture configs, mocked clients, local Relay.
- **Staging:** real Connector build against staging MCP endpoint.
- **Clean VM A:** Windows 11, no prior Relay, Chrome.
- **Clean VM B:** Windows 10, no prior Relay, Edge.
- **Failure VM:** restricted permissions, missing client, corrupt config fixture.

No test uses a real customer token. Scoped test tenants only; clean up after.

## Test data

- Fixture configs for each supported client, including empty, valid-with-other-servers, malformed and read-only.
- Test sessions with short expiry; replay fixtures.
- A generic “other client” prompt fixture.
- A fake MCP endpoint for verification failure, timeout and 401.

## Self-review checklist

1. Did I satisfy **only** this WP’s acceptance criteria?
2. What is the smallest change I could delete and still pass? Delete it.
3. Did I touch a file outside the WP card’s list?
4. Would a new contributor follow REQ → code → test?
5. Is every “Connected” claim backed by a real MCP call?
6. Did I verify the failure path, not only the happy path?
7. Is any secret present in logs, prompts, fixtures or error messages?
8. Did I run the tests, or am I assuming?

## Review and evidence rules

- Evidence format: `WP-00N`, command, date, result, artifact path.
- Screenshots are supporting evidence, never the only evidence for a protocol claim.
- A config write is verified by re-reading the file and parsing it.
- An MCP connection is verified by `initialize` and `tools/list`, not by process exit.
- A clean-VM result records OS, browser, client version and installer hash.
- Failed tests are reported with the failing command, not summarized away.

## Quality metrics

| Metric | Target | Action below target |
|---|---|---|
| Acceptance pass rate at WP review | 100% | WP not accepted |
| First-pass yield | ≥80% | investigate rework cause |
| Defect escape rate | 0 Sev-1/2 escapes | stop, root cause, CAPA if recurring |
| Rework token share | ≤15% of execution | re-plan or simplify WP |
| Auto connection time | ≤60 seconds after consent | profile; if structural, raise CR |
| Redaction test pass | 100% | block release |
| Clean-VM pass rate | 100% of Must paths | block G3/G4 |

## Defect severity

- **Sev-1:** token/secret exposure, config corruption with data loss, false Connected.
- **Sev-2:** Auto client fails on clean VM, disconnect leaves broken config, no terminal state.
- **Sev-3:** Guided copy is wrong but recoverable; layout/accessibility issue.
- **Sev-4:** cosmetic or wording.

Sev-1/2 blocks WP acceptance and release. Sev-3 must be fixed or explicitly deferred by the gate holder.

## Quality gates

- Every WP: DoD + evidence.
- G3: Must WPs accepted, regression passes, trace audit clean, no Sev-1/2.
- G4: clean-VM acceptance matches the charter.
- G5: test summary has zero failures; handover and lessons learned exist.
