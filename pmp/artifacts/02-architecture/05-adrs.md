# Architecture Decision Records

## ADR-001 — Local Connector, not browser-only

**Context:** The browser cannot enumerate installed apps or write client config files. The user wants one click, not a config catalog.

**Options:**
- A. Browser-only deep links + copy config.
- B. Local Connector + browser entry point.
- C. Full Relay desktop app.

**Decision:** B.

**Consequences:** One installer and local code to maintain; but real detection, config writes, rollback and verification become possible. A and C cannot deliver “one click” honestly.

**Reversal cost:** High; the Connector is the core of the flow.

## ADR-002 — Node SEA executable + Inno Setup

**Context:** Need a small Windows binary and installer without Electron/Tauri or a paid toolchain.

**Options:**
- A. Electron.
- B. Tauri.
- C. Node SEA single executable + Inno Setup.

**Decision:** C.

**Consequences:** Reuses Node/TypeScript skills and existing repo; smaller than Electron; Inno Setup is free. Risk: Node SEA packaging and AV/SmartScreen. Reversal to Tauri is possible but would cost a new shell.

**Reversal cost:** Medium.

## ADR-003 — One-time scoped token, never owner token

**Context:** Manual prompts and Connector calls must not expose the owner token.

**Options:**
- A. Reuse owner MCP token.
- B. One-time, short-lived, tenant-scoped connect token.
- C. No token; unauthenticated local trust.

**Decision:** B.

**Consequences:** Session store and expiry required; prompt/config can be safely generated. Replay and leak impact are bounded. Owner token never appears in the flow.

**Reversal cost:** Low; token format can change without changing UI.

## ADR-004 — Tiered capability matrix

**Context:** Clients have different or absent install surfaces. All-auto would be false for ChatGPT/Grok/n8n.

**Options:**
- A. Promise Auto for all.
- B. Tiered Auto/Guided/Manual/Unsupported with one matrix.
- C. Manual only.

**Decision:** B.

**Consequences:** Some clients get a copy/prompt; none get a dead button. The matrix is the single source of truth; a client’s tier changes only with evidence and a CR.

**Reversal cost:** Low; matrix data change, not architecture.

## ADR-005 — Polling session status, not WebSocket

**Context:** The web needs progress while the Connector works.

**Options:**
- A. Poll `GET /api/connect/session/:id` every 1–2 seconds.
- B. WebSocket/SSE.
- C. No progress; only final.

**Decision:** A.

**Consequences:** Simple, restart-safe, works behind proxies. Slight delay; acceptable for a <60-second flow. Upgrade to SSE later if needed.

**Reversal cost:** Low.

## ADR-006 — Backup, atomic write, rollback by default

**Context:** Client configs may contain other MCP servers and user settings.

**Options:**
- A. Direct overwrite.
- B. Read-merge-write with validation.
- C. Backup + atomic replace + rollback.

**Decision:** C, with B for supported configs.

**Consequences:** More disk use and code; prevents data loss and supports repair. A is rejected as unsafe.

**Reversal cost:** Low; safety cannot be removed without a CR.
