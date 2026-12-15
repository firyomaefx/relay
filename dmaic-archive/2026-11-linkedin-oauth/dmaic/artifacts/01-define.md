# Define — LinkedIn OAuth `invalid_client`

## One-line summary

LinkedIn sign-in fails because Relay sends the wrong saved client credential; the goal is zero `invalid_client` failures after the saved secret is validated and corrected.

## Problem statement

**IS:** On 5–6 November 2026, the Relay console's LinkedIn sign-in failed at the OAuth token exchange with `invalid_client: Client authentication failed`. The saved LinkedIn credential was 50 characters with a URL-like shape (`prefix=http`, `suffix=edin`), not the 16-character client secret. `CredentialStore` resolves saved credentials before environment values.

**IS-NOT:** Other OAuth providers are not failing. The failure is not caused by a bad authorization code: a dummy-code test returned `invalid_request: authorization code not found`, which is checked before client authentication and does not validate the secret. The failure is not a redirect-URI mismatch (the callback path matched) and not a missing client ID.

| Dimension | IS | IS-NOT | Distinction |
|---|---|---|---|
| What | `invalid_client` at LinkedIn token exchange | Other provider token exchanges | LinkedIn-specific credential value |
| Where | Production console, `relay-console`, `/auth/callback/linkedin` | Local tests, other providers | Saved credential path |
| When | 5–6 Nov 2026, after saved credential was used | Before the saved credential existed | Saved value overrides env |
| Who | Owner account signing in to LinkedIn | Users of other platforms | LinkedIn credential only |
| How much | At least 1 failed sign-in; 100% of observed attempts | 0 failures in other providers | Small sample; attribute |

**Impact:** LinkedIn cannot be connected, so LinkedIn publishing is unavailable. The customer sees “Sign-in failed” with no actionable cause.

**Process:** console Connect → LinkedIn authorize → callback → token exchange → credential save/use.

**Detection:** production console error and `invalid_client` from LinkedIn token endpoint.

## Goal

**SMART:** Reduce LinkedIn `invalid_client` token-exchange failures from **100% of observed attempts (1/1)** to **0 failures** over a **14-day observation window** ending **21 November 2026**, with no malformed saved credential accepted.

- Metric: LinkedIn `invalid_client` failures per token-exchange attempt.
- Baseline: 100% (1/1 observed).
- Target: 0 failures; no malformed secret accepted.
- Direction: lower-is-better.
- Deadline: 2026-11-21.

## Scope

**In scope:** LinkedIn saved credential validation, token-exchange error handling, console restart/verification, monitoring for recurrence.

**Out of scope:** LinkedIn app review/scopes, other providers, publishing behavior, UI redesign, production infrastructure changes beyond the credential fix.

## CTQs

| CTQ | Requirement | Measure |
|---|---|---|
| Credential shape | Saved LinkedIn secret must be the actual client secret, not a URL/label | Length/format check + source confirmation |
| Credential precedence | A valid environment value must not be silently overridden by a malformed saved value | Resolve-order test |
| Failure signal | `invalid_client` is distinguishable from code/redirect failures | Error-code classification |
| Recovery | Corrected credential plus restart produces no new `invalid_client` | Log count after restart |
| No secret exposure | Secret is never printed in logs/artifacts | Redaction check |

## Team

- Champion: Firdaus
- Owner: Firdaus
- Analyst: DeepSeek Harness Lead

## CAPA

CAPA-001, containment recorded: malformed saved value replaced with the 16-character secret; console restarted; monitor.

## Evidence index

- Prior production error: `LinkedIn token exchange: invalid_client: Client authentication failed`.
- Saved credential shape: length 50, prefix `http`, suffix `edin`.
- Replacement credential: length 16.
- `packages/core/src/credentials.ts`: saved credential resolved before env.
- `packages/platforms/src/adapters/linkedin.ts`: token body includes `client_secret`.
- Dummy-code test result: `invalid_request: authorization code not found` (not evidence of secret validity).
