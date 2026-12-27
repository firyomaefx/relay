// Traceability: REQ-016
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { EmailAutomationEngine, JsonStore, upsertEmailLibraryEntry } from "@relay/core";
import { cleanupTempDir, makeTempDir } from "../helpers.mjs";

const ENV = {
  RELAY_BREVO_INBOUND_DOMAIN: "reply.example.test",
  RELAY_EMAIL_FROM: "Relay <hello@example.test>",
  RELAY_CONTACT_EMAIL: "owner@example.test",
};

/** Field names follow Brevo's inbound parse webhook documentation. */
function brevoItem(overrides = {}) {
  return {
    Uuid: ["8d79f2b1-20ae-4939-8d0b-d2517331a9e5"],
    MessageId: "<reply-1@mail.buyer.test>",
    InReplyTo: "<campaign-1@example.test>",
    From: { Name: "Buyer One", Address: "buyer@buyer.test" },
    To: [{ Name: null, Address: "hello@reply.example.test" }],
    ReplyTo: null,
    SentAtDate: "Sun, 27 Dec 2026 10:00:00 +0000",
    Subject: "Re: hello",
    RawHtmlBody: "<p>How much is it?</p>",
    RawTextBody: "How much is it?\n\n> To unsubscribe click here",
    ExtractedMarkdownMessage: "How much is it?",
    Headers: { Subject: "Re: hello" },
    SpamScore: 0.4,
    ...overrides,
  };
}

async function setup(run, { env = ENV, respond = () => [200, { id: 77 }], promo = false } = {}) {
  const dir = await makeTempDir("relay-inbound-");
  const store = await JsonStore.open(path.join(dir, "db.json"));
  const calls = [];
  const sent = [];
  const engine = new EmailAutomationEngine({
    store,
    env,
    now: () => new Date("2026-12-27T12:00:00.000Z"),
    logger: () => undefined,
    brevoApiKey: () => "test-key",
    deepSeekApiKey: () => undefined,
    publicBaseUrl: () => "https://relay.test",
    sendPost: async (draft) => {
      sent.push(draft);
      return { ok: true };
    },
    fetchImpl: async (url, init = {}) => {
      const call = { method: init.method ?? "GET", path: String(url).replace("https://api.brevo.com/v3", ""), body: init.body ? JSON.parse(init.body) : null };
      calls.push(call);
      const [status, body] = respond(call);
      return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status });
    },
  });
  if (promo) {
    await upsertEmailLibraryEntry(store, undefined, { kind: "promo", subject: "Deal", htmlContent: "<p>deal</p>" }, "2026-12-27T00:00:00.000Z");
  }
  const actions = () => store.read((db) => db.emailAutomation.actions.map((a) => ({ ...a })));
  try {
    await run({ engine, store, calls, sent, actions });
  } finally {
    await cleanupTempDir(dir);
  }
}

test("a real Brevo reply is read, forwarded once and answered once", async () => {
  await setup(async ({ engine, calls, sent, actions }) => {
    await engine.handleInboundPayload(brevoItem());
    await engine.handleInboundPayload(brevoItem({ SentAtDate: "Sun, 27 Dec 2026 10:05:00 +0000" }));

    const forwards = calls.filter((call) => call.path === "/smtp/email");
    assert.equal(forwards.length, 1);
    assert.deepEqual(forwards[0].body.to, [{ email: "owner@example.test" }]);
    assert.deepEqual(forwards[0].body.replyTo, { email: "buyer@buyer.test", name: "Buyer One" });
    assert.equal(forwards[0].body.subject, "[Reply] Re: hello");
    assert.match(forwards[0].body.textContent, /How much is it\?/);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].options.brevo.brevoTo, [{ email: "buyer@buyer.test" }]);
    const classified = actions().filter((a) => a.kind === "inbound_classified");
    assert.equal(classified.length, 1);
    assert.equal(classified[0].fromEmail, "buyer@buyer.test");
    assert.notEqual(classified[0].classification, "unsubscribe", "a quoted footer is not an unsubscribe request");
  }, { promo: true });
});

test("unsubscribe blocks the contact and sends nothing", async () => {
  await setup(async ({ engine, calls, sent }) => {
    await engine.handleInboundPayload(brevoItem({ ExtractedMarkdownMessage: "Please unsubscribe me" }));
    assert.deepEqual(calls, [
      { method: "PUT", path: "/contacts/buyer%40buyer.test", body: { emailBlacklisted: true } },
    ]);
    assert.equal(sent.length, 0);
  }, { promo: true });
});

