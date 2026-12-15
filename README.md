# One post. Seven platforms. Zero tab-juggling.

**Relay is the publishing control plane for sellers and small teams — a browser console plus an MCP server that lets Claude, ChatGPT, Codex or Cursor work the same queue.**

Write once, review once, and show up on **X, Threads, TikTok, YouTube, Instagram, LinkedIn, Telegram and Facebook Pages**. Do it yourself in the console, or hand the scheduling to an AI agent. Either way, you approve what goes out.

<p align="center">
  <a href="https://relay.duitpoket.fun"><img alt="Live" src="https://img.shields.io/badge/live-relay.duitpoket.fun-1e6b4f?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-1e6b4f?style=flat-square"></a>
  <a href="package.json"><img alt="Node 22.18+" src="https://img.shields.io/badge/node-%3E%3D22.18-1e6b4f?style=flat-square"></a>
  <a href="https://cloud-mcp.duitpoket.fun/mcp"><img alt="MCP" src="https://img.shields.io/badge/MCP-HTTP%20%2B%20stdio-1e6b4f?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://relay.duitpoket.fun"><strong>Open Relay Cloud</strong></a>
  &nbsp;·&nbsp;
  <a href="#run-locally"><strong>Run it locally</strong></a>
  &nbsp;·&nbsp;
  <a href="#connect-an-ai"><strong>Connect an AI</strong></a>
  &nbsp;·&nbsp;
  <a href="#documentation-map"><strong>Documentation</strong></a>
</p>

> **Controlled rollout:** Relay Cloud is live for approved accounts. New registrations are reviewed manually.
>
> **Bring the content. Relay handles the logistics.**
> Compose in the browser, or let an AI agent work the same queue. Nothing publishes without your instruction.

---

## Why Relay

| Promise | What it means |
|---|---|
| **One queue, seven channels** | Stop rebuilding the same post in seven upload screens. Write once, adapt per platform, schedule, and keep one history. |
| **Human or agent, same control plane** | The console and the MCP server share accounts, validation, queue and history. Use whichever is faster. |
| **Pay for what publishes** | Billing is per successful platform-part. Failed posts are not charged. No monthly seat fee. |
| **Performance where you publish** | Home shows free views, likes and comments for recent posts — without adding another analytics tab. |

**Relay is not** an auto-poster, a content generator, a social CRM or a unified inbox. It is the execution layer between your content and the platforms.

---

## How it works

```mermaid
flowchart LR
    U["You"] --> C["Relay Console"]
    A["Claude / ChatGPT / Codex / Cursor"] --> M["Relay MCP"]
    C --> Q["Queue + scheduler"]
    M --> Q
    Q --> P["X · Threads · TikTok · YouTube · Instagram · LinkedIn · Telegram"]
    Q --> H["History + performance"]
```

1. **Connect** each platform once with OAuth, or connect Telegram with a bot token.
2. **Compose** once; Relay validates media, length and platform rules.
3. **Review** the per-platform preview and price.
4. **Publish now or schedule.** Relay quotes, reserves, settles and records the result.

The console and MCP server do not have separate queues. They are two doors into the same Relay core.

---

## Quick start

### Use Relay Cloud

1. Open **<https://relay.duitpoket.fun/register>**.
2. Create an account, then verify your email.
3. The operator reviews new registrations. Once approved, you receive a sign-in email.
4. Open **Connect AI** to connect Claude, ChatGPT, Grok or Manus — or go straight to **Compose**.

> [!NOTE]
> Registration is reviewed manually. The approval notification now includes a signed email link, so the operator can approve without opening the admin console.

### Run locally

```bash
git clone https://github.com/firyomaefx/relay.git
cd relay
npm ci
npm run build
npm start
```

Open **<http://127.0.0.1:4317>**.

Requirements:

- **Node.js 24** recommended; minimum **22.18**
- npm 10+
- Platform developer apps and OAuth credentials only when you want live publishing

> [!TIP]
> Relay starts in **simulated mode**. You can compose, preview, queue and publish end-to-end without touching a real social account. Add credentials when you are ready to go live.

Copy `.env.example` to `.env` only when you need to configure something:

```bash
cp .env.example .env
```

Relay loads the repo-root `.env` automatically. In production, use your service manager's environment file instead.

---

## Platform support

