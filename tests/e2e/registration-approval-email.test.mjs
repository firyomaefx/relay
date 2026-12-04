// Traceability: REQ-002
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { CloudStore, createInviteToken } from "../../packages/cloud/dist/index.js";
import { cleanupTempDir, httpJson, makeTempDir, requestSummary, startWebServer } from "../helpers.mjs";

const WEB_PORT = 45864;
const EMAIL_PORT = 45865;
const TOKEN_KEY = Buffer.alloc(32, 54).toString("base64");
const APPROVAL_SECRET = "registration-approval-test-secret-".repeat(2);
const PASSWORD = "RelayDemo12345";

async function waitFor(predicate, timeoutMs = 3000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = predicate();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}

test("verified registration notifies the operator and approves through a signed link", async () => {
  const dir = await makeTempDir("relay-approval-email-");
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
    label: "registration-approval-email",
    env: {
      RELAY_CLOUD_ENABLED: "1",
      RELAY_CLOUD_DB: dbPath,
      RELAY_CLOUD_DATA_DIR: path.join(dir, "tenants"),
      RELAY_CLOUD_PRICES: pricePath,
      RELAY_CLOUD_TOKEN_KEY: TOKEN_KEY,
      RELAY_CLOUD_TENANT_SCHEDULER_MS: "0",
      RELAY_OPEN_REGISTRATION: "1",
      RELAY_REGISTRATION_LIMIT: "10",
      RELAY_EMAIL_FROM: "Relay <hello@relay.test>",
      RELAY_OPERATOR_EMAIL: "ops@relay.test",
      RELAY_REGISTRATION_APPROVAL_SECRET: APPROVAL_SECRET,
      RELAY_RESEND_API_KEY: "test-key",
      RELAY_RESEND_API_BASE: `http://127.0.0.1:${EMAIL_PORT}`,
      RELAY_PUBLIC_URL: `http://127.0.0.1:${WEB_PORT}`,
    },
  });

  try {
    const created = await httpJson(server.baseUrl, "/api/register", {
      method: "POST",
      body: { name: "Approval Test", email: "approval@example.test", password: PASSWORD, confirmPassword: PASSWORD },
    });
    assert.equal(created.status, 201, requestSummary(created));

    const verifyMail = await waitFor(() => messages.find((message) => String(message.subject ?? "").includes("Verify your Relay Cloud registration")));
    assert.ok(verifyMail, "verification email should arrive");
    const verifyUrl = String(verifyMail.text).match(/https?:\/\/\S+\/register\/verify\?token=[A-Za-z0-9_-]+/)?.[0];
    assert.ok(verifyUrl, "verification URL should be present");
    const verifyToken = new URL(verifyUrl).searchParams.get("token");
    const verified = await httpJson(server.baseUrl, "/api/register/verify", { method: "POST", body: { token: verifyToken } });
    assert.equal(verified.status, 200, requestSummary(verified));
    assert.equal(verified.json.status, "pending_approval");

    const operatorMail = await waitFor(() => messages.find((message) => String(message.subject ?? "").includes("Relay registration awaiting approval")));
    assert.ok(operatorMail, "operator notification should arrive");
    assert.deepEqual(operatorMail.to, ["ops@relay.test"]);
    assert.match(String(operatorMail.text), /Approval Test/);
    assert.match(String(operatorMail.text), /approval@example\.test/);

    const approvalUrl = String(operatorMail.text).match(/https?:\/\/\S+\/approve-registration#token=[A-Za-z0-9_.-]+/)?.[0];
    assert.ok(approvalUrl, "signed approval URL should be present");
    const approvalToken = new URL(approvalUrl).hash.replace(/^#token=/, "");

    const page = await httpJson(server.baseUrl, "/approve-registration");
    assert.equal(page.status, 200);
    assert.match(String(page.text), /approve-registration\.js/);

    const lookup = await httpJson(server.baseUrl, "/api/register/approval/lookup", { method: "POST", body: { token: approvalToken } });
    assert.equal(lookup.status, 200, requestSummary(lookup));
    assert.equal(lookup.json.name, "Approval Test");
    assert.equal(lookup.json.email, "approval@example.test");
    assert.equal(lookup.json.status, "pending_approval");

    const tampered = await httpJson(server.baseUrl, "/api/register/approval/lookup", { method: "POST", body: { token: `${approvalToken.slice(0, -2)}xx` } });
    assert.equal(tampered.status, 400, requestSummary(tampered));

    const approved = await httpJson(server.baseUrl, "/api/register/approval", { method: "POST", body: { token: approvalToken, action: "approve" } });
    assert.equal(approved.status, 200, requestSummary(approved));
    assert.equal(approved.json.status, "approved");
    assert.equal(approved.json.emailSent, true);

    const replay = await httpJson(server.baseUrl, "/api/register/approval", { method: "POST", body: { token: approvalToken, action: "approve" } });
    assert.equal(replay.status, 409, requestSummary(replay));

    const customerMail = await waitFor(() => messages.find((message) => String(message.subject ?? "").includes("account is approved")));
    assert.ok(customerMail, "customer approval email should arrive");
    assert.equal(messages.filter((message) => String(message.subject ?? "").includes("Relay registration awaiting approval")).length, 1, "verification should notify exactly once");

    const store = CloudStore.open(dbPath);
    try {
      const customer = store.getCustomerAuthByEmail("approval@example.test");
      assert.ok(customer?.customer.id, "customer should exist after approval");
      assert.equal(store.listPendingRegistrations("approved").length, 1);
      assert.ok(store.getPendingRegistration(store.listPendingRegistrations("approved")[0].id)?.operatorNotifiedAt);
    } finally {
      store.close();
    }
  } finally {
    await server.stop();
    await new Promise((resolve) => mail.close(resolve));
    await cleanupTempDir(dir);
  }
});


