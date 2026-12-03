// Traceability: REQ-016
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { CloudLedger, CloudStore } from "../../packages/cloud/dist/index.js";
import { cleanupTempDir, makeTempDir, repoRoot, sleep, spawnNode, waitFor } from "../helpers.mjs";

const TOKEN_KEY = Buffer.alloc(32, 46).toString("base64");
const PORT = 44997;

async function call(base, key, name, args = {}) {
  const response = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${key}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const body = await response.json();
  return { isError: Boolean(body?.result?.isError), text: String(body?.result?.content?.[0]?.text ?? "") };
}

test("cloud supports exactly one account per platform; top-ups do not unlock multi-account", async () => {
  const dir = await makeTempDir("relay-single-cloud-");
  const dbPath = path.join(dir, "cloud.sqlite");
  const pricePath = path.join(dir, "prices.json");
  const { writeFileSync } = await import("node:fs");
  writeFileSync(pricePath, JSON.stringify({
    currency: "USD", unit: "milliUSD", free_allowance_milli_usd: 500,
    free_excluded_platforms: ["x"], prices: { x: { text: 20 }, threads: { text: 20 } },
  }));
  const store = CloudStore.open(dbPath);
  const customer = store.createCustomer({ displayName: "Single Account Customer" });
  const key = store.createApiKey(customer.id, "single");
  store.close();

  const child = spawnNode("apps/mcp/dist/cloud-entry.js", {
    cwd: repoRoot,
    env: {
      ...process.env, RELAY_CLOUD_ENABLED: "1", RELAY_CLOUD_TOKEN_KEY: TOKEN_KEY,
      RELAY_CLOUD_DB: dbPath, RELAY_CLOUD_DATA_DIR: path.join(dir, "tenants"),
      RELAY_CLOUD_PRICES: pricePath, RELAY_DATA_DIR: path.join(dir, "owner"),
      RELAY_CLOUD_MCP_PORT: String(PORT), RELAY_MOCK: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const base = `http://127.0.0.1:${PORT}`;
  let ledger;
  try {
    await waitFor(async () => {
      try { return (await fetch(`${base}/health`)).ok; } catch { return false; }
    }, { label: "cloud MCP health" });

    assert.equal((await call(base, key.key, "relay_connect", { platform: "x" })).isError, false);
    const second = await call(base, key.key, "relay_connect", { platform: "x" });
    assert.equal(second.isError, true);
    assert.match(second.text, /one account per platform/i);

    // Any paid top-up remains credit only. It must not unlock a second account.
    ledger = new CloudLedger(dbPath);
    ledger.recordTopup({ customerId: customer.id, amount: 9900, reference: "SINGLE-9.90" });
    const secondAfterStarter = await call(base, key.key, "relay_connect", { platform: "x" });
    assert.equal(secondAfterStarter.isError, true);
    assert.match(secondAfterStarter.text, /coming soon/i);

    ledger.recordTopup({ customerId: customer.id, amount: 49900, reference: "SINGLE-49.90" });
    const secondAfterScale = await call(base, key.key, "relay_connect", { platform: "x" });
    assert.equal(secondAfterScale.isError, true);
    assert.match(secondAfterScale.text, /coming soon/i);

    const status = await call(base, key.key, "relay_cloud_accounts", { action: "status" });
    const body = JSON.parse(status.text);
    assert.equal(body.tier.id, "single");
    assert.equal(body.multiAccount, "pending");
    assert.equal(body.platforms.x.used, 1);
    assert.equal(body.platforms.x.limit, 1);
  } finally {
    child.kill("SIGTERM");
    ledger?.close();
    await sleep(300);
    await cleanupTempDir(dir);
  }
});
