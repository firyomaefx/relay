# Define — Instagram OAuth “Insufficient developer role”

**Summary:** Instagram authorization stops on Meta’s error page because the Instagram account attempting the connection does not hold a developer/tester role on the Meta app. Relay approval and redirect configuration are not the blocker.

## Problem statement

Instagram OAuth for Relay account `firyomaefx@gmail.com` fails at Meta’s authorization endpoint with:

```text
https://www.instagram.com/oauth/authorize/third_party/error/?message=Insufficient%20developer%20role%3A%20Insufficient%20developer%20role
```

The Relay account is active and approved. Relay generated the correct public callback URI. Four Instagram OAuth starts were recorded on 4–5 Dec 2026 (iOS Chrome and desktop), with zero successful callbacks.

### IS / IS-NOT

| Dimension | IS | IS-NOT | Distinction |
|---|---|---|---|
| What | Meta returns “Insufficient developer role” on Instagram authorize | Relay registration or approval failure | The failure occurs before Relay’s callback |
| Where | `instagram.com/oauth/authorize/third_party/error` | Relay callback `/auth/callback/instagram` | Meta rejects the login before redirecting back |
| When | 4 Dec 21:45–21:47 and 5 Dec 08:49–08:52 MYT | Not during registration/approval | Account was approved and active |
| Who | Instagram account used in the OAuth login | The Relay email alone does not prove the Instagram username | The Meta role belongs to the Instagram account, not the Relay email |
| How much | 4 starts, 0 successes; at least 1 exact provider error captured | Not a one-off page glitch | Repeated attempts fail at the same Meta role gate |

**Impact:** The customer cannot connect Instagram, so Instagram publishing and Instagram performance are unavailable.

**Process:** Relay Connect → `/api/connect/instagram` → Meta Instagram authorize → Meta app-role check → Relay callback → token exchange.

**Detection:** Meta’s `third_party/error` URL and `connect_events` rows; no Relay callback event for the failed attempts.

## Goal

Reduce Instagram OAuth “Insufficient developer role” failures from **100% of 4 observed attempts (0 successes)** to **0 failures**, and achieve **one successful Instagram token exchange**, by **2026-12-12**.

- Metric: Instagram OAuth success rate
- Baseline: 0%
- Target: 100%
- Direction: higher-is-better
- Deadline: 2026-12-12

## Scope

**In scope**

- The Instagram account’s Meta app role and tester invitation
- Meta app mode and Instagram product configuration
- Exact Instagram redirect URI
- Relay’s OAuth error logging and customer-facing explanation
- One successful Instagram connection verification

**Out of scope**

- Instagram publishing behavior after connection
- Instagram analytics after connection
- Other platform OAuth implementations
- Meta app review strategy beyond what is needed to unblock testing
- UI redesign

## CTQs

| CTQ | Measure |
|---|---|
| The Instagram account used at login has a Meta app role | Role visible as Admin/Developer/Tester, or tester invite accepted |
| The app is usable by that account | Development mode with accepted tester, or Live with approved permissions |
| Redirect URI matches exactly | `https://relay.duitpoket.fun/auth/callback/instagram` |
| Instagram token exchange succeeds | Connected account appears in Relay with a live token |
| Future role failures are visible | Meta provider error recorded in `connect_events` and `auth-debug.log` |
| No credential leakage | No client secret, access token or full OAuth code in artifacts or logs |

## Team

- Champion: Firdaus
- Process owner: Firdaus

## Evidence index

- Provider error URL supplied by the customer, 5 Dec 2026.
- `connect_events` for customer `cus_062c8d7b-75f3-4771-93db-106bb2b90e65`: 4 Instagram starts, 0 successes; latest 2026-12-05T00:49:32Z.
- Tenant OAuth state: redirect URI `https://relay.duitpoket.fun/auth/callback/instagram`.
- `RELAY_CONSOLE_URL=https://relay.duitpoket.fun`.
- Relay callback debug log: no provider error for the 5 Dec attempt because Meta did not redirect back.
- CAPA-001 containment: pause retries and grant the correct Instagram account a Meta role.

## CAPA

`CAPA-001`
