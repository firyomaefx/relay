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
  assert.match(html, /id="connectAiProgress"/);
  assert.match(html, /id="connectAiStepChoose"/);
  assert.match(html, /id="connectAiStepConnect"/);
  assert.match(html, /id="connectAiStepDone"/);
  assert.match(html, /id="connectAiChoiceGrid"/);
  assert.match(html, /id="connectAiPrimaryBtn"/);
  assert.match(html, /id="connectAiSetupBtn"/);
  assert.match(js, /page path|copyConnectAiSetup|Copy setup steps/);
  assert.match(js, /testRun: true/);
  assert.match(js, /ChatGPT — setup checklist/);
  assert.match(js, /Claude — setup checklist/);
  assert.match(js, /provider.id === "chatgpt"/);
  assert.match(js, /Copy \$\{provider.name\} steps/);
  assert.match(html, /id="connectAiUrl"/);
  assert.match(html, /id="connectAiTestBtn"/);
  assert.match(js, /CONNECT_AI_PROVIDERS/);
  assert.match(js, /claude\.ai\/customize\/connectors/);
  assert.match(js, /chatgpt\.com/);
  assert.match(js, /grok\.com\/connectors/);
  assert.match(js, /manus\.im/);
  assert.match(css, /\.connect-wizard/);
  assert.match(css, /\.connect-choice\b/);
  assert.match(css, /\.connect-progress/);
});

test("credit balance is shown only in Billing", () => {
  assert.equal(/id="creditCard"/.test(html), false);
  assert.equal(/id="historyCredit"/.test(html), false);
  assert.match(html, /This is your only balance/);
  assert.match(html, /View wallet in Billing/);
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

test("Connect AI is a three-step wizard with plain-language provider help", () => {
  assert.match(html, /1<\/b> Choose AI/);
  assert.match(html, /2<\/b> Add Relay/);
  assert.match(html, /3<\/b> Test/);
  assert.match(html, /Use another AI/);
  assert.match(js, /Copy link & open ChatGPT/);
  assert.match(js, /Copy link & open Grok/);
  assert.match(js, /Copy link & open Manus/);
  assert.match(js, /If Claude asks, choose No sign in/);
  assert.match(js, /data-ai-choice/);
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
