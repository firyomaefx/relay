# AI Visibility Audit Malaysia (GEO)

Operator-only module for auditing how a Malaysian SME appears in ChatGPT, Perplexity, Gemini and Grok.

## Access

- Open `/geo` from the Relay sidebar (**AI Visibility**) while signed in as the operator.
- The module writes `geo.sqlite` and `geo/artifacts/` under `RELAY_DATA_DIR`.
- Existing publishing, queue, accounts and MCP behaviour are not changed.

## Engine configuration

The four engines use official API endpoints. Keys are optional:

```text
OPENAI_API_KEY=
PERPLEXITY_API_KEY=
GEMINI_API_KEY=
XAI_API_KEY=
```

Optional model overrides:

```text
GEO_OPENAI_MODEL=gpt-4.1-mini
GEO_PERPLEXITY_MODEL=sonar
GEO_GEMINI_MODEL=gemini-2.0-flash
GEO_GROK_MODEL=grok-3-mini
```

Without a key, every run for that engine is stored as **unavailable**, and the report shows
coverage explicitly. The audit never invents a recommendation or a score for an unavailable
engine. Consumer web UIs are not scraped.

Other controls:

```text
GEO_ENGINE_TIMEOUT_MS=90000
GEO_ENGINE_RETRIES=2
GEO_ENGINE_CONCURRENCY=2
GEO_MAX_ENGINE_CALLS_PER_AUDIT=80
GEO_SCHEDULER_INTERVAL_MS=60000
```

## What the audit does

1. Builds exactly 20 unique buyer-intent prompts from the business's service, area, state and
   selected languages. Manglish is stored as a style variant.
2. Queries each configured engine for each prompt.
3. Stores raw response artifacts, citations, mention/rank, competitors found in the actual answer,
   and timestamps.
4. Scores only completed runs; unavailable/error runs are shown as coverage, not failures.
5. Classifies cited sources (Malaysian domains and known local directories).
6. Produces JSON-LD, FAQ, `llms.txt`, `robots.txt`, Google Business Profile and listing fixes.
   Missing address, postcode, hours, price or halal proof are marked as missing, never invented.
7. Produces pitch messages using real response excerpts and competitor names found in that run.
   `{PRICE_SETUP_RM}` and `{PRICE_MONTHLY_RM}` are left as placeholders.

## Weekly retainer

- **Weekly retainer** stores the next run for the next Monday 09:00 Asia/Kuala_Lumpur.
- The web server runs a separate GEO scheduler; it is independent of Relay's publishing scheduler.
- Reports are emailed when the client has `reportEmail` and the existing Relay email provider is
  configured. If WhatsApp number is present, a `wa.me` report link is returned in the UI; automatic
  WhatsApp sending requires a separate WhatsApp Business API integration.

## API

All routes require an operator session:

- `GET /api/geo/status`
- `GET /api/geo/clients`
- `POST /api/geo/clients`
- `GET/PATCH /api/geo/clients/:id`
- `POST /api/geo/clients/:id/audits`
- `GET /api/geo/clients/:id/history`
- `POST /api/geo/clients/:id/schedule`
- `GET /api/geo/audits/:id`
- `GET /api/geo/audits/:id/report`

## Test

```powershell
npm run build
node --test tests/unit/geo.test.mjs tests/e2e/geo-api.test.mjs
```

The e2e test runs with all engine keys empty and verifies that the audit completes honestly with
`enginesAvailable: 0`, 20 prompts, fixes, and a scheduled retainer job.

## Failure modes

- **No API keys:** audits finish as `failed`/`partial` with coverage `0/4`; no fabricated results.
- **Rate limit / provider outage:** retries with backoff; the run is recorded as `error`/`unavailable`.
- **Engine returns no text:** run is `error`, not silently treated as "not mentioned".
- **Missing business facts:** JSON-LD/FAQ omit address/postcode/price/hours and list them as TODOs.
- **Email not configured:** report is still stored; delivery is skipped and logged.
- **No answer evidence:** pitch says there is no verified proof instead of inventing a competitor.

## PDPA and claims

- Store only the business contact and audit data needed for the service.
- No private personal data scraping or fake reviews/testimonials.
- Halal and health claims are only included when the client supplied proof; otherwise the module
  explicitly avoids the claim.

## Scope note

This first release is operator-only. Extending it to every Relay tenant would require per-tenant
GEO storage and access policy; it is intentionally not coupled to the existing publishing tenant
scheduler.
