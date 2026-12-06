// Traceability: REQ-016
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { createRelay } from "../../packages/platforms/dist/index.js";
import { cleanupTempDir, makeTempDir, writeTinyPng } from "../helpers.mjs";

const TOKEN = "123456:AAH-test-token-value-for-relay";

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function startFakeTelegram() {
  const state = { mode: "ok", requests: [] };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const parts = url.pathname.split("/").filter(Boolean);
    const method = parts[1] ?? "";
    const bodyText = await readBody(req);
    let body = {};
    try { body = bodyText ? JSON.parse(bodyText) : {}; } catch { body = {}; }
    state.requests.push({ method, body, raw: bodyText, contentType: req.headers["content-type"] ?? "" });
    const send = (status, payload) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    if (method === "getMe") {
      if (state.mode === "invalid-token") return send(401, { ok: false, description: "Unauthorized" });
      return send(200, { ok: true, result: { id: 123456, username: "relay_test_bot", first_name: "Relay" } });
    }
    if (method === "getChat") {
      if (state.mode === "not-found") return send(400, { ok: false, description: "Bad Request: chat not found" });
      if (state.mode === "not-channel") {
        return send(200, { ok: true, result: { id: -1001234567890, type: "supergroup", title: "Group" } });
      }
      return send(200, {
        ok: true,
        result: { id: -1001234567890, type: "channel", title: "Relay Test Channel", username: "relay_test_channel" },
      });
    }
    if (method === "getChatMember") {
      if (state.mode === "not-admin") {
        return send(200, { ok: true, result: { status: "member" } });
      }
      if (state.mode === "no-post") {
        return send(200, { ok: true, result: { status: "administrator", can_post_messages: false } });
      }
      return send(200, { ok: true, result: { status: "administrator", can_post_messages: true } });
    }
    if (method === "sendMessage" || method === "sendPhoto" || method === "sendVideo") {
      return send(200, {
        ok: true,
        result: {
          message_id: 42,
          chat: { id: -1001234567890, type: "channel", username: "relay_test_channel" },
        },
      });
    }
    return send(404, { ok: false, description: "Not Found" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  return {
    state,
    base: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function withRelay(run) {
  const dir = await makeTempDir("relay-telegram-");
  const fake = await startFakeTelegram();
  const relay = await createRelay({
    dataDir: dir,
    env: { ...process.env, RELAY_MOCK: "0", TELEGRAM_API_BASE: fake.base },
    forceMock: false,
    logger: () => undefined,
  });
  try {
    await run({ relay, fake, dir });
  } finally {
    await relay.close();
    await fake.close();
    await cleanupTempDir(dir);
  }
}

test("Telegram connects a channel and publishes text", async () => {
  await withRelay(async ({ relay, fake, dir }) => {
    const account = await relay.connectWithToken("telegram", TOKEN, "https://t.me/relay_test_channel", { label: "Test channel" });
    assert.equal(account.platform, "telegram");
    assert.equal(account.externalId, "-1001234567890");
    assert.equal(account.handle, "relay_test_channel");
    assert.equal(account.mode, "live");
    const db = await readFile(path.join(dir, "db.json"), "utf8");
    assert.equal(db.includes(TOKEN), false, "bot token must not be stored in plaintext");

    const created = await relay.createPost({ platforms: ["telegram"], text: "Hello from Relay" });
    assert.equal(created.results[0]?.ok, true);
    assert.equal(created.results[0]?.mode, "live");
    assert.equal(created.results[0]?.postId, "42");
    assert.equal(created.results[0]?.url, "https://t.me/relay_test_channel/42");

    const send = fake.state.requests.find((entry) => entry.method === "sendMessage");
    assert.equal(send?.body.chat_id, "-1001234567890");
    assert.equal(send?.body.text, "Hello from Relay");
  });
});

test("Telegram rejects a bot that is not a channel administrator", async () => {
  await withRelay(async ({ relay, fake }) => {
    fake.state.mode = "not-admin";
    await assert.rejects(
      () => relay.connectWithToken("telegram", TOKEN, "@relay_test_channel"),
      (error) => error.code === "telegram_bot_not_admin" && !String(error.message).includes(TOKEN),
    );
    assert.deepEqual(await relay.accounts(), []);
  });
});

test("Telegram rejects a non-channel chat and a bot without post permission", async () => {
  await withRelay(async ({ relay, fake }) => {
    fake.state.mode = "not-channel";
    await assert.rejects(
      () => relay.connectWithToken("telegram", TOKEN, "@relay_test_channel"),
      (error) => error.code === "telegram_not_a_channel",
    );
    fake.state.mode = "no-post";
    await assert.rejects(
      () => relay.connectWithToken("telegram", TOKEN, "@relay_test_channel"),
      (error) => error.code === "telegram_bot_cannot_post",
    );
  });
});

test("Telegram accepts one local image and sends a multipart photo", async () => {
  await withRelay(async ({ relay, fake, dir }) => {
    await relay.connectWithToken("telegram", TOKEN, "@relay_test_channel");
    const image = await writeTinyPng(path.join(dir, "tiny.png"));
    const created = await relay.createPost({
      platforms: ["telegram"],
      text: "Photo caption",
      media: [{ kind: "image", path: image }],
    });
    assert.equal(created.results[0]?.ok, true);
    const send = fake.state.requests.find((entry) => entry.method === "sendPhoto");
    assert.match(send?.contentType ?? "", /multipart\/form-data/);
    assert.match(String(send?.raw ?? ""), /Photo caption/);
  });
});

test("Telegram enforces the 1024-character caption limit", async () => {
  await withRelay(async ({ relay, dir }) => {
    await relay.connectWithToken("telegram", TOKEN, "@relay_test_channel");
    const image = await writeTinyPng(path.join(dir, "tiny.png"));
    const report = await relay.validate({
      platforms: ["telegram"],
      text: "x".repeat(1025),
      media: [{ kind: "image", path: image }],
    });
    assert.equal(report.ok, false);
    assert.equal(report.issues.some((issue) => issue.code === "caption_too_long"), true);
  });
});

test("Telegram enforces the 4096-character text limit", async () => {
  await withRelay(async ({ relay }) => {
    const report = await relay.validate({
      platforms: ["telegram"],
      text: "x".repeat(4097),
    });
    assert.equal(report.ok, false);
    assert.equal(report.issues.some((issue) => issue.code === "text_too_long"), true);
  });
});

test("Telegram token is not present in provider errors", async () => {
  await withRelay(async ({ relay, fake }) => {
    fake.state.mode = "invalid-token";
    await assert.rejects(
      () => relay.connectWithToken("telegram", TOKEN, "@relay_test_channel"),
      (error) => error.code === "telegram_token_invalid" && !String(error.message).includes(TOKEN),
    );
  });
});
