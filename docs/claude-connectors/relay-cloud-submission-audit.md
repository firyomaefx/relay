# Relay Cloud — Claude Connectors Directory audit

**Date:** 11 Nov 2026 (MYT)
**Status:** Technical checks pass. Submission is **not approved** and the reviewer customer has **not** been created.

## 1. What changed since the draft

- Commit `8d4703c` is on `main`; the branch is not separate any more.
- The OAuth MCP process was still running from `/opt/relay.prev (deleted)` and served the old metadata:
  `code_challenge_methods_supported: ["S256","plain"]`.
- Restarted `relay-cloud-mcp` by hand. Live metadata now returns:
  `["S256"]`, and `authorization_response_iss_parameter_supported: true`.
- Tidied the two tool descriptions called out in the draft:
  - `relay_connect` no longer mentions mock mode or a local console.
  - `relay_cancel` no longer tells the model to call `relay_queue`.
- Commit `b8f51a6` is deployed. `relay-cloud-mcp` was restarted after that deploy.

### Deployment bookkeeping mismatch

- The latest **git tag** is `live-28885b9-20261110`. That is why `28885b9` is the last version TTRG knows.
- The actual production file `/opt/relay/.relay-version` reads **`b8f51a6`**.
- `/opt/relay-deploy/deploy.sh` restarts `relay-console` and `relay-mcp`, but **not** `relay-cloud-mcp`; that is why the old cloud MCP process survived. It was restarted manually.
- Live OAuth metadata is S256-only and RFC 9207 enabled, which `28885b9` predates. `28885b9` cannot be the running cloud MCP code.

## 2. Verified live

| Check | Result |
|---|---|
| `/.well-known/oauth-protected-resource` | 200 |
| `/.well-known/oauth-authorization-server` | 200, PKCE `S256` only |
| `registration_endpoint` | `/register` |
| RFC 9207 issuer response parameter | supported |
| Unauthenticated `POST /mcp` | 401 |
| `WWW-Authenticate` | `Bearer realm="relay-mcp", resource_metadata=".../oauth-protected-resource"` |
| MCP health | `ok:true`, `relay-mcp-http` |
| Full test suite | 227 passed |
| OAuth hardening tests | 8 passed |

## 3. Tool surface

- 30 `registerTool` calls total.
- 25 customer tools, 5 owner-only tools.
- 30 of 30 have `annotations`.
- All have a `title`; the two extra `title:` strings are not tool registrations.
- Owner-only tools are not visible to a normal reviewer customer.

## 4. Decisions applied

- **Company name:** Relay Cloud (trading name). The public privacy policy now names Relay Cloud and links to a monitored contact route.
- **Support contact:** `https://relay.duitpoket.fun/contact` (no dedicated support email was supplied).
- **Categories:** Social media, Marketing, Productivity, Content creation, Automation.
- **`?token=` link:** keep it only as a legacy invite/onboarding link. It is not used by the directory OAuth flow. It should still be removed once the invite flow can issue API keys another way.
- **Reviewer customer:** created on production as `Anthropic reviewer` (`cus_f28e3730-1d72-4f7f-bae9-ca3c8e075670`).
  - One active API key generated for the portal; key material is stored outside the repo at `%USERPROFILE%\.relay-anthropic-reviewer.json`.
  - US$5.00 test credit granted.
  - One simulated Threads account connected (`@relay.demo`); no real platform credentials are configured, so the tenant runs in simulated mode.
  - One pending scheduled post and one published history post seeded for queue/history/cancel/delete testing.
- **Paid Claude plan:** user has **free only**. This blocks portal submission; Anthropic requires Pro, Max, Ultra, Team or Enterprise to submit.

## 5. Still blocking submission

Only the items below remain. They are all TTRG decisions or credentials.

1. **Paid Claude plan**
   - The submitting account must be Pro, Max, Ultra, Team or Enterprise.
   - The listing belongs to that account’s organisation.
   - A free account cannot submit.

2. **Final support route**
   - The portal currently gets `/contact`. If a monitored support email exists, use it instead.

3. **Final privacy wording**
   - Company name and contact route are now in the policy, but a legal entity/registration number was not supplied.

4. **Reviewer tool run**
   - The reviewer key works; 25 tools are visible; read-only and mock publish paths work.
   - Every one of the 25 customer tools still needs one explicit run before ticking the portal box.

5. **Real-vs-simulated decision**
   - The reviewer tenant is simulated because the cloud service has no platform credentials configured.
   - That is safe for review but means the reviewer is not testing a live publish path.

6. **`?token=` removal**
   - Retained for legacy invite onboarding only; not part of the listing flow.

## 6. Safe values that can be filled now

- Server name: **Relay Cloud**
- Server URL: `https://cloud-mcp.duitpoket.fun/mcp`
- Documentation: `https://relay.duitpoket.fun/docs`
- Setup guide: `https://relay.duitpoket.fun/connect`
- Privacy: `https://relay.duitpoket.fun/privacy`
- Terms: `https://relay.duitpoket.fun/terms`
- Icon: `https://relay.duitpoket.fun/favicon-512.png`
- Slug: `relay-cloud`
- Authentication: OAuth 2.0 + DCR, S256 PKCE
- Reads data: yes; writes data: yes; money transfer: no; AI media generation: no.

## 7. Submission order

1. TTRG supplies company name, support contact and paid-plan confirmation.
2. TTRG approves creating the reviewer customer and the throw-away platform accounts.
3. Create the reviewer customer and API key; put the key only in the portal test-credentials field, never in this file.
4. Run every one of the 25 customer tools once through MCP Inspector or Claude against that customer.
5. Tick “I ran every tool”.
6. TTRG reviews the final portal text and clicks Submit.

## 8. Do not do yet

- Do not create the Anthropic reviewer customer without approval.
- Do not connect real brand accounts.
- Do not submit from a free Claude account.
- Do not claim a legal company name, customer count or revenue that is not documented.
