# Measure — LinkedIn OAuth `invalid_client`

## One-line summary

The failure is an attribute event: LinkedIn token exchange returned `invalid_client` on 1 of 1 observed attempts (100%); the measurement is deterministic from the provider error code, with a very small sample.

## Process map

1. User clicks Connect LinkedIn.
2. Relay creates OAuth state and redirects to LinkedIn authorize.
3. LinkedIn redirects to `/auth/callback/linkedin?code=...&state=...`.
4. Relay exchanges the code at LinkedIn's token endpoint with `client_id` and `client_secret`.
5. `CredentialStore` resolves the saved LinkedIn credential before environment values.
6. LinkedIn returns either tokens or an error (`invalid_client`, `invalid_request`, etc.).
7. Relay stores/uses tokens or shows the error.

The defect is first detectable at step 6: the token endpoint returns `invalid_client`.

## Data collection plan

| Element | Definition |
|---|---|
| Metric | LinkedIn `invalid_client` failures per token-exchange attempt |
| Source | `relay-console` production logs; credential-store metadata (no secret value) |
| Frequency | Per LinkedIn sign-in attempt |
| Method | Exact provider error-code classification; compare saved credential shape/length |
| Sample size | 1 observed attempt (retrospective) |
| Window | 5–6 November 2026 |
| Owner | Firdaus |

## Operational definitions

- **Attempt:** one callback reaching LinkedIn's token endpoint.
- **Failure:** response error equals `invalid_client`.
- **Not a failure:** `invalid_request` for a dummy/expired code; that is checked before client authentication.
- **Malformed credential:** saved secret length not equal to the expected LinkedIn client-secret length, or a URL/label shape rather than a secret.

## MSA

| Check | Result |
|---|---|
| Method | Attribute agreement, deterministic log/error classification |
| Sample | 2 classified events (one `invalid_client`, one `invalid_request`) |
| Agreement | 2/2 exact matches on the error code; no operator judgment |
| Verdict | Passed for this attribute; **not** a statistical gauge study |
| Limitation | Very small sample; baseline is a defect confirmation, not a stable rate estimate |

## Baseline

| Figure | Value |
|---|---|
| Metric | LinkedIn `invalid_client` failures per attempt |
| Value | 100% (1 failure / 1 attempt) |
| Unit | % of attempts |
| Sample size | 1 |
| DPMO | 1,000,000 |
| Sigma level | 0.0 |
| Cpk | Not applicable (attribute, n=1) |
| Window | 5–6 Nov 2026 |

**Honest limitation:** the baseline is one confirmed failure, not a long-run rate. It is sufficient to prove the defect exists; it is not sufficient to estimate frequency.

## Stratification

| Stratum | Result |
|---|---|
| Provider | LinkedIn fails; other providers were not failing in the same window |
| Environment | Production console; local tests do not exercise the saved production credential |
| Credential source | Saved credential resolved before environment; saved value was malformed |
| Error type | `invalid_client` (client authentication), not `invalid_request` (code) |

## Evidence index

- Production error: `LinkedIn token exchange: invalid_client: Client authentication failed`.
- Saved credential metadata: length 50, prefix `http`, suffix `edin`.
- Replacement credential: length 16.
- `packages/core/src/credentials.ts`: saved credential resolution order.
- `packages/platforms/src/adapters/linkedin.ts`: token request includes `client_secret`.
- Dummy-code test: `invalid_request: authorization code not found` (not evidence of secret validity).

## Measurement verdict

The measurement system is adequate to classify this defect and support root-cause work, but the sample is too small for a frequency claim. Analysis must rely on the exact credential/error evidence, not on a rate estimate.
