# Procurement Plan — Relay One-Click MCP Connector

## Policy

Free or already-owned only. A paid dependency, paid API, paid model call or paid certificate requires a Change Request and explicit human approval. No paid service may be a single point of failure.

## Existing assets — no new cost

| Asset | Purpose | Cost | Failure mode | Fallback | Decision |
|---|---|---|---|---|---|
| Node 24 | Connector runtime, scripts | Owned | Runtime missing on target | Bundled SEA executable | Use |
| TypeScript / `tsc` | Types and build | Owned | Build drift | `node --check` + tests | Use |
| npm workspaces | Repo build | Owned | Lockfile conflict | Existing lockfile only | Use |
| `node:test` | Unit/contract/integration tests | Owned | Missing coverage | Add targeted tests | Use |
| Existing Relay packages | API, token, MCP client | Owned | Regression | Existing suite | Use |
| `node:http` / `node:crypto` / built-in `fetch` | Local consent server, tokens, HTTP | Built-in | None | No external framework | Use |
| `child_process` | Claude Code CLI invocation | Built-in | CLI missing/blocked | Guided fallback | Use |
| Windows Registry (HKCU) | `relay://` registration | Built-in | Policy blocks write | Manual-launch fallback | Use |
| Chrome / Edge | Browser matrix | Installed | Version differences | Test both stable channels | Use |
| Existing Relay staging | API/MCP tests | Owned | Staging down | Local Relay test tenant | Use |
| Jev | Start/end verification | Existing workspace | Unavailable | State it plainly; continue | Use |

## New tools — free

| Tool | Purpose | Cost | Free-tier limit | Failure mode | Fallback | Decision |
|---|---|---|---|---|---|---|
| Inno Setup | Windows installer, protocol registration, uninstaller | Free | None for this use | Installer blocked/AV | Portable exe + manual protocol registration | Use |
| Node SEA (single executable application) | Package Connector without a runtime install | Free, built-in | Node version constraints | Build fails | Ship exe + bundled runtime in installer | Use |
| Windows SDK `signtool` | Sign the installer/exe if a certificate exists | Free tool | Requires certificate | Tool absent | Unsigned build + documented warning | Use only if certificate exists |
| Hyper-V / existing VM | Clean Windows test | Free if Windows Pro | Host resources | No VM | Use a disposable cloud VM only with approval | Use existing |

## Paid or rejected

| Item | Cost model | Why not now | Decision |
|---|---|---|---|
| Code-signing certificate | Annual paid certificate | Not required to prove the flow; may be purchased later | **Rejected by default**; unsigned build documented; CR required to buy |
| Hosted error tracking (Sentry etc.) | Paid tier | Local logs suffice for MVP | **Rejected** |
| Paid MCP gateway/proxy | Subscription | Adds a single point of failure | **Rejected** |
| Paid model calls in product | Per call | Product does not need them for connect/verify | **Rejected** |
| Paid UI component library | License | Existing web UI is sufficient | **Rejected** |
| Paid VM/cloud test machine | Hourly | Use existing machine/VM first | **Rejected unless no VM exists** |

## Client-side dependencies

No client is installed by Relay. The Connector only uses what the user already has:

| Client | Dependency | If missing |
|---|---|---|
| Claude Desktop | Installed app + config path | Not installed |
| Cursor | Installed app + MCP config | Not installed |
| Claude Code | `claude` CLI | Not installed/Guided |
| Codex | CLI/config if present | Guided/Manual |
| VS Code | Installed app + MCP config | Not installed/Guided |
| DeepSeek Harness | Local MCP configuration | Guided/Manual |
| Grok/Grokbot | App/API support if present | Guided/Manual/Unsupported |
| ChatGPT | Supported connector path if present | Manual/Unsupported |
| n8n | User instance | Manual |
| Other CLI/Desktop | User-provided | Manual |

## Cost controls

- No purchase order, subscription or paid API key is created by this project.
- If a certificate is required for release, stop and request a CR with the exact price and validity.
- If a free tier is exhausted, do not auto-upgrade; stop and report.
- Any new dependency must be added here before it is imported.

## Operational tooling — exempted from G2 by the gate holder

**Human decision, recorded 2026-11-07 21:02 (Asia/Kuala_Lumpur):** *"tooling installs are exempt."*
Also recorded in `pmp/state.json` under `governance.toolingExemption`.

| Field | Value |
|---|---|
| Granted by | Firdaus (human gate holder) |
| Scope | Workspace MCP clients and tooling bundles: their `package.json` manifests, installed CLI/MCP packages, and the credentials they carry |
| Not in scope | This connector's own product/runtime dependencies and any paid purchase — those keep the Change Request rule above |
| Gate effect | No G2 request is raised for tooling installs; G2 remains the gate for product scope (already passed 2026-11-07) |

Tooling currently covered by the exemption (workspace, not shipped with the connector):

| Tooling | Kind | Cost model | State |
|---|---|---|---|
| Playwright MCP (`@playwright/mcp`) | Local browser automation | Free, local Chromium | Installed, verified |
| Firecrawl MCP (`firecrawl-mcp`) | Hosted scrape/crawl API | Metered credits (1,281 remaining at install) | Installed, verified |
| Brave Search MCP (`@brave/brave-search-mcp-server`) | Hosted search API | Free tier | Installed, verified |
| Manus API bridge (`tools/manus-mcp`) | Hosted agent tasks | Credit-based (~180 credits; critical use only) | Installed, verified |
| Groq provider (direct in DSH) | Model provider | Free tier | Configured, verified |
| OmniRoute local gateway | Local model gateway | Free, self-hosted | Installed; currently stopped, no provider connected |

Rule after this exemption: list the tooling here, install, verify one live call, record the result. The exemption never authorizes product code or paid purchases.

