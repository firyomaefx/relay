
import assert from "node:assert/strict";
import test from "node:test";
import { probeMcpTool } from "../../packages/connector/dist/verify.js";

const rpc = (body, headers = {}) => new Response(JSON.stringify(body), {
  status: 200,
  headers: { "content-type": "application/json", ...headers },
});

test("probeMcpTool runs relay_accounts and reads the account count", async () => {
  let calls = 0;
  const fakeFetch = async (_url, init) => {
    calls += 1;
    const payload = JSON.parse(String(init?.body ?? "{}"));
    if (payload.method === "initialize") {
      return rpc({ jsonrpc: "2.0", id: payload.id, result: { protocolVersion: "2025-06-18" } }, { "mcp-session-id": "s1" });
    }
    if (payload.method === "notifications/initialized") return new Response("", { status: 202 });
    if (payload.method === "tools/call") {
      return rpc({
        jsonrpc: "2.0",
        id: payload.id,
        result: {
          content: [{ type: "text", text: "Relay accounts — 2 connected, 1 platform(s) publishing live." }],
          structuredContent: { accounts: [{ id: "a" }, { id: "b" }] },
        },
      });
    }
    throw new Error(`unexpected method ${payload.method}`);
  };
  const result = await probeMcpTool("https://example.test/mcp", "rlc_test", "relay_accounts", fakeFetch);
  assert.equal(calls, 3);
  assert.equal(result.accountCount, 2);
  assert.match(result.summary, /2 connected/);
});
