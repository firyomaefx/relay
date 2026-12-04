import { readFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..", "..");
const html = await readFile(path.join(root, "apps/web/public/index.html"), "utf8");
const js = await readFile(path.join(root, "apps/web/public/app.js"), "utf8");
const css = await readFile(path.join(root, "apps/web/public/styles.css"), "utf8");
const loginJs = await readFile(path.join(root, "apps/web/public/customer-login.js"), "utf8");

test("mobile connection UI hooks exist", () => {
  for (const id of ["connectStatus", "inAppBanner", "inAppBannerText", "inAppShareBtn", "inAppCopyBtn", "inAppDismissBtn", "connectHelpToggle", "connectHelpPanel"]) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
});

test("in-app browser detection and return handling are wired", () => {
  assert.match(js, /function detectInAppBrowser\(/);
  assert.match(js, /function syncConnectBanner\(/);
  assert.match(js, /Telegram/i);
  assert.match(js, /function handleAuthQuery\(/);
  assert.match(js, /setScreen\("accounts"\)/);
  assert.match(js, /showConnectStatus\("success"/);
  assert.match(js, /showConnectStatus\("error"/);
  assert.match(js, /Connecting…/);
  assert.match(js, /navigator\.share/);
  assert.match(js, /mobileNote/);
  assert.match(js, /Google requires Safari or Chrome/);
});

test("OAuth session-loss recovery is wired", () => {
  assert.match(loginJs, /oauth_session_lost/);
  assert.match(css, /\.account-mobile-note/);
});

test("mobile banner and touch sizing styles exist", () => {
  assert.match(css, /\.inapp-banner\s*\{/);
  assert.match(css, /\.connect-status\s*\{/);
  assert.match(css, /\.connect-help-panel\s*\{/);
  assert.match(css, /just-connected/);
  assert.match(css, /@media \(max-width: 560px\)[\s\S]*min-height: 46px/);
});
