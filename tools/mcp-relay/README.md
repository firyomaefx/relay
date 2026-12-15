# mcp-relay — Relay social-publishing MCP in DeepSeek Harness

Configuration-only bundle that inserts one `@deepseek-ai/dsh-mcp-client` row into
the `desktop` profile so the workspace's own Relay MCP server answers as
`mcp__relay__*`.

| Row id | serverName | Transport | Command |
| --- | --- | --- | --- |
| `mcp-relay` | `relay` | stdio | `node apps/mcp/dist/index.js --data-dir <repo>/.data --console-url http://127.0.0.1:4317` |

## Install / reinstall

```
plugin_manager { action: "install_bundle", target: "C:\\Users\\User\\Documents\\deepseek-harness\\default-workspace\\tools\\mcp-relay" }
```

Repair in place: the row id `mcp-relay` must stay unique in the profile.

## Why

`AGENTS.md` requires Relay MCP tools for posting to X, Threads, TikTok, YouTube
and Instagram — not shell or browser automation. Before this row existed, no
`mcp__relay__*` tools were available to the agent, so posting had no sanctioned
path inside Harness.

## Prerequisites / notes

- Build the server first if `apps/mcp/dist/index.js` is stale: `npm run build -w @relay/mcp`
  (the repo-level `npm run mcp` does build + start the stdio server for a terminal session).
- The `--console-url` is only used for live OAuth callbacks; the MCP server itself
  stays usable while the Relay console (`http://127.0.0.1:4317`) is stopped.
- `--http` mode (token-protected Streamable HTTP on port 4320) is a different
  transport; this bundle deliberately uses stdio, which the Harness spawns itself.
- Never publish to a real account without explicit content and instruction.
