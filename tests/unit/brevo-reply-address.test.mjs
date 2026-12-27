// Traceability: REQ-016
import assert from "node:assert/strict";
import test from "node:test";
import { BrevoAdapter } from "../../packages/platforms/dist/adapters/brevo.js";

async function send(brevo, env) {
  const bodies = [];
  const ctx = {
    env,
    forceMock: false,
    now: () => new Date("2026-12-27T12:00:00.000Z"),
    logger: () => undefined,
    credentials: () => ({ clientId: "api-key", clientSecret: "test-key" }),
    fetch: async (_url, init = {}) => {
      if (init.body) bodies.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ id: 5, messageId: "m1" }), { status: 201, headers: { "content-type": "application/json" } });
    },
  };
  await new BrevoAdapter().publish(ctx, { account: {}, tokens: null, post: { parts: [{ text: "Hi" }], options: brevo } });
  return bodies[0];
}

const transactional = { brevoMode: "transactional", brevoSubject: "Hi", brevoTo: [{ email: "a@example.test" }] };
const campaign = {
  brevoMode: "campaign",
  brevoSubject: "Hi",
  brevoSender: { email: "hello@example.test" },
  brevoRecipients: { listIds: [1] },
};

test("Brevo emails use the reply domain when one is set", async () => {
  const env = { RELAY_BREVO_INBOUND_DOMAIN: "reply.example.test" };
  assert.deepEqual((await send(transactional, env)).replyTo, { email: "hello@reply.example.test" });
  assert.equal((await send(campaign, env)).replyTo, "hello@reply.example.test");
});

test("Brevo emails set no reply address without a reply domain", async () => {
  assert.equal("replyTo" in (await send(transactional, {})), false);
  assert.equal("replyTo" in (await send(campaign, {})), false);
});
