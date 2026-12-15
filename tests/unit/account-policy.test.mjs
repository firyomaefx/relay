// Traceability: REQ-016
import assert from "node:assert/strict";
import test from "node:test";
import { assertAccountCanConnect } from "../../packages/cloud/dist/index.js";

test("single-account policy allows the first account and reconnect, rejects a second account", () => {
  assert.doesNotThrow(() => assertAccountCanConnect([], "x"));
  assert.doesNotThrow(() => assertAccountCanConnect([{ platform: "x", id: "acct_1" }], "x", "acct_1"));
  assert.throws(
    () => assertAccountCanConnect([{ platform: "x", id: "acct_1" }], "x"),
    (error) => error.code === "cloud_multi_account_pending" && /coming soon/i.test(error.message),
  );
  assert.doesNotThrow(() => assertAccountCanConnect([{ platform: "x", id: "acct_1" }], "threads"));
});

test("a LinkedIn Page may coexist with one personal profile, but not a second Page", () => {
  const member = { platform: "linkedin", id: "linkedin:member", actorType: "person" };
  const page = { platform: "linkedin", id: "acct_page", actorType: "organization" };
  assert.doesNotThrow(() => assertAccountCanConnect([member], "linkedin", undefined, "organization"));
  assert.doesNotThrow(() => assertAccountCanConnect([page], "linkedin", undefined, "person"));
  assert.doesNotThrow(() => assertAccountCanConnect([member, page], "linkedin", "acct_page", "organization"));
  assert.throws(
    () => assertAccountCanConnect([member], "linkedin", undefined, "person"),
    (error) => error.code === "cloud_multi_account_pending",
  );
  assert.throws(
    () => assertAccountCanConnect([member, page], "linkedin", undefined, "organization"),
    (error) => error.code === "linkedin_page_already_connected",
  );
});
