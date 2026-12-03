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