test("startup sweep notifies the operator about a registration verified before deploy", async () => {
  const dir = await makeTempDir("relay-approval-backfill-");
  const dbPath = path.join(dir, "cloud.sqlite");
  const pricePath = path.join(dir, "prices.json");
  writeFileSync(pricePath, JSON.stringify({
    currency: "USD", unit: "milliUSD", free_allowance_milli_usd: 500,
    free_excluded_platforms: ["x"], prices: { x: { text: 20 } },
  }));
  const store = CloudStore.open(dbPath);
  const token = createInviteToken();
  const created = store.createPendingRegistration({
    name: "Backfill User",
    email: "backfill@example.test",
    passwordHash: "unused-hash",
    verificationTokenHash: token.tokenHash,
    verificationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
  });
  store.verifyPendingRegistration(token.tokenHash);
  store.close();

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
  await new Promise((resolve) => mail.listen(EMAIL_PORT + 2, "127.0.0.1", resolve));

  const server = await startWebServer({
    dataDir: path.join(dir, "owner"),
    port: WEB_PORT + 2,
    label: "registration-approval-backfill",
    env: {
      RELAY_CLOUD_ENABLED: "1",
      RELAY_CLOUD_DB: dbPath,
      RELAY_CLOUD_DATA_DIR: path.join(dir, "tenants"),
      RELAY_CLOUD_PRICES: pricePath,
      RELAY_CLOUD_TOKEN_KEY: TOKEN_KEY,
      RELAY_CLOUD_TENANT_SCHEDULER_MS: "0",
      RELAY_OPEN_REGISTRATION: "1",
      RELAY_EMAIL_FROM: "Relay <hello@relay.test>",
      RELAY_OPERATOR_EMAIL: "ops@relay.test",
      RELAY_REGISTRATION_APPROVAL_SECRET: APPROVAL_SECRET,
      RELAY_RESEND_API_KEY: "test-key",
      RELAY_RESEND_API_BASE: `http://127.0.0.1:${EMAIL_PORT + 2}`,
      RELAY_PUBLIC_URL: `http://127.0.0.1:${WEB_PORT + 2}`,
    },
  });
  try {
    const operatorMail = await waitFor(() => messages.find((message) => String(message.subject ?? "").includes("Relay registration awaiting approval")), 4000);
    assert.ok(operatorMail, "startup sweep should notify for an existing pending registration");
    assert.match(String(operatorMail.text), /Backfill User/);
    const reopened = CloudStore.open(dbPath);
    try {
      assert.ok(reopened.getPendingRegistration(created.entry.id)?.operatorNotifiedAt);
    } finally {
      reopened.close();
    }
  } finally {
    await server.stop();
    await new Promise((resolve) => mail.close(resolve));
    await cleanupTempDir(dir);
  }
});
