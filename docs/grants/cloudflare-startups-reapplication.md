# Cloudflare for Startups — reapplication plan

## What the rejection actually means

Cloudflare did not say the product is weak. It said the **website looks early-stage** and the **value and scope are not yet clear** from the outside. That is a proof and packaging problem, not a reason to rebuild the product.

The current public site shows pricing, docs, an MCP endpoint and a waitlist. What it did not show clearly enough:

- who is behind the company
- that the product is already live in production
- what has actually been built
- who is using it
- why Cloudflare credits are needed now

## What is verifiably true today

Use only these facts in the reapplication:

- Relay Cloud is live in production at `https://relay.duitpoket.fun`.
- Six platform adapters: X, Threads, TikTok, YouTube, Instagram, LinkedIn.
- Cloud MCP endpoint: `https://cloud-mcp.duitpoket.fun/mcp`.
- 219 automated tests passing.
- Public docs, pricing and status/health pages exist.
- The product has a real cloud service, billing ledger, customer console and media pipeline.
- The public waitlist currently has **1 accepted user**. Do not present that as traction.

Treat the last point as the main gap. A stronger website alone will not make the company look established; **external usage** will.

## What to add before reapplying

### 1. Public company page

Added at `https://relay.duitpoket.fun/about`:

- what Relay is
- current production status
- six adapters and 219 tests
- founder and location
- contact path for procurement/security

Do not invent a legal entity, funding round, customer count or revenue.

### 2. Five to ten real pilot users

The strongest signal is not another paragraph. It is:

- 5–10 external accounts
- at least 3 active in the last 14 days
- at least 1 paying customer
- 2 short case studies with permission

If those do not exist yet, wait until they do. Reapplying immediately with the same stage will produce the same answer.

### 3. Public proof of usage

Add to `/about` or a new `/customers` page only when true:

- number of active workspaces
- posts published through Relay
- publish success rate
- one customer quote
- one before/after workflow

Do not publish internal queue counts (for example 368 queued jobs) as customer traction. They are the owner's own content operations, not market proof.

### 4. Cloudflare-specific architecture note

Cloudflare wants to see how credits will be used, not just that the product exists. Prepare a one-page note:

- **Workers**: MCP gateway / request authentication / rate limiting at the edge.
- **R2**: customer media staging before platform upload, with signed access.
- **Cloudflare Images or Stream**: media transformation and delivery.
- **WAF + Turnstile**: protect the public waitlist, contact form and console login.
- **Queues / Durable Objects**: scheduled publish jobs and tenant-scoped locks.
- **Analytics**: publish latency and failure rates by platform.

Be clear about what is already on GCP and what would move to Cloudflare. Do not claim a migration that has not happened.

## Reapplication answers — draft

Fill every bracket with a real value. Do not submit brackets.

**Company name:** [LEGAL COMPANY NAME]
**Website:** https://relay.duitpoket.fun
**Founded:** [MONTH YEAR]
**Location:** Malaysia
**Stage:** Live private beta, founder-led, pre-seed/bootstrapped
**Team size:** [N]
**Funding raised:** [AMOUNT / none]
**LinkedIn / founder profile:** [URL]

**What are you building?**
Relay Cloud is a publishing layer for AI agents and small teams. One MCP endpoint connects an agent to X, Threads, TikTok, YouTube, Instagram and LinkedIn, with validation, scheduling, retries and prepaid per-successful-post billing.

**What is live today?**
A production cloud service, six platform adapters, a cloud MCP server, a customer console, Stripe/Polar checkout and a usage ledger. 219 automated tests pass. Public docs and pricing are live.

**Who is it for?**
Malaysian SMEs and agencies that cannot justify a full social team or a large agency retainer, plus developers building agent workflows.

**Traction:**
[N] active workspaces, [N] posts published through Relay in the last 30 days, [N] paying customers, [N]% publish success. If these are zero, say so and give the pilot plan instead.

**Why Cloudflare?**
The next stage is edge authentication, media staging and rate limiting for many tenants. Workers, R2, WAF and Turnstile would replace parts of the current single-VM setup and let the publish path scale without adding origin load.

**What will the credits unlock?**
[MONTH]–[MONTH]: move the MCP gateway and media staging to Workers/R2, add per-tenant rate limits and WAF rules, and run a 10-customer pilot. Success = [N] active workspaces and [N]% publish success.

## 30-day plan

### Week 1 — proof on the site
- Publish `/about` (done).
- Add a 60–90 second demo video: connect an agent, schedule a post, show the queue.
- Add a `/status` or health link on the homepage.
- Replace informal “built by a guy” copy with founder-led company copy (done on the landing page).

### Week 2 — external users
- Invite 10 waitlist or warm contacts.
- Onboard 5; get 3 to publish at least one real post.
- Record where they get stuck; fix only the top two blockers.

### Week 3 — evidence
- Collect 2 short case studies with permission.
- Publish anonymised usage metrics only if real.
- Add a security/data-handling note for procurement.

### Week 4 — reapply
- Reapply to the **Tier 3 / bootstrapped** track if still pre-funding.
- Include the live product, the demo video, the About page and the pilot evidence.
- Do not apply for a higher tier without the matching funding partner.

## Reply to the rejection (optional)

> Hi Cloudflare Startups team,
>
> Thanks for the review. The site did not show the current state clearly, so I have added a company/product page and a short demo of the live product.
>
> Relay Cloud is already live in production with six platform adapters and a cloud MCP endpoint. I am not asking you to fund a prototype; I am preparing the next review with real pilot usage and a clearer Cloudflare architecture plan.
>
> I will reapply once we have [N] active pilot workspaces and [N] paying customers, or sooner if you would like a short demo before then.
>
> Best,
> Firdaus

## What not to do

- Do not claim customers, revenue or funding that do not exist.
- Do not call the product “established” because it has tests.
- Do not resubmit the same application without new external usage.
- Do not apply for the $100k/$350k tiers without the required partner funding.
