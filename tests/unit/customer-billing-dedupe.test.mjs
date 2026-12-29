// Posts already held by the console or MCP must not be charged again from history.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { CloudFinance, CloudLedger, CloudStore, PriceTable } from "@relay/cloud";
import { unbilledCustomerRecords } from "../../apps/web/dist/server.js";
import { cleanupTempDir, makeTempDir } from "../helpers.mjs";

test("history billing covers only customer posts that never had a hold", async () => {
  const dir = await makeTempDir("relay-dedupe-");
  const db = path.join(dir, "cloud.sqlite");
  const store = CloudStore.open(db);
  const ledger = new CloudLedger(db);
  try {
    const customer = store.createCustomer({ displayName: "Dedupe" });
    ledger.recordTopup({ customerId: customer.id, amount: 1000, reference: "t1" });
    const prices = PriceTable.fromConfig({ currency: "USD", unit: "milliUSD", prices: { x: { text: 20 } } });
    const finance = new CloudFinance({ store, ledger, prices });
    const hooks = finance.hooks(customer);
    const draft = { platforms: ["x"], text: "hi" };
    const ok = (postId) => [{ platform: "x", ok: true, postId }];
    const old = new Date(Date.now() - 10 * 60_000).toISOString();
    const report = { ok: true, issues: [] };

    await hooks.afterPost(await hooks.beforePost(draft), { scheduled: false, recordId: "direct", results: ok("p1"), report });
    await hooks.afterPost(await hooks.beforePost(draft), { scheduled: true, jobId: "job1", results: [], report });
    const queue = [
      { id: "job1", status: "done", draft, results: ok("p2") },
      { id: "repeat", status: "done", draft, results: ok("p3") },
    ];
    await finance.reconcile(customer, { listQueue: async () => queue });
    assert.equal(ledger.balanceWithHold(customer.id).balance, 960);

    const record = (id, postId, createdAt = old) => ({ id, createdAt, draft, results: ok(postId) });
    const records = [record("direct", "p1"), record("r2", "p2"), record("r3", "p3"), record("fresh", "p4", new Date().toISOString())];
    assert.deepEqual(unbilledCustomerRecords(records, queue, { ledger }, customer.id).map((entry) => entry.id), ["r3"]);
  } finally {
    ledger.close();
    store.close();
    await cleanupTempDir(dir);
  }
});
