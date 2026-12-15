# Analyze — LinkedIn OAuth `invalid_client`

## One-line summary

The dominant cause is a malformed saved LinkedIn credential: a 50-character URL-like value, not the 16-character client secret, silently preferred over the environment value, with no validation or preflight to reject it before token exchange.

## Candidate causes

| # | Candidate | Evidence | Status |
|---|---|---|---|
| C1 | Saved credential is not the LinkedIn client secret (URL/label captured) | Saved value length 50, prefix `http`, suffix `edin`; real secret length 16 | **Dominant** |
| C2 | Environment credential overridden by saved value | `CredentialStore.get()` resolves saved before env | Contributing condition |
| C3 | LinkedIn rejects the authorization code before client auth | Dummy code returns `invalid_request: authorization code not found` | Not the cause; explains why dummy tests are inconclusive |
| C4 | Redirect URI mismatch | Callback path matched the registered route | Contradicted |
| C5 | LinkedIn app/scopes misconfigured | No evidence in the error; `invalid_client` is specifically client authentication | Not supported |
| C6 | Network/timeout | Error is a structured OAuth error, not transport failure | Contradicted |

## Method — 5 Whys

| Why | Answer | Evidence |
|---|---|---|
| 1. Why did LinkedIn sign-in fail? | Token endpoint returned `invalid_client` | Production console error: `LinkedIn token exchange: invalid_client: Client authentication failed` |
| 2. Why did LinkedIn return `invalid_client`? | The token request's `client_secret` did not authenticate the client | LinkedIn OAuth semantics; token body sends `client_id` + `client_secret` from `linkedin.ts` |
| 3. Why was the `client_secret` wrong? | The saved credential was a 50-character URL-like value, not the 16-character secret | Saved credential metadata: length 50, prefix `http`, suffix `edin`; replacement length 16 |
| 4. Why was the saved value used? | `CredentialStore.get()` resolves saved credentials before environment values | `packages/core/src/credentials.ts` resolution order |
| 5. Why was a malformed value accepted and used? | No validation or preflight rejected a malformed LinkedIn secret before the token exchange | Save path accepts a string; no length/format check; no token preflight |

**Systemic cause:** credential input accepts any string, saved values silently override environment values, and there is no preflight to catch a malformed client secret before a customer sees a generic sign-in failure.

## Hypotheses tested

| Hypothesis | Test | Decision rule | Result |
|---|---|---|---|
| H1: The saved secret is malformed and is the value sent | Inspect saved credential shape/source and token body | If saved value is URL-like/not the expected 16 chars, H1 is supported | **Supported** |
| H2: A valid environment credential is used instead | Read `CredentialStore.get()` order | If saved resolves first, H2 is contradicted | **Contradicted** |
| H3: LinkedIn checks the authorization code before client auth | Use a dummy code and observe error | `invalid_request` means code checked first; not evidence about secret | **Inconclusive for secret; proves test limitation** |
| H4: Redirect URI mismatch | Compare configured callback to observed route | Mismatch would produce redirect error, not `invalid_client` | **Contradicted** |

## Prioritization — FMEA

Threshold: RPN ≥ 100 or severity ≥ 8.

| Failure mode | S | O | D | RPN | Decision |
|---|---:|---:|---:|---:|---|
| Malformed saved secret used as `client_secret` | 9 | 8 | 2 | **144** | Act |
| Saved value overrides valid environment value | 7 | 2 | 3 | 42 | Fix as system condition |
| App/scopes misconfigured | 8 | 2 | 3 | 48 | Verify, not dominant |
| Redirect URI mismatch | 7 | 2 | 2 | 28 | Verify, not dominant |
| Network/timeout | 5 | 2 | 1 | 10 | Not a cause |

The vital few: **C1 + C2 + the missing validation control**. C3–C6 are excluded from this CAPA.

## Verified root cause

**The saved LinkedIn credential was a 50-character URL-like value rather than the 16-character client secret; `CredentialStore` preferred that saved value over the environment, and no validation or preflight rejected it, so the token exchange sent the wrong `client_secret` and LinkedIn returned `invalid_client`.**

## What would falsify this

- The saved credential is actually 16 characters and a valid client secret.
- A valid environment credential is used even when a malformed saved value exists.
- A corrected 16-character secret still produces `invalid_client` after restart with the same redirect and client ID.

## Evidence index

- Production error string.
- Credential metadata: 50 chars, `prefix=http`, `suffix=edin`; replacement 16 chars.
- `packages/core/src/credentials.ts` saved-before-env order.
- `packages/platforms/src/adapters/linkedin.ts` token body.
- Dummy-code test: `invalid_request` (code checked first; not secret proof).
- Callback route observed as LinkedIn redirect target.

## CAPA link

CAPA-001. Corrective action must validate/reject malformed LinkedIn secrets and prevent saved invalid values from silently overriding a valid environment value. Preventive action must cover other providers' credential saves.
