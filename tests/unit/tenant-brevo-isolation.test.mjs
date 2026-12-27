// Traceability: REQ-002, REQ-030
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { CloudStore, TenantManager } from "../../packages/cloud/dist/index.js";
import { cleanupTempDir, makeTempDir } from "../helpers.mjs";

const OWNER_KEY = "xkeysib-owner-key-000000000000000000";
const OWN_KEY = "xkeysib-customer-key-1111111111111111";

async function setup(run, { ownerKeyIn = "env" } = {}) {
  const dir = await makeTempDir("relay-tenant-brevo-");
  const store = CloudStore.open(path.join(dir, "cloud.sqlite"));
  const env = { RELAY_BREVO_API_KEY: ownerKeyIn === "env" ? OWNER_KEY : "", BREVO_API_KEY: "" };
  const options = {
    store,
    env,
    config: {
      enabled: true,
      dbPath: path.join(dir, "cloud.sqlite"),
      tokenKey: Buffer.alloc(32, 7),
      mcpPort: 4321,
      tenantDataRoot: path.join(dir, "tenants"),
      ownerDataDir: path.join(dir, "owner"),
      oauthBase: "https://relay.test",
    },
    consoleUrl: "https://relay.test",
    // The shape the console passes: brevo is saved with clientId "api-key".
    credentials: () => ({
      brevo: { clientId: "api-key", clientSecret: OWNER_KEY },
      x: { clientId: "x-id", clientSecret: "x-secret" },
    }),
  };
  const managers = [];
  const open = (extra = {}) => {
    const manager = new TenantManager({ ...options, ...extra });
    managers.push(manager);
    return manager;
  };
  try {
    await run({ store, open });
  } finally {
    for (const manager of managers) await manager.close();
    store.close();
    await cleanupTempDir(dir);
  }
}

test("a customer workspace never receives the owner's Brevo key", async () => {
  await setup(async ({ store, open }) => {
    const manager = open();
    const relay = await manager.get(store.createCustomer({ displayName: "Customer" }));
    assert.equal(relay.credentialValues().brevo, undefined);
    assert.equal(relay.credentialValues().x?.clientId, "x-id", "shared app credentials still reach customers");
    // Without a key the adapter is simulated, so these calls cannot reach Brevo.
    await relay.beginConnect("brevo", {});
    const account = (await relay.accounts()).find((entry) => entry.platform === "brevo");
    assert.equal(account?.mode, "mock");
    assert.match((await relay.listBrevoEmailLists())[0].name, /mock/);
  });
});

test("the owner keeps the Brevo key", async () => {
  await setup(async ({ store, open }) => {
    const relay = await open().get(store.createCustomer({ displayName: "Owner", owner: true }));
    assert.equal(relay.credentialValues().brevo?.clientSecret, OWNER_KEY);
  });
});

test("a copied owner key is removed and a customer's own key is kept", async () => {
  await setup(async ({ store, open }) => {
    const copied = store.createCustomer({ displayName: "Copied" });
    const own = store.createCustomer({ displayName: "Own" });
    const first = open();
    await (await first.get(copied)).saveCredentials("brevo", { clientSecret: OWNER_KEY });
    await (await first.get(own)).saveCredentials("brevo", { clientSecret: OWN_KEY });

    const restarted = open();
    assert.equal((await restarted.get(copied)).credentialValues().brevo, undefined);
    assert.equal((await restarted.get(own)).credentialValues().brevo?.clientSecret, OWN_KEY);
  });
});

test("cleanup also works when only the owner's saved settings hold the key", async () => {
  await setup(async ({ store, open }) => {
    const owner = store.createCustomer({ displayName: "Owner", owner: true });
    const copied = store.createCustomer({ displayName: "Copied" });
    // Same as the cloud MCP process, which passes no credentials option.
    const first = open({ credentials: undefined });
    await (await first.get(owner)).saveCredentials("brevo", { clientSecret: OWNER_KEY });
    await (await first.get(copied)).saveCredentials("brevo", { clientSecret: OWNER_KEY });

    const restarted = open({ credentials: undefined });
    assert.equal((await restarted.get(copied)).credentialValues().brevo, undefined);
  }, { ownerKeyIn: "settings" });
});
