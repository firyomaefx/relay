#!/usr/bin/env node
// Traceability: REQ-002
// Create the small, isolated cohort used for the private-beta grant demo.
// No email is sent and no social account is connected. Pass the cloud DB and
// the public console base explicitly to avoid touching the wrong environment.
import { parseArgs } from "node:util";
import { CloudStore, issueCustomerInvite } from "../packages/cloud/dist/index.js";

const { values } = parseArgs({
  options: {
    db: { type: "string" },
    base: { type: "string" },
    count: { type: "string", default: "5" },
    prefix: { type: "string", default: "Cradle Demo" },
  },
});

const dbPath = values.db?.trim();
const publicBase = values.base?.trim();
const count = Number(values.count ?? "5");
const prefix = (values.prefix ?? "Cradle Demo").trim();
if (!dbPath) throw new Error("--db is required (the cloud.sqlite path).");
if (!publicBase || !/^https?:\/\//i.test(publicBase)) throw new Error("--base must be an http(s) console URL.");
if (!Number.isInteger(count) || count < 1 || count > 5) throw new Error("--count must be 1..5.");
if (!prefix) throw new Error("--prefix is required.");

const store = CloudStore.open(dbPath);
const results = [];
try {
  for (let index = 1; index <= count; index += 1) {
    const email = `cradle-demo-${index}@relay.demo`;
    let customer = store.listCustomers().find((entry) => entry.email === email);
    if (!customer) customer = store.createCustomer({ displayName: `${prefix} ${index}`, email });
    const invite = await issueCustomerInvite(store, null, {
      customer,
      purpose: "setup",
      publicBase,
      sendEmail: false,
    });
    results.push({ customerId: customer.id, displayName: customer.displayName, email, setupUrl: invite.url });
  }
} finally {
  store.close();
}

process.stdout.write(`${JSON.stringify({ count: results.length, results }, null, 2)}\n`);