test("unsubscribe creates a blocked contact when Brevo does not know the address", async () => {
  await setup(async ({ engine, calls, actions }) => {
    await engine.handleInboundPayload(brevoItem({ ExtractedMarkdownMessage: "unsubscribe" }));
    assert.deepEqual(calls[1], { method: "POST", path: "/contacts", body: { email: "buyer@buyer.test", emailBlacklisted: true } });
    assert.equal(actions().some((a) => a.kind === "error"), false);
  }, { respond: (call) => (call.method === "PUT" ? [404, { code: "document_not_found" }] : [201, { id: 1 }]) });
});

test("automatic mail, spam and own addresses never get an answer", async () => {
  const cases = {
    "auto-submitted": { Headers: { "Auto-Submitted": "auto-replied" } },
    "header list": { Headers: { "auto-submitted": ["auto-generated"] } },
    precedence: { Headers: { Precedence: "bulk" } },
    bounce: { From: { Name: "", Address: "MAILER-DAEMON@buyer.test" } },
    "own sender": { From: { Name: "", Address: "hello@example.test" } },
    "own reply domain": { From: { Name: "", Address: "x@reply.example.test" } },
    spam: { SpamScore: 9 },
    "nested spam": { SpamScore: undefined, Spam: { Score: 9 } },
  };
  for (const [name, overrides] of Object.entries(cases)) {
    await setup(async ({ engine, calls, sent, actions }) => {
      await engine.handleInboundPayload(brevoItem(overrides));
      assert.equal(calls.length, 0, name);
      assert.equal(sent.length, 0, name);
      assert.deepEqual(actions().map((a) => a.kind), ["inbound_ignored"], name);
    }, { promo: true });
  }
});

test("registration needs an inbound domain and updates the webhook when it changes", async () => {
  await setup(async ({ engine, calls }) => {
    const result = await engine.registerBrevoInboundWebhook();
    assert.equal(result.ok, false);
    assert.match(result.detail, /RELAY_BREVO_INBOUND_DOMAIN/);
    assert.equal(calls.length, 0);
  }, { env: {} });

  await setup(async ({ engine, store, calls }) => {
    await store.mutate((db) => {
      db.emailProgram.brevoWebhookIds = [42];
      db.emailProgram.inboundDomain = "example.test";
    });
    assert.equal((await engine.registerBrevoInboundWebhook()).ok, true);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), ["PUT /webhooks/42"]);
    assert.equal(calls[0].body.domain, "reply.example.test");
    assert.deepEqual(store.read((db) => db.emailProgram.brevoWebhookIds), [42]);

    assert.match((await engine.registerBrevoInboundWebhook()).detail, /already registered/i);
    assert.equal(calls.length, 1);
  }, { respond: () => [204] });
});

test("a failed registration keeps the old webhook", async () => {
  await setup(async ({ engine, store, calls }) => {
    await store.mutate((db) => {
      db.emailProgram.brevoWebhookIds = [42];
      db.emailProgram.inboundDomain = "example.test";
    });
    const result = await engine.registerBrevoInboundWebhook();
    assert.equal(result.ok, false);
    assert.match(result.detail, /domain not verified/);
    assert.equal(calls.length, 1);
    assert.deepEqual(store.read((db) => db.emailProgram.brevoWebhookIds), [42]);
  }, { respond: () => [400, { message: "domain not verified" }] });
});

test("a webhook deleted in Brevo is created again", async () => {
  await setup(async ({ engine, store, calls }) => {
    await store.mutate((db) => {
      db.emailProgram.brevoWebhookIds = [42];
      db.emailProgram.inboundDomain = "example.test";
    });
    assert.equal((await engine.registerBrevoInboundWebhook()).ok, true);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), ["PUT /webhooks/42", "POST /webhooks"]);
    assert.equal(calls[1].body.type, "inbound");
    assert.deepEqual(store.read((db) => db.emailProgram.brevoWebhookIds), [77]);
  }, { respond: (call) => (call.method === "PUT" ? [404, { code: "document_not_found" }] : [201, { id: 77 }]) });
});
