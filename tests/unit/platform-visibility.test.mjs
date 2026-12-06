// Facebook visibility and TikTok publishing-mode UI contract.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const read = (relative) => readFile(path.join(process.cwd(), relative), "utf8");

test("Accounts shows Facebook Page and personal profile as visible coming-soon cards", async () => {
  const app = await read("apps/web/public/app.js");
  const styles = await read("apps/web/public/styles.css");

  assert.match(app, /const COMING_SOON_CARDS = \[/);
  assert.match(app, /key: "facebook-page"/);
  assert.match(app, /key: "facebook-personal"/);
  assert.match(app, /Facebook personal profile/);
  assert.match(app, /Meta does not allow third-party apps to publish to personal Facebook profiles/);
  assert.match(app, /comingSoonCardHtml/);
  assert.match(app, /data-coming-soon=/);
  assert.match(app, /Facebook Page token beta/);
  assert.match(styles, /\.account-card\.is-coming-soon/);
});

test("Facebook Page-token connect is exposed without enabling personal profiles", async () => {
  const [html, app] = await Promise.all([
    read("apps/web/public/index.html"),
    read("apps/web/public/app.js"),
  ]);

  assert.match(html, /id="facebookModal"/);
  assert.match(html, /id="facebookPageId"/);
  assert.match(html, /id="facebookPageToken"/);
  assert.match(html, /Page access token/);
  assert.match(app, /openFacebookConnect/);
  assert.match(app, /\/api\/connect\/facebook/);
  assert.match(app, /data-connect-oauth/);
  assert.match(app, /Facebook Page connected/);
});

test("TikTok compose exposes auto-post and explicit draft with the audit link", async () => {
  const [html, app] = await Promise.all([
    read("apps/web/public/index.html"),
    read("apps/web/public/app.js"),
  ]);

  assert.match(html, /id="tiktokMode"/);
  assert.match(html, /Auto-post \(Direct Post\)/);
  assert.match(html, /Send to TikTok inbox \(draft\)/);
  assert.match(html, /Content Posting API audit/);
  assert.match(html, /TikTok’s API cannot choose a song/);
  assert.match(app, /tiktokMode: "direct"/);
  assert.match(app, /entry\.tiktokMode = options\.tiktokMode/);
  assert.match(app, /tiktokModeField/);
});

test("TikTok adapter no longer silently falls back to a draft", async () => {
  const adapter = await read("packages/platforms/src/adapters/tiktok.ts");
  assert.doesNotMatch(adapter, /draftFallback/);
  assert.match(adapter, /tiktok_audit_required/);
  assert.match(adapter, /Apply at https:\/\/developers\.tiktok\.com\/application\/content-posting-api/);
  assert.match(adapter, /Relay never invents audio/);
});
