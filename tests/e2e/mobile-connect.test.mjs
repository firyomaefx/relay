import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { startServer } from "../../apps/web/dist/server.js";

test("a callback without a customer session returns to login with a recovery reason", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "relay-mobile-connect-"));
  const running = await startServer({
    host: "127.0.0.1",
    port: 0,
    dataDir: root,
    password: null,
    env: {
      ...process.env,
      RELAY_MOCK: "1",
      RELAY_CUSTOMER_SESSION_SECRET: "mobile-connect-test-secret-0123456789abcdef",
    },
    logger: () => undefined,
  });
  try {
    const response = await fetch(`${running.url}/auth/callback/threads?code=abc&state=unknown`, { redirect: "manual" });
    assert.equal(response.status, 302);
    const location = response.headers.get("location") ?? "";
    assert.match(location, /^\/login\?oauth_session_lost=threads/);
  } finally {
    await running.close();
    try { await rm(root, { recursive: true, force: true }); } catch { /* Windows WAL release */ }
  }
});
