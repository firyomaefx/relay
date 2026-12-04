import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..", "..");
const read = (file) => readFile(path.join(root, file), "utf8");

const html = await read("apps/web/public/index.html");
const js = await read("apps/web/public/app.js");
const css = await read("apps/web/public/styles.css");
const login = await read("apps/web/public/customer-login.js");
const setup = await read("apps/web/public/setup.js");
const guide = await read("apps/web/public/connect.html");
const email = await read("packages/cloud/src/email.ts");

test("Connect AI screen and provider cards are present", () => {
  assert.match(html, /data-nav="connect-ai"/);
  assert.match(html, /id="screen-connect-ai"/);
  assert.match(html, /id="connectAiUrl"/);
  assert.match(html, /id="connectAiTestBtn"/);
  assert.match(js, /CONNECT_AI_PROVIDERS/);
  assert.match(js, /claude\.ai\/customize\/connectors/);
  assert.match(js, /chatgpt\.com/);
  assert.match(js, /grok\.com\/connectors/);
  assert.match(js, /manus\.im/);
  assert.match(css, /\.connect-ai-grid/);
});

test("customer onboarding routes to Connect AI and can be dismissed", () => {
  assert.match(js, /connectAiNeedsOnboarding/);
  assert.match(js, /state\.role === "customer"[\s\S]{0,120}connect-ai/);
  assert.match(js, /mcp\/connection\/dismiss/);
  assert.match(login, /window\.location\.replace\(connectedPlatform \? "\/#accounts" : "\/"\)/);
  assert.match(setup, /\/\?welcome=1/);
  assert.match(email, /Connect your AI assistant/);
  assert.match(email, /\/#connect-ai/);
});

test("public guide has AI-first cards and does not leak the token by referrer", () => {
  assert.match(guide, /name="referrer" content="no-referrer"/);
  assert.match(guide, /Connect your AI assistant/);
  assert.match(guide, /Add to Claude/);
  assert.match(guide, /ChatGPT/);
  assert.match(guide, /Manus/);
  assert.match(guide, /data-ai-copy/);
  assert.match(guide, /connect\.js/);
});
