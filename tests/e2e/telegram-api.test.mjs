// Telegram channel connect and scheduled publish through the web API.
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { cleanupTempDir, httpJson, makeTempDir, requestSummary, startWebServer } from "../helpers.mjs";

const PORT = 45771;
const TOKEN = "123456:AAH-e2e-telegram-token-value";

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function startFakeTelegram() {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const method = url.pathname.split("/").filter(Boolean)[1] ?? "";
    const raw = await readBody(req);
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
    calls.push({ method, body });
    const send = (payload) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    if (method === "getMe") return send({ ok: true, result: { id: 123456, username: "relay_e2e_bot" } });
    if (method === "getChat") {
      return send({
        ok: true,
        result: { id: -1001234567890, type: "channel", title: "Relay E2E Channel", username: "relay_e2e_channel" },
      });
    }
    if (method === "getChatMember") {
      return send({ ok: true, result: { status: "administrator", can_post_messages: true } });
    }
    if (method === "sendMessage") {
      return send({
        ok: true,
        result: { message_id: 77, chat: { id: -1001234567890, type: "channel", username: "relay_e2e_channel" } },
      });
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, description: "Not Found" }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    calls,
    base: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test("Telegram connects, publishes, schedules and disconnects through /api", async () => {
  const dir = await makeTempDir("relay-telegram-api-");
  const fake = await startFakeTelegram();
  const server = await startWebServer({
    dataDir: path.join(dir, "data"),
    port: PORT,
    label: "telegram-api",
    env: { RELAY_MOCK: "0", TELEGRAM_API_BASE: fake.base },
  });
  try {
    const shell = await httpJson(server.baseUrl, "/");
    assert.match(shell.text, /id="telegramModal"/);
    assert.match(shell.text, /id="telegramForm"/);
    const appJs = await httpJson(server.baseUrl, "/app.js");
    assert.match(appJs.text, /Connect Telegram channel/);
    assert.match(appJs.text, /data-close-telegram/);

    const before = await httpJson(server.baseUrl, "/api/state");
    assert.equal(before.json.settings.platforms.some((entry) => entry.platform === "telegram"), true);
    assert.equal(before.json.limits.some((entry) => entry.platform === "telegram" && entry.maxTextLength === 4096), true);

    const connected = await httpJson(server.baseUrl, "/api/connect/telegram", {
      method: "POST",
      body: { token: TOKEN, channel: "@relay_e2e_channel", label: "E2E channel" },
    });
    assert.equal(connected.status, 200, requestSummary(connected));
    assert.equal(connected.json.account.platform, "telegram");
    assert.equal(connected.json.account.mode, "live");
    assert.equal(JSON.stringify(connected.json).includes(TOKEN), false, "API must not return the bot token");

    const posted = await httpJson(server.baseUrl, "/api/posts", {
      method: "POST",
      body: { draft: { platforms: ["telegram"], text: "Telegram e2e post" } },
    });
    assert.equal(posted.status, 200, requestSummary(posted));
    assert.equal(posted.json.results[0].platform, "telegram");
    assert.equal(posted.json.results[0].ok, true);
    assert.equal(posted.json.results[0].mode, "live");
    assert.equal(fake.calls.some((call) => call.method === "sendMessage" && call.body.text === "Telegram e2e post"), true);

    const scheduleAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const scheduled = await httpJson(server.baseUrl, "/api/posts", {
      method: "POST",
      body: { draft: { platforms: ["telegram"], text: "Telegram scheduled post", scheduleAt } },
    });
    assert.equal(scheduled.status, 200, requestSummary(scheduled));
    assert.equal(scheduled.json.scheduled, true);
    assert.ok(scheduled.json.jobId);
    const queue = await httpJson(server.baseUrl, "/api/queue");
    const queued = (queue.json.queue ?? []).find((job) => job.id === scheduled.json.jobId);
    assert.equal(queued?.draft?.platforms?.includes("telegram"), true);

    const disconnected = await httpJson(server.baseUrl, "/api/disconnect/telegram", { method: "POST", body: {} });
    assert.equal(disconnected.status, 200, requestSummary(disconnected));
    const state = await httpJson(server.baseUrl, "/api/state");
    assert.equal(state.json.accounts.some((account) => account.platform === "telegram"), false);
  } finally {
    await server.stop();
    await fake.close();
    await cleanupTempDir(dir);
  }
});
