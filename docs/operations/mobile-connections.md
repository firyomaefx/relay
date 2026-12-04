# Mobile connections (web-first) — spec v1

Status: implemented in the console (Accounts screen); this file records the contract.
Scope: connecting social accounts from an iPhone/Android browser. No native app, no QR handoff yet.

## Why this works
Relay's connect flow is a server-side OAuth redirect:
`/api/connect/:platform` → provider → `https://relay.duitpoket.fun/auth/callback/:platform` → `/?connected=:platform` or `/?error=…`.
Session cookies are `HttpOnly`, `Secure`, `SameSite=Lax`, so a top-level redirect on mobile keeps the session.

## Redirect URIs to register (provider consoles, exact match)
| Platform | Redirect URI |
|---|---|
| X | `https://relay.duitpoket.fun/auth/callback/x` |
| Threads | `https://relay.duitpoket.fun/auth/callback/threads` |
| TikTok | `https://relay.duitpoket.fun/auth/callback/tiktok` |
| YouTube | `https://relay.duitpoket.fun/auth/callback/youtube` |
| Instagram | `https://relay.duitpoket.fun/auth/callback/instagram` |
| LinkedIn | `https://relay.duitpoket.fun/auth/callback/linkedin` |

No wildcards. HTTPS only. If a provider requires an app-review or domain verification, complete it before the pilot.

## UX states (Accounts screen)
1. **Idle** — provider card with a single primary connect button.
2. **Connecting** — button disabled, label “Connecting…”, then full-page redirect (never a popup).
3. **Return success** — `?connected=threads` → Accounts screen, green status banner, card highlighted, query string cleared via `history.replaceState`.
4. **Return failure** — `?error=…` → Accounts screen, red status banner with the provider message and the card still actionable.
5. **In-app browser** — UA match (Telegram, Instagram, Facebook, LinkedIn, LINE, WhatsApp, X, WeChat, Snapchat) → amber banner: “Open this page in Safari or Chrome”, with **Copy link** and **Dismiss** (dismiss is session-only).
6. **Help** — “Trouble signing in?” expands four steps (system browser, cookies, Threads app switch, desktop fallback).

## Platform notes
- **Threads**: the Threads app may capture the auth link. The return URL still lands in the browser; if it does not, use the help panel.
- **LinkedIn**: standard OAuth; does not usually hijack the browser.
- **YouTube/Google**: must run in the system browser; embedded webviews are disallowed by policy.
- **TikTok/Instagram**: app review can gate production scopes; same browser flow.

## Test matrix
| Case | iOS Safari | iOS Chrome | Android Chrome | Samsung Internet | In-app (Telegram/IG) |
|---|---|---|---|---|---|
| Connect Threads | | | | | banner + copy |
| Connect LinkedIn | | | | | banner + copy |
| Cancel at provider | error banner | | | | |
| Back button after callback | no duplicate account | | | | |

## Phase 2 (not built)
- **QR handoff**: phone shows QR → desktop completes provider login → one-time hashed code links the account (5-minute TTL, single use). Use when a provider blocks mobile or the Threads app switch loses the flow.
- **Native wrapper** only if retention justifies it; use `ASWebAuthenticationSession` (iOS) / Custom Tabs (Android), never an embedded webview for Google.

## Instrumentation
Track per provider: connect start, provider redirect, callback success/failure, device class. A drop at the callback points to cookies or in-app browser; a drop before redirect points to the provider console config.
