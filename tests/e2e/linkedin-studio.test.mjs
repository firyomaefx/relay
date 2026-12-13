import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { cleanupTempDir, httpJson, makeTempDir, requestSummary, startWebServer } from "../helpers.mjs";

const PORT = 45830;

test("LinkedIn Studio page and API work without breaking the Relay console", async () => {
  const dir = await makeTempDir("relay-linkedin-api-");
  const server = await startWebServer({ dataDir: path.join(dir, "data"), port: PORT, label: "linkedin-studio" });
  try {
    const page = await httpJson(server.baseUrl, "/linkedin");
    assert.equal(page.status, 200, requestSummary(page));
    assert.match(page.text, /LinkedIn Studio/);
    assert.match(page.text, /id="hook"/);

    const workspace = await httpJson(server.baseUrl, "/api/linkedin/workspace");
    assert.equal(workspace.status, 200, requestSummary(workspace));
    assert.equal(Array.isArray(workspace.json.plans), true);
    assert.equal(workspace.json.entitlement.active, false);

    const saved = await httpJson(server.baseUrl, "/api/linkedin/settings", {
      method: "PUT",
      body: { niche: "B2B automation", audience: "SME founders", offer: "Practical automation audits" },
    });
    assert.equal(saved.status, 200, requestSummary(saved));
    assert.equal(saved.json.settings.niche, "B2B automation");

    const coached = await httpJson(server.baseUrl, "/api/linkedin/coach", {
      method: "POST",
      body: { hook: "Hi", body: "Short", cta: "", format: "text" },
    });
    assert.equal(coached.status, 200, requestSummary(coached));
    assert.ok(coached.json.result.score < 70);

    const metric = await httpJson(server.baseUrl, "/api/linkedin/metrics", {
      method: "POST",
      body: { postId: "urn:li:share:1", impressions: 100, reactions: 2, comments: 1, shares: 0, followers: 50 },
    });
    assert.equal(metric.status, 201, requestSummary(metric));
    const report = await httpJson(server.baseUrl, "/api/linkedin/report");
    assert.equal(report.status, 200, requestSummary(report));
    assert.equal(report.json.report.totals.impressions, 100);

    const uploaded = await httpJson(server.baseUrl, "/api/media", {
      method: "POST",
      body: { filename: "deck.pdf", dataBase64: Buffer.from("%PDF-1.4 test").toString("base64") },
    });
    assert.equal(uploaded.status, 200, requestSummary(uploaded));

    const plan = await httpJson(server.baseUrl, "/api/linkedin/plan/checkout", {
      method: "POST",
      body: { plan: "pro" },
    });
    assert.equal(plan.status, 503, requestSummary(plan));
  } finally {
    await server.stop();
    await cleanupTempDir(dir);
  }
});

test("LinkedIn document posts are plan-gated before publishing", async () => {
  const dir = await makeTempDir("relay-linkedin-gate-");
  const server = await startWebServer({ dataDir: path.join(dir, "data"), port: 45831, label: "linkedin-gate" });
  try {
    const result = await httpJson(server.baseUrl, "/api/posts", {
      method: "POST",
      body: { draft: { platforms: ["linkedin"], text: "Deck", media: [{ kind: "document", path: "deck.pdf" }] } },
    });
    assert.equal(result.status, 402, requestSummary(result));
    assert.match(result.text, /Pro or Agency/);
  } finally {
    await server.stop();
    await cleanupTempDir(dir);
  }
});