| Platform | Publish | Free performance | What it needs |
|---|:---:|---|---|
| **X** | ✅ | — | Developer app + OAuth. X analytics needs a paid API. |
| **Threads** | ✅ | Views, likes, replies, reposts, quotes, shares | `threads_manage_insights` + reconnect for analytics |
| **TikTok** | ✅ | Views, likes, comments, shares | Content Posting API audit for public auto-post; `video.list` + app approval for analytics |
| **YouTube** | ✅ | Views, likes, comments | YouTube Data API quota |
| **Instagram** | ✅ | Views, reach, likes, comments | Professional account + insights scope |
| **LinkedIn** | ✅ personal profile; Company Pages with approved Community Management API | — | Personal needs Share on LinkedIn + OpenID; Pages need organization scopes and a Page admin |
| **Telegram** | ✅ | — | BotFather bot token + a channel where the bot is administrator with Post messages |
| **Facebook Pages** | ✅ own Page (Page token beta) | — | Page access token for your own Page; other people's Pages need a valid Facebook app + Meta App Review |
| **Facebook personal profile** | Not available | — | Meta does not allow third-party apps to publish to personal timelines |

Each network has its own developer app, scopes, redirect URI and quota. Relay talks to official APIs only — no scraping and no browser automation. Telegram needs no developer app or OAuth; it connects with a bot token and a channel id/username.

Start here:

- [Connect real accounts](docs/CONNECT-ACCOUNTS.md)
- [Go live: developer apps and credentials](docs/GOING-LIVE.md)
- [Free analytics setup](docs/operations/analytics.md)

---

## Connect an AI

Relay exposes the same publishing tools through the **Model Context Protocol**.

**Hosted MCP endpoint:** `https://cloud-mcp.duitpoket.fun/mcp`

The **Connect AI** screen in Relay creates a private link and shows the exact setup steps for the AI you choose. Your link carries the credential; treat it like a password.

| AI | Fastest path |
|---|---|
| **Claude web / desktop / phone** | Connect AI → Claude → **Add Relay to Claude** (prefilled connector) |
| **Claude Code** | `claude mcp add --transport http relay-cloud "<YOUR_CONNECT_LINK>"` |
| **Codex** | `codex mcp add relay-cloud --url "<YOUR_CONNECT_LINK>"` |
| **ChatGPT** | Developer mode → add custom MCP server → enable Relay per chat with **+ → Connectors** |
| **Grok / Manus / other MCP clients** | Use the private remote MCP link from Connect AI |

> [!IMPORTANT]
> Claude and ChatGPT **cannot add an MCP connector from a pasted chat message**. The setup block in Connect AI is a checklist for you, not an instruction the chat can execute. Claude web has a prefilled connector dialog; CLI tools have real commands; ChatGPT needs its own settings screen.

Provider-specific setup, test-run details and troubleshooting:

- [Connect AI guide](docs/operations/connect-ai.md)

---

## Free post performance

Home includes a **Performance** card for recent posts:

- views, likes, comments and shares
- per-platform totals
- top post and last-updated time
- **Refresh** and explicit reconnect states

It uses free official APIs for YouTube, Threads, TikTok and Instagram. Metrics are cached, may lag 24–48 hours on Meta, and missing permission is shown as **Reconnect** — never as zero views.

**X is excluded** because X API reads are paid. Relay does not buy or call them in this free phase.

See [analytics operations](docs/operations/analytics.md) for scope flags and platform requirements.

---

## Billing, simply

One billable unit is **one post part on one platform**.

- text from **$0.02** per part
- video from **$0.04** per part
- **$0.50** starter credit
- failed posts are not charged
- one wallet, shown only in **Billing**

Relay quotes before publishing, reserves the paid portion, and settles only what succeeds. The full model is in [billing-model.md](docs/product/billing-model.md).

---

## Documentation map

