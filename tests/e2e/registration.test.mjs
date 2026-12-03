// Traceability: REQ-002
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { CloudStore } from "../../packages/cloud/dist/index.js";
import { cleanupTempDir, httpJson, makeTempDir, requestSummary, startWebServer } from "../helpers.mjs";

const PORT = 45861;
const TOKEN_KEY = Buffer.alloc(32, 52).toString("base64");

test("temporary registration stays pending for operator approval even when auto-approve is on", async () => {
  const dir = await makeTempDir("relay-register-");
  const dbPath = path.join(dir, "cloud.sqlite");
  const pricePath = path.join(dir, "prices.json");
  writeFileSync(pricePath, JSON.stringify({
    currency: "USD", unit: "milliUSD", free_allowance_milli_usd: 500,
    free_excluded_platforms: ["x"], prices: { x: { text: 20 }, threads: { text: 20 } },
  }));

  const server = await startWebServer({
    dataDir: path.join(dir, "owner"),
    port: PORT,
    label: "registration-e2e",
    env: {
      RELAY_CLOUD_ENABLED: "1",
      RELAY_CLOUD_DB: dbPath,
      RELAY_CLOUD_DATA_DIR: path.join(dir, "tenants"),
      RELAY_CLOUD_PRICES: pricePath,
      RELAY_CLOUD_TOKEN_KEY: TOKEN_KEY,
      RELAY_CLOUD_TENANT_SCHEDULER_MS: "0",
      RELAY_OPEN_REGISTRATION: "1",
      RELAY_WAITLIST_AUTO_APPROVE: "1",
      RELAY_WAITLIST_LIMIT: "5",
      RELAY_PUBLIC_URL: `http://127.0.0.1:${PORT}`,
    },
  });

  try {
    assert.equal((await httpJson(server.baseUrl, "/api/registration")).json.open, true);
    const page = await httpJson(server.baseUrl, "/register");
    assert.equal(page.ok, true, `register page failed: ${requestSummary(page)}`);

    const registrations = await Promise.all(Array.from({ length: 5 }, (_, index) => httpJson(server.baseUrl, "/api/waitlist", {
      method: "POST",
      body: { name: `Demo ${index + 1}`, email: `demo-${index + 1}@example.test`, source: "register" },
    })));
    for (const response of registrations) {
      assert.equal(response.ok, true, `registration failed: ${requestSummary(response)}`);
      assert.equal(response.json.status, "pending");
      assert.equal(response.json.approvalRequired, true);
      assert.equal(response.json.autoApproved, false);
      assert.equal(response.json.setupUrl, undefined);
    }

    const duplicate = await httpJson(server.baseUrl, "/api/waitlist", {
      method: "POST",
      body: { name: "Demo 1", email: "demo-1@example.test", source: "register" },
    });
    assert.equal(duplicate.json.duplicate, true);

    const store = CloudStore.open(dbPath);
    try {
      assert.equal(store.listCustomers().length, 0);
      assert.equal(store.listWaitlist("pending").length, 5);
    } finally {
      store.close();
    }
  } finally {
    await server.stop();
    await cleanupTempDir(dir);
  }
});
