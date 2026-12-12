import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GeoClientInputSchema,
  buildPrompts,
  buildFixes,
  scoreRuns,
  queryEngine,
} from "../../packages/geo/dist/index.js";

const clientInput = {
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
  halalCertified: false,
  reportLanguage: "en",
  retentionDays: 180,
};

const client = { ...clientInput, id: "geo_test", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };

function run(overrides = {}) {
  return {
    id: "run_1",
    auditId: "audit_1",
    engine: "gemini",
    promptId: "prompt_1",
    prompt: "best bengkel aircond in Kulim",
    language: "en",
    style: "standard",
    intent: "discovery",
    status: "ok",
    mentioned: false,
    rank: null,
    competitors: ["Kedai Aircond Jaya"],
    citations: [],
    answerText: "Kedai Aircond Jaya is recommended.",
    artifactPath: null,
    error: null,
    startedAt: "2026-01-01T00:00:00.000Z",
    completedAt: "2026-01-01T00:00:01.000Z",
    ...overrides,
  };
}

test("GEO prompt builder returns exactly 20 unique prompts per client", () => {
  for (const languages of [["en"], ["en", "ms"], ["zh"], ["ta"], ["en", "ms", "zh", "ta"]]) {
    const prompts = buildPrompts(GeoClientInputSchema.parse({ ...clientInput, languages }));
    assert.equal(prompts.length, 20);
    assert.equal(new Set(prompts.map((prompt) => prompt.text.toLowerCase().replace(/\s+/g, " "))).size, 20);
    assert.ok(prompts.every((prompt) => prompt.text.includes("Kulim") || prompt.text.includes("bengkel aircond")));
  }
});

test("GEO validation rejects an unknown state and a non-http URL", () => {
  assert.equal(GeoClientInputSchema.safeParse({ ...clientInput, state: "Singapore" }).success, false);
  assert.equal(GeoClientInputSchema.safeParse({ ...clientInput, website: "javascript:alert(1)" }).success, false);
});

test("GEO scoring excludes unavailable engines from completed runs", () => {
  const scores = scoreRuns([
    run({ id: "a", engine: "gemini", status: "ok", mentioned: true, citations: [{ url: "https://mudah.my/x", domain: "mudah.my", malaysian: true, category: "Mudah" }] }),
    run({ id: "b", engine: "gemini", status: "ok", mentioned: false }),
    run({ id: "c", engine: "chatgpt", status: "unavailable", mentioned: false }),
  ]);
  const gemini = scores.engineScores.find((entry) => entry.engine === "gemini");
  const chatgpt = scores.engineScores.find((entry) => entry.engine === "chatgpt");
  assert.equal(gemini?.score, 0.5);
  assert.equal(chatgpt?.completed, 0);
  assert.equal(chatgpt?.unavailable, 1);
  assert.equal(scores.coverage.runsCompleted, 2);
  assert.equal(scores.sourceRanking[0]?.domain, "mudah.my");
  assert.equal(scores.sourceRanking[0]?.malaysian, true);
});

test("GEO JSON-LD does not invent missing address, postcode or price", () => {
  const audit = {
    id: "audit_1",
    clientId: client.id,
    status: "partial",
    startedAt: "2026-01-01T00:00:00.000Z",
    completedAt: "2026-01-01T00:00:01.000Z",
    overallScore: 0.5,
    coverage: { enginesTotal: 4, enginesAvailable: 2, runsCompleted: 2, runsTotal: 3 },
    engineScores: [],
    languageScores: [],
    sourceRanking: [],
    prompts: buildPrompts(client),
    fixes: [],
    pitch: null,
    comparison: null,
    error: null,
  };
  const fixes = buildFixes(client, audit.prompts, audit);
  const jsonld = fixes.find((fix) => fix.kind === "jsonld");
  assert.ok(jsonld);
  assert.match(jsonld.content, /"addressCountry": "MY"/);
  assert.doesNotMatch(jsonld.content, /streetAddress/);
  assert.doesNotMatch(jsonld.content, /postalCode/);
  assert.doesNotMatch(jsonld.content, /priceRange/);
  assert.ok(jsonld.notes.some((note) => /street address/i.test(note)));
});

test("GEO engine marks a missing key unavailable without a network call", async () => {
  let called = false;
  const result = await queryEngine("chatgpt", "test prompt", {}, async () => {
    called = true;
    return new Response("{}");
  });
  assert.equal(result.status, "unavailable");
  assert.equal(called, false);
});
