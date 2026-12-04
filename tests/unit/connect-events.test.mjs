// Traceability: REQ-016
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { CloudStore } from "../../packages/cloud/dist/index.js";
import { classifyConnectDevice } from "../../apps/web/dist/server.js";
import { cleanupTempDir, makeTempDir } from "../helpers.mjs";

test("connect device classifier separates mobile browsers and in-app browsers", () => {
  assert.equal(classifyConnectDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1"), "ios-safari");
  assert.equal(classifyConnectDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) CriOS/120.0 Mobile/15E148 Safari/604.1"), "ios-chrome");
  assert.equal(classifyConnectDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36"), "android-chrome");
  assert.equal(classifyConnectDevice("Mozilla/5.0 (Linux; Android 14; SM-S918B) SamsungBrowser/23.0 Chrome/115.0 Mobile Safari/537.36"), "android-samsung");
  assert.equal(classifyConnectDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Telegram/10.0"), "inapp:telegram");
  assert.equal(classifyConnectDevice("Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Instagram 300.0"), "inapp:instagram");
  assert.equal(classifyConnectDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36"), "desktop");
});

test("connect events aggregate by provider and device", async () => {
  const dir = await makeTempDir("relay-connect-events-");
  const store = CloudStore.open(path.join(dir, "cloud.sqlite"));
  try {
    store.recordConnectEvent({ platform: "threads", stage: "start", deviceClass: "ios-safari" });
    store.recordConnectEvent({ platform: "threads", stage: "callback_success", deviceClass: "ios-safari" });
    store.recordConnectEvent({ platform: "threads", stage: "callback_session_lost", deviceClass: "inapp:telegram" });
    store.recordConnectEvent({ platform: "youtube", stage: "start", deviceClass: "android-chrome" });
    store.recordConnectEvent({ platform: "youtube", stage: "callback_error", deviceClass: "android-chrome", errorCode: "oauth_callback_failed" });
    const rows = store.connectHealth(7);
    const threads = rows.find((row) => row.platform === "threads" && row.device_class === "ios-safari");
    assert.equal(Number(threads?.starts), 1);
    assert.equal(Number(threads?.successes), 1);
    const youtube = rows.find((row) => row.platform === "youtube");
    assert.equal(Number(youtube?.starts), 1);
    assert.equal(Number(youtube?.failures), 1);
    const lost = rows.find((row) => row.device_class === "inapp:telegram");
    assert.equal(Number(lost?.session_lost), 1);

    const owner = store.ensureOwnerCustomer("Owner");
    store.saveOauthState("state-abc", owner.id, "threads");
    assert.deepEqual(store.consumeOauthState("state-abc"), { customerId: owner.id, platform: "threads" });
    assert.equal(store.consumeOauthState("state-abc"), null);
  } finally {
    store.close();
    await cleanupTempDir(dir);
  }
});
