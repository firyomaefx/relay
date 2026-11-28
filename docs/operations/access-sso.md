# Cloudflare Access SSO for the operator console

The console can trust **Cloudflare Access** instead of asking for the shared
admin password. When a request carries a valid `Cf-Access-Jwt-Assertion`
(header, or the `CF_Authorization` cookie) whose email is allowlisted, the
request is treated as the operator and the normal signed console session cookie
is issued — the rest of the console (`/api/*`, which Access does not front)
keeps working for 12 h.

`RELAY_CONSOLE_PASSWORD` is **kept** as a fallback for direct/local access and
as the HMAC key that signs the console session cookie, so nothing breaks if
Access is bypassed or removed.

## Configuration (`/etc/relay/relay.env`)

```bash
RELAY_ACCESS_SSO=1
RELAY_ACCESS_TEAM_DOMAIN=relay-duitpoket.cloudflareaccess.com
# one audience per Access app; commit from `cf zero-trust access applications list`
RELAY_ACCESS_AUD=<relay operator admin aud>,<relay cloud admin api aud>
RELAY_ACCESS_EMAILS=firyomaefx@gmail.com,ttrgautomation@gmail.com
# tests only: override the JWKS endpoint
# RELAY_ACCESS_CERTS_URL=https://…/cdn-cgi/access/certs
```

Restart after editing: `sudo systemctl restart relay-console`.

## What is verified

- JWT signature against `https://<team-domain>/cdn-cgi/access/certs` (RS256, JWKS cached 10 min, refetched on unknown `kid`)
- `iss` = `https://<team-domain>`
- `aud` intersects the configured audiences
- `exp` / `nbf` with 60 s clock skew
- `email` claim is in `RELAY_ACCESS_EMAILS`

Any failure falls back to the normal password page; it never widens access.

## Flow

1. Browser opens `https://relay.duitpoket.fun/admin` → Cloudflare Access asks for the email → 6-digit code.
2. Access forwards the request with `Cf-Access-Jwt-Assertion`.
3. Console verifies it, sets `relay_console_session`, redirects to `/cloud-admin`. No password prompt.
4. Direct/laptop access without Access still sees the password page.

## Notes

- Access-only covers `/admin` and `/api/cloud/admin`; the bridge cookie is what makes `/api/*` usable.
- Logout clears the console cookie; the Access session remains, so the next request re-authenticates (expected for SSO).
- Turning it off is just `RELAY_ACCESS_SSO=0` + restart (password flow resumes).
- Covered by `tests/e2e/access-sso.test.mjs` (unit verification + real server bridge).
