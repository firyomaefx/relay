import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { cleanupTempDir, httpJson, makeTempDir, requestSummary, startWebServer } from "../helpers.mjs";

const PORT = 45810;

test("GEO API creates a business, starts an audit, and honestly reports unavailable engines", async () => {
  const dir = await makeTempDir("relay-geo-api-");
  const server = await startWebServer({
    dataDir: path.join(dir, "data"),
    port: PORT,
    label: "geo-api",
    env: { RELAY_EMAIL_FROM: "", OPENAI_API_KEY: "", PERPLEXITY_API_KEY: "", GEMINI_API_KEY: "", XAI_API_KEY: "" },
  });
  try {
    const page = await httpJson(server.baseUrl, "/geo");
    assert.equal(page.status, 200, requestSummary(page));
    assert.match(page.text, /AI Visibility Audit Malaysia/);
    assert.match(page.text, /id="clientForm"/);

    const created = await httpJson(server.baseUrl, "/api/geo/clients", {
      method: "POST",
      body: {
        client: {
          businessName: "Duit Poket",
          website: "https://duitpoket.example",
          facebookUrl: "https://facebook.com/duitpoket",
          instagramUrl: "https://instagram.com/duitpoket",
          googleMapsUrl: "https://maps.google.com/?q=duitpoket",
          service: "bengkel aircond",
          area: "Kulim",
          state: "Kedah",
          languages: ["en", "ms"],
          competitors: ["Kedai Aircond Jaya"],
          reportLanguage: "en",
          retentionDays: 180,
        },
      },
    });
    assert.equal(created.status, 201, requestSummary(created));
    const clientId = created.json.client.id;
    assert.ok(clientId);

    const started = await httpJson(server.baseUrl, `/api/geo/clients/${clientId}/audits`, { method: "POST", body: {} });
    assert.equal(started.status, 202, requestSummary(started));
    assert.ok(started.json.auditId);

    let audit = null;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const response = await httpJson(server.baseUrl, `/api/geo/audits/${started.json.auditId}`);
      assert.equal(response.status, 200, requestSummary(response));
      audit = response.json.audit;
      if (audit.status !== "running") break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.ok(audit);
    assert.notEqual(audit.status, "running");
    assert.equal(audit.fixes.length > 0, true);
    assert.equal(audit.coverage.enginesAvailable, 0);
    assert.equal(audit.coverage.enginesTotal, 4);
    assert.equal(audit.prompts.length, 20);
    assert.equal(audit.engineScores.every((entry) => entry.completed === 0), true);

    const status = await httpJson(server.baseUrl, "/api/geo/status");
    assert.equal(status.status, 200);
    assert.equal(status.json.engines.chatgpt, false);

    const scheduled = await httpJson(server.baseUrl, `/api/geo/clients/${clientId}/schedule`, { method: "POST", body: {} });
    assert.equal(scheduled.status, 200, requestSummary(scheduled));
    assert.ok(scheduled.json.job.dueAt);
  } finally {
    await server.stop();
    await cleanupTempDir(dir);
  }
});
