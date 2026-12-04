import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { CloudStore } from "@relay/cloud";
import { startServer } from "../../apps/web/dist/server.js";
import { hashCustomerPassword } from "../../apps/web/dist/customer-auth.js";
import { cleanupTempDir, makeTempDir } from "../helpers.mjs";

function cookieFrom(response) {
  const raw = response.headers.getSetCookie?.() ?? [];
  const header = raw.find((value) => value.startsWith("relay_customer_session=")) || raw[0];
  assert.ok(header, "expected a customer session cookie");
  return header.split(";")[0];
}

test("approved customer can create, inspect and replace a Connect AI link", async () => {
  const root = await makeTempDir("relay-connect-ai-");
  const dbPath = path.join(root, "cloud.sqlite");
  const store = CloudStore.open(dbPath);
  const customer = store.createCustomer({ displayName: "Connect AI Customer", email: "connect-ai@example.com" });
  store.setCustomerPassword(customer.id, await hashCustomerPassword("connect-ai-password-2026"));
  store.close();

  const running = await startServer({
    host: "127.0.0.1",
    port: 0,
    dataDir: path.join(root, "owner"),
    password: "operator-password-2026",
    env: {
      ...process.env,
      RELAY_CLOUD_ENABLED: "1",
      RELAY_CLOUD_TOKEN_KEY: "b".repeat(64),
      RELAY_CLOUD_DB: dbPath,
      RELAY_CLOUD_DATA_DIR: path.join(root, "tenants"),
      RELAY_DATA_DIR: path.join(root, "owner"),
      RELAY_CLOUD_MCP_PORT: "43220",
      RELAY_CUSTOMER_SESSION_SECRET: "connect-ai-session-secret-".repeat(2),
      RELAY_CONSOLE_PASSWORD: "operator-password-2026",
      RELAY_PUBLIC_URL: "https://relay.example",
      RELAY_MOCK: "1",
    },
    logger: () => undefined,
  });

  try {
    const login = await fetch(`${running.url}/api/customer/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "connect-ai@example.com", password: "connect-ai-password-2026" }),
    });
    assert.equal(login.status, 200);
    const cookie = cookieFrom(login);

    const initial = await fetch(`${running.url}/api/state`, { headers: { cookie } });
    const initialState = await initial.json();
    assert.equal(initialState.mcp.verifiedAt, null);
    assert.equal(initialState.mcp.dismissedAt, null);
    assert.equal(initialState.mcp.activeLinks, 0);

    const created = await fetch(`${running.url}/api/mcp/connection`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: "{}",
    });
    assert.equal(created.status, 201);
    const link = await created.json();
    assert.match(link.url, /\/mcp\?token=rlc_/);
    assert.match(link.guideUrl, /\/connect\?token=rlc_/);

    const afterCreate = await fetch(`${running.url}/api/state`, { headers: { cookie } });
    assert.equal((await afterCreate.json()).mcp.activeLinks, 1);

    const status = await fetch(`${running.url}/api/mcp/connection`, { headers: { cookie } });
    const metadata = await status.json();
    assert.equal(metadata.activeLinks, 1);
    assert.equal(Object.hasOwn(metadata, "url"), false);

    const replaced = await fetch(`${running.url}/api/mcp/connection`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: "{}",
    });
    assert.equal(replaced.status, 201);
    const replacement = await replaced.json();
    assert.notEqual(replacement.prefix, link.prefix);

    const oldToken = new URL(link.url).searchParams.get("token");
    const newToken = new URL(replacement.url).searchParams.get("token");
    const verifier = CloudStore.open(dbPath);
    try {
      assert.throws(() => verifier.resolveConnectToken(oldToken));
      assert.equal(verifier.resolveConnectToken(newToken).customer.id, customer.id);
    } finally {
      verifier.close();
    }

    const analytics = await fetch(`${running.url}/api/analytics?days=30`, { headers: { cookie } });
    assert.equal(analytics.status, 200);
    const performance = await analytics.json();
    assert.equal(performance.days, 30);
    assert.equal(performance.totals.posts, 0);
    assert.ok(Array.isArray(performance.platforms));

    const dismissed = await fetch(`${running.url}/api/mcp/connection/dismiss`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: "{}",
    });
    assert.equal(dismissed.status, 200);
    const afterDismiss = await fetch(`${running.url}/api/state`, { headers: { cookie } });
    assert.ok((await afterDismiss.json()).mcp.dismissedAt);
  } finally {
    await running.close();
    try { await cleanupTempDir(root); } catch { /* Windows WAL release */ }
  }
});
