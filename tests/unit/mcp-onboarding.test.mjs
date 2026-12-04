import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { CloudStore } from "../../packages/cloud/dist/index.js";
import { cleanupTempDir, makeTempDir } from "../helpers.mjs";

test("customer MCP state starts empty, verifies and dismisses", async () => {
  const dir = await makeTempDir("relay-mcp-onboarding-");
  const store = CloudStore.open(path.join(dir, "cloud.sqlite"));
  try {
    const customer = store.createCustomer({ displayName: "MCP Customer", email: "mcp@example.com" });
    assert.equal(store.getCustomerMcp(customer.id), null);
    store.markCustomerMcpVerified(customer.id);
    assert.ok(store.getCustomerMcp(customer.id)?.verifiedAt);
    store.markCustomerMcpDismissed(customer.id);
    const dismissed = store.getCustomerMcp(customer.id);
    assert.ok(dismissed?.verifiedAt);
    assert.ok(dismissed?.dismissedAt);
    store.markCustomerMcpVerified(customer.id);
    assert.equal(store.getCustomerMcp(customer.id)?.dismissedAt, null);
  } finally {
    store.close();
    await cleanupTempDir(dir);
  }
});