| I want to… | Read |
|---|---|
| Connect X, Threads, TikTok, YouTube, Instagram, LinkedIn, Telegram or Facebook Page | [CONNECT-ACCOUNTS.md](docs/CONNECT-ACCOUNTS.md) |
| Connect your own Facebook Page with a Page token | [facebook-page-token.md](docs/operations/facebook-page-token.md) |
| Audit Malaysian SME visibility in ChatGPT, Perplexity, Gemini and Grok | [geo-audit.md](docs/geo-audit.md) |
| AEO for the Relay Cloud public website | [aeo-relay-cloud.md](docs/operations/aeo-relay-cloud.md) |
| LinkedIn Studio and LinkedIn growth plan | [linkedin-studio.md](docs/linkedin-studio.md) |
| Apply for TikTok Content Posting API audit | [tiktok-content-posting-audit.md](docs/operations/tiktok-content-posting-audit.md) |
| Create developer apps and go live | [GOING-LIVE.md](docs/GOING-LIVE.md) |
| Connect an AI assistant | [connect-ai.md](docs/operations/connect-ai.md) |
| Understand approval and registration | [temporary-registration.md](docs/operations/temporary-registration.md) |
| Set up free analytics | [analytics.md](docs/operations/analytics.md) |
| Deploy to production | [DEPLOY.md](deploy/DEPLOY.md) · [ALWAYS-ON.md](docs/ALWAYS-ON.md) |
| Operate the cloud | [operator-handoff.md](docs/operations/operator-handoff.md) |
| Check production readiness | [production-readiness.md](docs/operations/production-readiness.md) |

---

## Repository map

| Path | Purpose |
|---|---|
| `apps/web` | Browser console, OAuth callbacks, scheduler host |
| `apps/mcp` | MCP server (stdio + authenticated HTTP), cloud entry |
| `packages/core` | Service, validation, encrypted store, scheduler, previews |
| `packages/platforms` | X, Threads, TikTok, YouTube, Instagram, LinkedIn and Telegram adapters |
| `packages/cloud` | Cloud store, pricing, ledger, tenants and rate limits |
| `packages/connector` | MCP connector artifacts and client matrix |
| `deploy` | systemd units, deploy scripts and Cloudflare example |
| `docs` | Product, billing, operations and connection guides |
| `tests` | Unit, adapter and end-to-end tests |

**Stack:** Node.js · TypeScript · SQLite · MCP over stdio and HTTP · official platform APIs · Cloudflare + GCP reference deployment.

---

## Testing

```bash
npm test                  # unit, adapter and end-to-end tests
npm run test:sleep-mode   # cloud sleep-mode regression suite
npm run verify:system-ready
```

CI runs the build and full test suite on push and pull request. For production checks:

```bash
node tools/production-readiness.mjs
node tools/audit-live-links.mjs
```

---

## Security

- Platform credentials are encrypted at rest with **AES-256-GCM**.
- The console binds to localhost by default; set `RELAY_CONSOLE_PASSWORD` before exposing it.
- MCP HTTP requests require a bearer token or OAuth.
- Connect AI links are capability URLs. Anyone with one can act as that customer; rotate it when needed.
- The Relay console does not send product telemetry. The public marketing site and hosting provider may collect request and analytics data.
- Never commit `.env`, credentials, tokens or the data directory.
- The scheduler lock prevents duplicate scheduled posts.

---

## Honest limitations

- **AI chat cannot install a connector for you.** Claude/ChatGPT need their own connector settings; Relay gives you the correct link and steps.
- **X analytics is paid.** Relay's free performance card intentionally excludes X.
- **Threads, TikTok and Instagram insights** need extra scopes, app approval and a reconnect on some accounts.
- **Platform posting depends on app approval and quotas.** TikTok audit, Meta review, YouTube quota and LinkedIn permissions all apply.
- **Facebook Page publishing uses a Page-token beta path for your own Page.** Paste a Page access token from Graph API Explorer in Accounts; customer/app-wide access still needs Meta Business Verification and App Review. **Facebook personal profiles cannot be posted to by third-party apps**, so that card is visible as Coming soon only.
- **TikTok auto-post needs TikTok's Content Posting API audit.** Until approval, choose Draft to send the video to the TikTok inbox; Relay does not silently draft it. TikTok's API also cannot choose a song for video, so put the music in the video before uploading. A CML song picker requires separate TikTok Business API approval.
- **Telegram needs a bot that is a channel administrator.** The bot token alone cannot identify a channel; Relay also asks for the channel `@username` or numeric `-100…` id. Telegram has no free post-view analytics, comments or native scheduling in Relay.
- **Multi-account is not generally available yet.** The current release exposes one personal account per platform. One separate LinkedIn Company Page may be added alongside one personal LinkedIn profile when LinkedIn approves Community Management API access for the app.
- **Full live end-to-end** depends on real credentials, approved apps and content.

---

## License

MIT — see [LICENSE](LICENSE).

**Live:** <https://relay.duitpoket.fun><br>
**MCP:** `https://cloud-mcp.duitpoket.fun/mcp`<br>
**Source:** <https://github.com/firyomaefx/relay>
