# AEO for relay.duitpoket.fun

This page records the Answer Engine Optimization (AEO) changes made to the public Relay Cloud website.

## What is implemented

| Asset | Purpose |
|---|---|
| `/llms.txt` | Concise factual index for AI systems: product, platforms, pricing, pages, common questions |
| `/sitemap.xml` | Public page discovery for search engines |
| `/robots.txt` | Explicitly allows GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, Google-Extended, ClaudeBot, anthropic-ai and CCBot; keeps private paths disallowed |
| JSON-LD `Organization` + `WebSite` | Entity identity, Malaysia location, site relationship |
| JSON-LD `SoftwareApplication` | Product category, operating system, features, Malaysia audience |
| JSON-LD `FAQPage` | Landing and pricing questions with visible matching answers |
| Page schemas | `AboutPage`, `ContactPage`, `TechArticle`, `WebPage` on the relevant public pages |
| Visible FAQ on `/` | Answer-first content for "What is Relay Cloud?", platforms, price, Malaysia, AI, failed posts, getting started |
| `robots` meta | `index,follow,max-snippet:-1,max-image-preview:large` on indexable public pages |

No private console, login, admin, API or reporting pages are exposed to the index.

## Public pages covered

- `/` (landing)
- `/pricing`
- `/about`
- `/docs`
- `/contact`
- `/waitlist`
- `/privacy`
- `/terms`
- `/refund`
- `/topup`
- `/connect`

`/status` remains `noindex`, `/geo` remains operator-only and disallowed, and login/register/reset pages remain disallowed.

## Validate

```powershell
npm run build
node --test tests/e2e/aeo.test.mjs
```

The test checks that `/llms.txt` and `/sitemap.xml` are real text/XML (not the HTML shell), robots allows the named AI crawlers and points to the sitemap, and the landing page contains valid `FAQPage`, `SoftwareApplication` and `Organization` JSON-LD.

Manual checks:

```powershell
Invoke-WebRequest https://relay.duitpoket.fun/llms.txt
Invoke-WebRequest https://relay.duitpoket.fun/sitemap.xml
Invoke-WebRequest https://relay.duitpoket.fun/robots.txt
```

## IndexNow\n\nBing/Yandex and other IndexNow participants can be notified without a paid service. The site hosts the IndexNow key at /a31b07ee14bc4272a68a68c9205e2108.txt.\n\n## Submit for indexing

1. Add `https://relay.duitpoket.fun/sitemap.xml` to Google Search Console and Bing Webmaster Tools.
2. Request indexing for `/`, `/pricing`, `/about`, `/docs` and `/contact`.
3. Keep the site's public facts consistent: platform list, Facebook Pages status, prices and failed-post policy.
4. Re-run the AEO test after any public-page change.

## What AEO does not guarantee

AEO improves the machine-readability and factual consistency of the site. It does not guarantee citation or ranking in ChatGPT, Perplexity, Gemini or Grok. Verification requires real engine queries; those require configured API keys in the AI Visibility module (`/geo`). Without keys, the audit module reports engines as unavailable instead of inventing results.
