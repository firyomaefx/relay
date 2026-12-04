import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { startServer } from "../../apps/web/dist/server.js";

async function withServer(fn) {
  const root = await mkdtemp(path.join(os.tmpdir(), "relay-email-ws-"));
  const running = await startServer({ host: "127.0.0.1", port: 0, dataDir: root, password: null, env: { ...process.env, RELAY_MOCK: "1", BREVO_API_KEY: "test-brevo-key", RELAY_BREVO_SENDER: "Relay <hello@example.com>" }, logger: () => undefined });
  try {
    return await fn(running.url);
  } finally {
    await running.close();
    try {
      await rm(root, { recursive: true, force: true });
    } catch {
      // Windows can release the SQLite WAL handle a moment after close.
    }
  }
}

test("email audience upload, dedupe and drafts survive a request cycle", async () => {
  await withServer(async (base) => {
    const empty = await fetch(`${base}/api/email/workspace`);
    assert.equal(empty.status, 200);
    const initial = await empty.json();
    assert.equal(initial.audience.count, 0);

    const csv = "name,email\nAina,aina@example.com\nBob,bob@example.com\nAina,aina@example.com\n";
    const upload = await fetch(`${base}/api/email/audience/upload`, {
      method: "POST",
      headers: { "content-type": "text/csv", "x-filename": "list.csv" },
      body: csv,
    });
    const uploadText = await upload.text();
    assert.equal(upload.status, 200, uploadText);
    const result = JSON.parse(uploadText);
    assert.equal(result.imported, 2);
    assert.equal(result.duplicates, 1);
    assert.equal(result.contacts, 2);
    assert.ok(result.brevoListId, "mock Brevo list should be recorded");

    const afterUpload = await (await fetch(`${base}/api/email/workspace`)).json();
    assert.equal(afterUpload.audience.count, 2);
    assert.equal(afterUpload.audience.brevoListId, result.brevoListId);
    assert.equal(afterUpload.drafts.length, 0);

    const draft = await fetch(`${base}/api/email/library`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subject: "Hello", htmlContent: "<p>Hi</p>", kind: "broadcast", brevoMode: "campaign", sender: { email: "hello@example.com", name: "Relay" }, recipients: { listIds: [result.brevoListId] } }),
    });
    const draftText = await draft.text();
    assert.equal(draft.status, 200, draftText);
    const draftEntry = JSON.parse(draftText).entry;

    const schedule = await fetch(`${base}/api/email/library/${encodeURIComponent(draftEntry.id)}/schedule`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scheduleAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() }),
    });
    const scheduleText = await schedule.text();
    assert.ok([200, 202].includes(schedule.status), scheduleText);

    const final = await (await fetch(`${base}/api/email/workspace`)).json();
    assert.equal(final.drafts.length, 0);
    assert.equal(final.plans.length, 1);
    assert.equal(final.plans[0].subject, "Hello");
  });
});

test("email audience rejects unsupported files and accepts pasted emails", async () => {
  await withServer(async (base) => {
    const rejected = await fetch(`${base}/api/email/audience/upload`, {
      method: "POST",
      headers: { "content-type": "application/msword", "x-filename": "list.docx" },
      body: "not a supported file",
    });
    assert.ok(rejected.status >= 400);

    const pasted = await fetch(`${base}/api/email/audience/paste`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "one@example.com\nTwo <two@example.com>\nnot-an-email" }),
    });
    const pastedText = await pasted.text();
    assert.equal(pasted.status, 200, pastedText);
    const result = JSON.parse(pastedText);
    assert.equal(result.imported, 2);
    assert.equal(result.contacts, 2);
  });
});
