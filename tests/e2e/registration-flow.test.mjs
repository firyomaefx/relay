// Traceability: REQ-002
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { CloudStore } from "../../packages/cloud/dist/index.js";
import { verifyCustomerPassword } from "../../apps/web/dist/customer-auth.js";
import { cleanupTempDir, httpJson, makeTempDir, requestSummary, startWebServer } from "../helpers.mjs";

const WEB_PORT = 45863;
const EMAIL_PORT = 45862;
const TOKEN_KEY = Buffer.alloc(32, 53).toString("base64");
const PASSWORD = "RelayDemo12345";

test("five registrations verify and become login-ready only after approval", async () => {
  const dir = await makeTempDir("relay-register-flow-");
  const dbPath = path.join(dir, "cloud.sqlite");
  const pricePath = path.join(dir, "prices.json");
  writeFileSync(pricePath, JSON.stringify({
    currency: "USD", unit: "milliUSD", free_allowance_milli_usd: 500,
    free_excluded_platforms: ["x"], prices: { x: { text: 20 }, threads: { text: 20 } },
  }));

  const messages = [];
  const mail = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      try { messages.push(JSON.parse(body)); } catch { messages.push({ raw: body }); }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: `mail_${messages.length}` }));
    });
  });
  await new Promise((resolve) => mail.listen(EMAIL_PORT, "127.0.0.1", resolve));

  const server = await startWebServer({
    dataDir: path.join(dir, "owner"),
    port: WEB_PORT,
    label: "registration-flow",
    env: {
      RELAY_CLOUD_ENABLED: "1",
      RELAY_CLOUD_DB: dbPath,
      RELAY_CLOUD_DATA_DIR: path.join(dir, "tenants"),
      RELAY_CLOUD_PRICES: pricePath,
      RELAY_CLOUD_TOKEN_KEY: TOKEN_KEY,
      RELAY_CLOUD_TENANT_SCHEDULER_MS: "0",
      RELAY_OPEN_REGISTRATION: "1",
      RELAY_WAITLIST_AUTO_APPROVE: "1",
      RELAY_WAITLIST_LIMIT: "25",
      RELAY_REGISTRATION_LIMIT: "5",
      RELAY_EMAIL_FROM: "Relay <hello@relay.test>",
      RELAY_RESEND_API_KEY: "test-key",
      RELAY_RESEND_API_BASE: `http://127.0.0.1:${EMAIL_PORT}`,
      RELAY_PUBLIC_URL: `http://127.0.0.1:${WEB_PORT}`,
    },
  });

  try {
    assert.equal((await httpJson(server.baseUrl, "/api/registration")).json.open, true);
    assert.equal((await httpJson(server.baseUrl, "/register")).status, 200);

    const registrations = await Promise.all(Array.from({ length: 5 }, (_, index) => httpJson(server.baseUrl, "/api/register", {
      method: "POST",
      body: { name: `Demo User ${index + 1}`, email: `demo-${index + 1}@example.test`, password: PASSWORD, confirmPassword: PASSWORD, website: "" },
    })));
    for (const response of registrations) {
      assert.equal(response.status, 201, `registration failed: ${requestSummary(response)}`);
      assert.equal(response.json.status, "unverified");
    }

    const overLimit = await httpJson(server.baseUrl, "/api/register", {
      method: "POST",
      body: { name: "Over Limit", email: "over-limit@example.test", password: PASSWORD, confirmPassword: PASSWORD },
    });
    assert.equal(overLimit.status, 409, requestSummary(overLimit));
    assert.equal(overLimit.json.code, "registration_full");

    const verifyUrls = messages
      .filter((message) => String(message.subject ?? "").includes("Verify your Relay Cloud registration"))
      .map((message) => String(message.text ?? "").match(/https?:\/\/\S+\/register\/verify\?token=[A-Za-z0-9_-]+/)?.[0])
      .filter(Boolean);
    assert.equal(verifyUrls.length, 5, "each registration should send one verification email");

    for (const url of verifyUrls) {
      const token = new URL(url).searchParams.get("token");
      const verified = await httpJson(server.baseUrl, "/api/register/verify", { method: "POST", body: { token } });
      assert.equal(verified.status, 200, `verify failed: ${requestSummary(verified)}`);
      assert.equal(verified.json.status, "pending_approval");
    }

    const pending = await httpJson(server.baseUrl, "/api/cloud/admin/registrations?status=pending_approval");
    assert.equal(pending.status, 200, requestSummary(pending));
    assert.equal(pending.json.entries.length, 5);

    for (const entry of pending.json.entries) {
      const approved = await httpJson(server.baseUrl, `/api/cloud/admin/registrations/${entry.id}/approve`, { method: "POST", body: {} });
      assert.equal(approved.status, 201, `approval failed: ${requestSummary(approved)}`);
      assert.equal(approved.json.emailSent, true);
    }

    const store = CloudStore.open(dbPath);
    try {
      const customers = store.listCustomers().filter((customer) => customer.email.endsWith("@example.test"));
      assert.equal(customers.length, 5);
      assert.equal(store.listPendingRegistrations("approved").length, 5);
      for (const customer of customers) {
        const auth = store.getCustomerAuthById(customer.id);
        assert.ok(auth?.passwordHash, "approved customer must have a password hash");
        assert.notEqual(auth.passwordHash, PASSWORD, "password must not be stored in plaintext");
        assert.equal(await verifyCustomerPassword(PASSWORD, auth.passwordHash), true, "registration password must work for login");
      }
    } finally {
      store.close();
    }
  } finally {
    await server.stop();
    await new Promise((resolve) => mail.close(resolve));
    await cleanupTempDir(dir);
  }
});
