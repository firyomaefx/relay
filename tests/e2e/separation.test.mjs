// Traceability: REQ-016
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { cleanupTempDir, httpJson, makeTempDir, startWebServer } from "../helpers.mjs";

const PORT = 45864;

test("customer, operator and status surfaces are separated", async () => {
  const dir = await makeTempDir("relay-separation-");
  const server = await startWebServer({
    dataDir: dir,
    port: PORT,
    label: "separation",
    env: { RELAY_OPEN_REGISTRATION: "1", RELAY_CUSTOMER_SESSION_SECRET: "relay-separation-session-32-chars" },
  });
  try {
    const loginHeaders = await fetch(`${server.baseUrl}/login`);
    assert.equal(loginHeaders.headers.get("cache-control"), "no-store");
    assert.equal(loginHeaders.headers.get("x-robots-tag"), "noindex");
    const adminHeaders = await fetch(`${server.baseUrl}/admin`);
    assert.equal(adminHeaders.headers.get("x-robots-tag"), "noindex");
    const registerHeaders = await fetch(`${server.baseUrl}/register`);
    assert.equal(registerHeaders.headers.get("cache-control"), "no-store");
    assert.equal(registerHeaders.headers.get("x-robots-tag"), "noindex");

    const login = await httpJson(server.baseUrl, "/login");
    assert.equal(login.status, 200);
    assert.doesNotMatch(login.text, /Admin login|href="\/admin"|href="\/cloud-admin"|href="\/waitlist"/i);
    assert.match(login.text, /email and password you chose when you registered/i);
    assert.match(login.text, /href="\/status"/);

    const admin = await httpJson(server.baseUrl, "/admin");
    assert.equal(admin.status, 200);
    assert.match(admin.text, /admin/i);

    const status = await httpJson(server.baseUrl, "/status");
    assert.equal(status.status, 200);
    assert.match(status.text, /System status/i);
    assert.doesNotMatch(status.text, /href="\/admin"|href="\/cloud-admin"/i);

    const health = await fetch(`${server.baseUrl}/health`, { redirect: "manual" });
    assert.equal(health.status, 302);
    assert.equal(health.headers.get("location"), "/status");

    const robots = await httpJson(server.baseUrl, "/robots.txt");
    assert.equal(robots.status, 200);
    assert.match(robots.text, /Disallow: \/admin/);
    assert.match(robots.text, /Disallow: \/cloud-admin/);

    for (const page of ["/", "/pricing", "/register"]) {
      const response = await httpJson(server.baseUrl, page);
      assert.equal(response.status, 200, page);
      assert.doesNotMatch(response.text, /href="\/admin"|href="\/cloud-admin"/i, page);
    }
  } finally {
    await server.stop();
    await cleanupTempDir(dir);
  }
});
