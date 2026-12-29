// One customer, end to end, with simulated platforms: register, verify, approve,
// sign in, top up, connect, schedule, close the browser, and get the post out.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import test from "node:test";
import { CloudStore, CloudLedger } from "../../packages/cloud/dist/index.js";
import { cleanupTempDir, isoIn, makeTempDir, startWebServer, waitFor, httpJson, readJsonFileRetry } from "../helpers.mjs";

const PASSWORD = "JourneyDemo12345";
const OPERATOR = "operator-journey-2026";
const listen = (handler) => new Promise((resolve) => {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(handler(req, body))); });
  });
  server.listen(0, "127.0.0.1", () => resolve(server));
});

test("a new customer registers, pays, connects, and a scheduled post goes out with no browser open", async () => {
  const dir = await makeTempDir("relay-journey-");
  const dbPath = path.join(dir, "cloud.sqlite");
  const pricePath = path.join(dir, "prices.json");
  writeFileSync(pricePath, JSON.stringify({
    currency: "USD", unit: "milliUSD", free_allowance_milli_usd: 500,
    free_excluded_platforms: ["x"], prices: { x: { text: 20, video: 40 }, threads: { text: 20, video: 40 } },
  }));
  const mails = [];
  const mail = await listen((_req, body) => { mails.push(JSON.parse(body)); return { id: `m${mails.length}` }; });
  const stripe = await listen(() => ({ id: "cs_journey", url: "https://checkout.stripe.test/journey" }));
  const port = 45871;
  const server = await startWebServer({
    dataDir: path.join(dir, "owner"), port, label: "journey",
    env: {
      RELAY_CONSOLE_PASSWORD: OPERATOR,
      RELAY_CLOUD_ENABLED: "1", RELAY_CLOUD_DB: dbPath, RELAY_CLOUD_DATA_DIR: path.join(dir, "tenants"),
      RELAY_CLOUD_PRICES: pricePath, RELAY_CLOUD_TOKEN_KEY: Buffer.alloc(32, 61).toString("base64"),
      RELAY_CUSTOMER_SESSION_SECRET: "journey-session-secret-".repeat(3),
      RELAY_CLOUD_TENANT_SCHEDULER_MS: "1000", RELAY_OPEN_REGISTRATION: "1",
      RELAY_EMAIL_FROM: "Relay <hello@relay.test>", RELAY_RESEND_API_KEY: "test-key",
      RELAY_RESEND_API_BASE: `http://127.0.0.1:${mail.address().port}`,
      RELAY_PUBLIC_URL: `http://127.0.0.1:${port}`,
      RELAY_STRIPE_SECRET_KEY: "", RELAY_STRIPE_WEBHOOK_SECRET: "",
      STRIPE_SECRET_KEY: "sk_test_dummy", STRIPE_WEBHOOK_SECRET: "whsec_journey",
      RELAY_STRIPE_API_BASE: `http://127.0.0.1:${stripe.address().port}`,
    },
  });
  const cookieOf = (response) => response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  const call = async (pathname, { cookie, body, method = body ? "POST" : "GET", headers = {} } = {}) => {
    const response = await fetch(`${server.baseUrl}${pathname}`, {
      method, headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
      ...(body ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let json; try { json = JSON.parse(text); } catch { json = null; }
    return { status: response.status, json, text, headers: response.headers };
  };
  try {
    const email = "journey@example.test";
    const registered = await call("/api/register", { body: { name: "Journey", email, password: PASSWORD, confirmPassword: PASSWORD, website: "" } });
    assert.equal(registered.status, 201, registered.text);
    const verifyMail = mails.find((message) => /Verify your Relay Cloud registration/.test(message.subject));
    const token = new URL(verifyMail.text.match(/https?:\/\/\S+\/register\/verify\?token=[A-Za-z0-9_-]+/)[0]).searchParams.get("token");
    assert.equal((await call("/api/register/verify", { body: { token } })).status, 200);
    assert.notEqual((await call("/api/customer/login", { body: { email, password: PASSWORD } })).status, 200, "no sign-in before approval");

    const operator = cookieOf(await call("/api/login", { body: { password: OPERATOR } }));
    const pending = await call("/api/cloud/admin/registrations?status=pending_approval", { cookie: operator });
    const approved = await call(`/api/cloud/admin/registrations/${pending.json.entries[0].id}/approve`, { cookie: operator, method: "POST", body: {} });
    assert.equal(approved.status, 201, approved.text);

    const login = await call("/api/customer/login", { body: { email, password: PASSWORD } });
    assert.equal(login.status, 200, login.text);
    const cookie = cookieOf(login);
    const store = CloudStore.open(dbPath);
    const customerId = store.listCustomers().find((entry) => entry.email === email).id;
    store.close();

    const history = async () => (await call("/api/history", { cookie })).json.history;
    const connected = await call("/api/connect/x", { cookie, body: {} });
    assert.equal(connected.status, 200, connected.text);
    assert.equal(connected.json.mode, "connected");
    const unpaid = await call("/api/posts", { cookie, body: { platforms: ["x"], text: "No credit yet" } });
    assert.equal(unpaid.status, 402, "X needs paid credit, so it must not go out for free");
    assert.match(unpaid.text, /US\$0\.02 of paid credit/);
    assert.equal((await history()).length, 0);

    const checkout = await call("/api/billing/stripe-checkout", { cookie, body: { amount: 990 } });
    assert.equal(checkout.status, 200, checkout.text);
    const event = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: "cs_journey", mode: "payment", payment_status: "paid", amount_total: 990, currency: "usd", metadata: { customer_id: customerId, amount_milli: "9900" } } } });
    const at = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", "whsec_journey").update(`${at}.${event}`).digest("hex");
    assert.equal((await call("/api/stripe/webhook", { body: event, headers: { "stripe-signature": `t=${at},v1=${signature}` } })).status, 200);
    const spent = () => { const ledger = new CloudLedger(dbPath); try { return ledger.balanceWithHold(customerId); } finally { ledger.close(); } };
    const before = spent();
    assert.equal(before.balance, 9900, JSON.stringify(before));

    const later = await call("/api/posts", { cookie, body: { platforms: ["x"], text: "Changed my mind", scheduleAt: isoIn(3600_000) } });
    assert.equal(spent().held, 20, "a scheduled post holds its price");
    assert.equal((await call(`/api/queue/${later.json.jobId}/cancel`, { cookie, method: "POST", body: {} })).status, 200);
    assert.deepEqual(spent(), { balance: 9900, held: 0, available: 9900 }, "canceling returns the credit");

    const scheduled = await call("/api/posts", { cookie, body: { platforms: ["x"], text: "First post", scheduleAt: isoIn(3000) } });
    assert.equal(scheduled.json?.scheduled, true, scheduled.text);

    // No more requests with the customer's cookie: the server must do the rest.
    const tenantDb = path.join(dir, "tenants", customerId, "db.json");
    const job = await waitFor(async () => (await readJsonFileRetry(tenantDb)).queue.find((entry) => entry.status === "done"), { timeoutMs: 20000, label: "scheduled post to go out" });
    assert.ok(job);
    const after = await waitFor(() => { const now = spent(); return now.balance < 9900 ? now : null; }, { timeoutMs: 6000, label: "the X post to be charged" });
    assert.equal(after.balance, 9880, JSON.stringify(after));

    const now = await call("/api/posts", { cookie, body: { platforms: ["x"], text: "Second post, right now" } });
    assert.equal(now.json.results[0].ok, true, now.text);
    assert.equal(spent().balance, 9860);
    assert.equal((await history()).length, 2);
    assert.deepEqual(spent(), { balance: 9860, held: 0, available: 9860 }, "opening history charges nothing more");
  } finally {
    await server.stop();
    mail.close(); stripe.close();
    await cleanupTempDir(dir);
  }
});
