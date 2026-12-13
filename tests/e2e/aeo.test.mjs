import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { cleanupTempDir, httpJson, makeTempDir, requestSummary, startWebServer } from "../helpers.mjs";

const PORT = 45820;

function jsonLdBlocks(html) {
  const blocks = [];
  for (const match of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    blocks.push(JSON.parse(match[1]));
  }
  return blocks;
}

test("public site serves AEO discovery files and valid structured data", async () => {
  const dir = await makeTempDir("relay-aeo-");
  const server = await startWebServer({ dataDir: path.join(dir, "data"), port: PORT, label: "aeo" });
  try {
    const home = await httpJson(server.baseUrl, "/home");
    assert.equal(home.status, 200, requestSummary(home));
    const blocks = jsonLdBlocks(home.text);
    assert.ok(blocks.some((block) => block["@type"] === "FAQPage"));
    assert.ok(blocks.some((block) => block["@type"] === "SoftwareApplication"));
    assert.ok(blocks.some((block) => block["@graph"]?.some?.((entry) => entry["@type"] === "Organization")));

    const llms = await httpJson(server.baseUrl, "/llms.txt");
    assert.equal(llms.status, 200, requestSummary(llms));
    assert.match(llms.text, /^# Relay Cloud/m);
    assert.doesNotMatch(llms.text, /<html/i);
    assert.match(llms.headers.get("content-type") ?? "", /text\/plain/);

    const sitemap = await httpJson(server.baseUrl, "/sitemap.xml");
    assert.equal(sitemap.status, 200, requestSummary(sitemap));
    assert.match(sitemap.text, /^<\?xml/);
    assert.match(sitemap.text, /relay\.duitpoket\.fun\/pricing/);
    assert.match(sitemap.text, /linkedin-consult/);
    assert.match(sitemap.headers.get("content-type") ?? "", /xml/);

    const consult = await httpJson(server.baseUrl, "/linkedin-consult");
    assert.equal(consult.status, 200, requestSummary(consult));
    assert.match(consult.text, /free 10-minute LinkedIn/i);
    const consultBlocks = jsonLdBlocks(consult.text);
    assert.ok(consultBlocks.some((block) => block["@type"] === "Service"));
    assert.ok(consultBlocks.some((block) => block["@type"] === "FAQPage"));
    assert.ok(
      consultBlocks.some((block) =>
        block["@graph"]?.some?.(
          (entry) => entry["@type"] === "Organization" && Array.isArray(entry.sameAs) && entry.sameAs.includes("https://www.linkedin.com/company/relaycloud/"),
        ),
      ),
    );
    assert.match(llms.text, /linkedin-consult/);

    const consultRequest = await httpJson(server.baseUrl, "/api/contact", {
      method: "POST",
      body: {
        name: "LinkedIn test",
        email: "linkedin-test@example.com",
        message: "Free 10-minute LinkedIn consultation request\nLinkedIn: https://www.linkedin.com/in/test\nPreferred time: weekday mornings\n\nWhat feels stuck:\nConsistency",
      },
    });
    assert.equal(consultRequest.status, 201, requestSummary(consultRequest));

    const robots = await httpJson(server.baseUrl, "/robots.txt");
    assert.equal(robots.status, 200, requestSummary(robots));
    assert.match(robots.text, /User-agent: GPTBot/);
    assert.match(robots.text, /User-agent: PerplexityBot/);
    assert.match(robots.text, /Sitemap: https:\/\/relay\.duitpoket\.fun\/sitemap\.xml/);
    assert.doesNotMatch(robots.text, /<html/i);
  } finally {
    await server.stop();
    await cleanupTempDir(dir);
  }
});
