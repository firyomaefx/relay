// Traceability: REQ-016
import assert from "node:assert/strict";
import test from "node:test";
import { createRelay } from "@relay/platforms";
import { cleanupTempDir, makeTempDir } from "../helpers.mjs";

test("LinkedIn Page connect is gated centrally in the service", async () => {
  const dataDir = await makeTempDir("relay-linkedin-page-gate-");
  let relay;
  try {
    relay = await createRelay({ dataDir, forceMock: true, env: {}, logger: () => {} });
    await assert.rejects(
      () => relay.beginConnect("linkedin", { actor: "organization" }),
      (error) => error.code === "linkedin_page_not_enabled",
    );
    await assert.rejects(
      () => relay.beginConnect("x", { actor: "organization" }),
      (error) => error.code === "organization_actor_unsupported",
    );
  } finally {
    await relay?.close();
    await cleanupTempDir(dataDir);
  }
});

test("one LinkedIn Page coexists with the personal profile and is selected separately for publishing", async () => {
  const dataDir = await makeTempDir("relay-linkedin-page-select-");
  let relay;
  try {
    relay = await createRelay({
      dataDir,
      forceMock: true,
      env: { RELAY_LINKEDIN_PAGE: "1" },
      logger: () => {},
    });
    const member = await relay.beginConnect("linkedin", { label: "Personal profile" });
    assert.equal(member.mode, "connected");
    assert.equal(member.account.actorType, undefined);

    const page = await relay.beginConnect("linkedin", { actor: "organization", label: "Company Page" });
    assert.equal(page.mode, "connected");
    assert.equal(page.account.actorType, "organization");
    assert.notEqual(page.account.id, member.account.id);
    assert.equal((await relay.accounts()).length, 2);

    const validation = await relay.validate({ platforms: ["linkedin"], accountIds: { linkedin: page.account.id }, text: "Hello from the Page" });
    assert.equal(validation.ok, true, JSON.stringify(validation.issues));
    const published = await relay.createPost({ platforms: ["linkedin"], accountIds: { linkedin: page.account.id }, text: "Hello from the Page" });
    assert.equal(published.results[0].ok, true);
    assert.equal(published.results[0].accountId, page.account.id);
    assert.equal(published.results[0].accountLabel, "Company Page");

    await assert.rejects(
      () => relay.beginConnect("linkedin", { actor: "organization", label: "Second Page" }),
      (error) => error.code === "linkedin_page_already_connected",
    );
  } finally {
    await relay?.close();
    await cleanupTempDir(dataDir);
  }
});
