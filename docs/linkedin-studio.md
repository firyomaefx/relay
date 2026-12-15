# Relay LinkedIn Studio

LinkedIn-first workspace for planning, publishing and measuring posts.

## Access

- Open `/linkedin` from the Relay sidebar while signed in.
- Set `RELAY_LINKEDIN_FOCUS=1` to make `/linkedin` the post-login home for signed-in users. The existing console remains available at `/index.html`.
- Operator and customer sessions are supported; data is stored in `linkedin.sqlite` under the active Relay data directory.
- Existing Relay compose, queue, accounts, MCP and other platforms remain available.

## What is included

- **Settings:** niche, audience, offer, tone, cadence, goals.
- **Coach:** deterministic 0–100 pre-publish score with explainable issues and suggestions.
- **Composer:** hook, body, CTA, image/video, PDF document carousel, schedule/publish through the existing Relay queue.
- **Calendar:** scheduled and published LinkedIn posts from the existing Relay queue/history.
- **Manual metrics:** impressions, reactions, comments, shares and followers, labelled `manual`.
- **Weekly report:** totals, top posts and next actions with no fabricated numbers.
- **Profile audit:** checklist and draft headline/about based only on supplied settings.
- **Plans:** Creator, Pro and Agency test plans with Stripe subscription checkout.

## LinkedIn page and consultation

- Public page: https://www.linkedin.com/company/relaycloud/
- The page is positioned as a professional LinkedIn growth service: emotional founder-led copy, a free 10-minute consultation, and a direct link to `/linkedin-consult`.
- Page copy and the four-week calendar live in `content/linkedin/relay-cloud-page-copy.md`.
- The website carries the same entity facts and `Organization.sameAs` link so LinkedIn and answer engines see one consistent brand.

## LinkedIn API boundaries

An app approved for Share on LinkedIn and Sign In with LinkedIn using OpenID Connect has `openid`, `profile` and `w_member_social` for a personal profile. The grant is read from LinkedIn's token response; Relay requests organization scopes only when connecting a Page.

- **LinkedIn Page posting** is a separate account in Accounts. It needs LinkedIn Community Management API access, `r_organization_admin`, `r_organization_social` and `w_organization_social`, plus a page-admin role. The page is selected at OAuth time and publishes with `urn:li:organization:<id>`. It does not replace or overwrite the personal profile connection.
- Page connect is hidden/disabled until `RELAY_LINKEDIN_PAGE=1`. Set it only after LinkedIn approves the organization scopes; otherwise the OAuth provider returns **Scope "w_organization_social" is not authorized for your application**. If the app is not approved, Relay fails early with `linkedin_page_scope_missing` and does not save a Page account.
- Set `RELAY_LINKEDIN_ORGANIZATION_URN=urn:li:organization:<id>` to pin the intended Page when the connecting LinkedIn member administers several Pages. With one administered Page the pin is optional; an ambiguous list is rejected instead of connecting an arbitrary Page.
- The organization grant is stored separately from `w_member_social`. One personal profile and one Page may coexist under the ordinary one-account-per-platform policy; a second Page still requires multi-account. MCP clients pass `actor: "organization"` to `relay_connect` and use the returned Page account ID with `relay_post`'s `account_ids.linkedin` selector.
- Document posts use the official Documents API and work with the current member scope.
- Post analytics require restricted LinkedIn access. Until approved, metrics are **manual** and the UI says so.
- First-comment automation requires `w_member_social_feed` (Comments API); it is not enabled in this release.
- Company pages use the separate LinkedIn Page account; without Community Management API approval the connect/publish path fails with a clear `linkedin_page_scope_missing` error and never falls back to the personal profile.
- No automated likes, comments, connection requests, DMs, engagement pods or fake testimonials.

## Growth loop

1. Set niche, audience and offer.
2. Write one idea; run the coach.
3. Publish 3–5 useful posts per week.
4. Reply to comments manually in the first 60–90 minutes.
5. Record impressions/followers from LinkedIn manually each week.
6. Reuse the hooks/formats of the top posts.
7. Keep profile headline, About and Featured aligned with the offer.

LinkedIn does not publish a deterministic algorithm formula. Relay optimises content quality, native formats, consistency and real engagement; it does not guarantee views or followers.

## Billing

Plans are test prices in USD with RM display estimates:

- Creator USD 12/month — 20 posts, coach, calendar, manual metrics.
- Pro USD 29/month — 60 posts, document carousel, weekly report.
- Agency USD 79/month — 200 posts, 5 profiles, agency features.

Checkout uses Stripe subscription mode. The webhook stores entitlement in the tenant’s `linkedin.sqlite`. If Stripe subscription billing is unavailable, the API returns a clear 503 instead of silently granting a plan.

## Tests

```powershell
npm run build
node --test tests/unit/linkedin-adapter.test.mjs tests/unit/linkedin-studio.test.mjs tests/e2e/linkedin-studio.test.mjs
```

## Failure modes

- No LinkedIn account: workspace loads, publishing is unavailable until Accounts connects LinkedIn.
- Token revoked/expired: publishing returns a reconnect error; reconnect in Accounts.
- Document upload fails: the post is not created; no silent fallback to an image.
- Analytics API unavailable: manual metrics only; source is labelled.
- Stripe not configured: plan checkout returns 503; existing prepaid posting still works.
- Coach/plan limits: the UI shows the actual score/entitlement; no fabricated performance.
