// Traceability: REQ-002, REQ-016, REQ-030
// Grant-demo acceptance: five isolated workspaces register, log in, connect one
// account per platform and validate a post concurrently. No live post is sent.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { CloudStore, issueCustomerInvite } from "../../packages/cloud/dist/index.js";
import {
  cleanupTempDir,
  httpJson,
  makeTempDir,
  requestSummary,
  startWebServer,
} from "../helpers.mjs";

const PORT = 45734;
const PASSWORD = "RelayDemo12345";
const TOKEN_KEY = Buffer.alloc(32, 51).toString("base64");
const SESSION_SECRET = "relay-demo-session-secret-32-chars";

function setupToken(url) {
  return new URL(url).searchParams.get("token");
}

function cookieFrom(response) {
  const values = response.headers.getSetCookie?.() ?? [];
  return values.map((value) => value.split(";")[0]).join("; ");
}

test("five concurrent demo workspaces register, connect and validate in isolation", async () => {
  const dir = await makeTempDir("relay-five-demo-");
  const dbPath = path.join(dir, "cloud.sqlite");
  const pricePath = path.join(dir, "prices.json");
  writeFileSync(pricePath, JSON.stringify({
    currency: "USD",
    unit: "milliUSD",
    free_allowance_milli_usd: 500,
    free_excluded_platforms: ["x"],
    prices: { x: { text: 20 }, threads: { text: 20 } },
  }));

  const store = CloudStore.open(dbPath);
  const invites = [];
  try {
    for (let index = 1; index <= 5; index += 1) {
      const customer = store.createCustomer({
        displayName: `Grant Demo ${index}`,
        email: `grant-demo-${index}@relay.demo`,
      });
      const invite = await issueCustomerInvite(store, null, {
        customer,
        purpose: "setup",
        publicBase: `http://127.0.0.1:${PORT}`,
        sendEmail: false,
      });
      invites.push({ customerId: customer.id, token: setupToken(invite.url) });
    }
  } finally {
    store.close();
  }

  const server = await startWebServer({
    dataDir: path.join(dir, "owner"),
    port: PORT,
    label: "five-demo",
    env: {
      RELAY_CLOUD_ENABLED: "1",
      RELAY_CLOUD_DB: dbPath,
      RELAY_CLOUD_DATA_DIR: path.join(dir, "tenants"),
      RELAY_CLOUD_PRICES: pricePath,
      RELAY_CLOUD_TOKEN_KEY: TOKEN_KEY,
      RELAY_CLOUD_TENANT_SCHEDULER_MS: "0",
      RELAY_CUSTOMER_SESSION_SECRET: SESSION_SECRET,
      RELAY_PUBLIC_URL: `http://127.0.0.1:${PORT}`,
    },
  });

  try {
    const results = await Promise.all(invites.map(async (invite, index) => {
      const setup = await httpJson(server.baseUrl, "/api/customer/accept-invite", {
        method: "POST",
        body: { token: invite.token, password: PASSWORD },
      });
      assert.equal(setup.ok, true, `setup ${index + 1} failed: ${requestSummary(setup)}`);
      const cookie = cookieFrom(setup);
      assert.ok(cookie, `setup ${index + 1} did not return a session cookie`);

      const connect = await httpJson(server.baseUrl, "/api/connect/x", {
        method: "POST",
        headers: { cookie },
        body: { label: `Grant demo ${index + 1}` },
      });
      assert.equal(connect.ok, true, `connect ${index + 1} failed: ${requestSummary(connect)}`);
      assert.equal(connect.json.account.platform, "x");

      const validate = await httpJson(server.baseUrl, "/api/validate", {
        method: "POST",
        headers: { cookie },
        body: { platforms: ["x"], text: `Grant demo workspace ${index + 1}` },
      });
      assert.equal(validate.ok, true, `validate ${index + 1} failed: ${requestSummary(validate)}`);

      const state = await httpJson(server.baseUrl, "/api/state", { headers: { cookie } });
      assert.equal(state.ok, true, `state ${index + 1} failed: ${requestSummary(state)}`);
      const accounts = (state.json.accounts ?? []).filter((account) => account.platform === "x");
      assert.equal(accounts.length, 1, `workspace ${index + 1} must have exactly one X account`);
      return {
        customerId: invite.customerId,
        accountId: accounts[0].id,
        handle: accounts[0].handle,
        label: accounts[0].label,
      };
    }));

    assert.equal(results.length, 5);
    assert.equal(new Set(results.map((result) => result.customerId)).size, 5);
    assert.equal(new Set(results.map((result) => result.label)).size, 5);
    assert.equal(new Set(results.map((result) => result.accountId)).size, 1, "mock identities may share an id across isolated tenants");
  } finally {
    await server.stop();
    await cleanupTempDir(dir);
  }
});
