// Traceability: REQ-016
/**
 * Cloudflare Access SSO: JWT verification and the console bridge.
 *
 * Unit part: signs tokens with a throwaway key and injects a fake JWKS.
 * E2E part: runs the real console with RELAY_ACCESS_* env and a local JWKS
 * endpoint, then proves an Access header logs the operator in without the
 * console password, while the password fallback still works.
 */
import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { createServer } from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { AccessSso, createAccessSso } from "../../apps/web/dist/access-sso.js";
import { cleanupTempDir, makeTempDir, startWebServer } from "../helpers.mjs";

const TEAM = "relay-test.cloudflareaccess.com";
const AUD = "test-audience-1";
const EMAIL = "operator@example.com";
const OTHER_EMAIL = "stranger@example.com";

function makeKey(kid) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };
  return { kid, jwk, privateKey };
}

function b64url(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function makeToken(key, overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", kid: key.kid, typ: "JWT" };
  const payload = {
    iss: `https://${TEAM}`,
    aud: [AUD],
    email: EMAIL,
    iat: now,
    nbf: now - 5,
    exp: now + 300,
    ...overrides,
  };
  const signingInput = `${b64url(header)}.${b64url(payload)}`;
  const signature = cryptoSign("RSA-SHA256", Buffer.from(signingInput), key.privateKey).toString("base64url");
  return `${signingInput}.${signature}`;
}

function fakeFetch(jwk) {
  return async () => ({ ok: true, status: 200, async json() { return { keys: [jwk] }; } });
}

function fakeRequest({ header, cookie } = {}) {
  const headers = {};
  if (header) headers["cf-access-jwt-assertion"] = header;
  if (cookie) headers.cookie = cookie;
  return { headers };
}

function ssoWith(key, options = {}) {
  return new AccessSso({
    teamDomain: TEAM,
    audiences: [AUD],
    allowedEmails: [EMAIL],
    certsUrl: "https://jwks.test/certs",
    fetchImpl: fakeFetch(key.jwk),
    ...options,
  });
}

describe("AccessSso token verification", () => {
  const key = makeKey("kid-1");

  test("accepts a valid token from the Access header", async () => {
    const sso = ssoWith(key);
    const identity = await sso.authenticate(fakeRequest({ header: makeToken(key) }));
    assert.equal(identity?.email, EMAIL);
  });

  test("accepts a valid token from the CF_Authorization cookie", async () => {
    const sso = ssoWith(key);
    const identity = await sso.authenticate(fakeRequest({ cookie: `CF_Authorization=${makeToken(key)}; other=1` }));
    assert.equal(identity?.email, EMAIL);
  });

  test("rejects a wrong audience", async () => {
    const sso = ssoWith(key);
    assert.equal(await sso.authenticate(fakeRequest({ header: makeToken(key, { aud: ["someone-else"] }) })), null);
  });

  test("rejects an expired token", async () => {
    const sso = ssoWith(key);
    const now = Math.floor(Date.now() / 1000);
    assert.equal(await sso.authenticate(fakeRequest({ header: makeToken(key, { exp: now - 600, nbf: now - 900 }) })), null);
  });

  test("rejects a token for an email outside the allowlist", async () => {
    const sso = ssoWith(key);
    assert.equal(await sso.authenticate(fakeRequest({ header: makeToken(key, { email: OTHER_EMAIL }) })), null);
  });

  test("rejects a tampered signature", async () => {
    const sso = ssoWith(key);
    const token = makeToken(key);
    const tampered = `${token.slice(0, -4)}AAAA`;
    assert.equal(await sso.authenticate(fakeRequest({ header: tampered })), null);
  });

  test("rejects a token signed by a different key with the same kid", async () => {
    const sso = ssoWith(key);
    const attacker = makeKey("kid-1");
    assert.equal(await sso.authenticate(fakeRequest({ header: makeToken(attacker) })), null);
  });

  test("ignores requests with no token", async () => {
    const sso = ssoWith(key);
    assert.equal(await sso.authenticate(fakeRequest()), null);
  });
});

describe("createAccessSso configuration", () => {
  test("returns null unless RELAY_ACCESS_SSO is on", () => {
    assert.equal(createAccessSso({}), null);
    assert.equal(createAccessSso({ RELAY_ACCESS_SSO: "0" }), null);
  });

  test("stays disabled when the allowlist is missing", () => {
    const sso = createAccessSso({
      RELAY_ACCESS_SSO: "1",
      RELAY_ACCESS_TEAM_DOMAIN: TEAM,
      RELAY_ACCESS_AUD: AUD,
    });
    assert.equal(sso, null);
  });

  test("parses comma separated audiences and emails", () => {
    const sso = createAccessSso({
      RELAY_ACCESS_SSO: "1",
      RELAY_ACCESS_TEAM_DOMAIN: TEAM,
      RELAY_ACCESS_AUD: `${AUD},aud-2`,
      RELAY_ACCESS_EMAILS: `${EMAIL}, second@example.com`,
    });
    assert.ok(sso);
    assert.equal(sso.enabled, true);
  });
});

describe("console bridge (real server)", () => {
  let jwksServer;
  let jwksUrl;
  let dataDir;
  let web;
  const key = makeKey("kid-e2e");
  const password = "console-fallback-password";

  before(async () => {
    jwksServer = createServer((req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ keys: [key.jwk] }));
    });
    await new Promise((resolve) => jwksServer.listen(0, "127.0.0.1", resolve));
    jwksUrl = `http://127.0.0.1:${jwksServer.address().port}/certs`;
    dataDir = await makeTempDir("relay-access-sso-");
    web = await startWebServer({
      dataDir,
      port: 45733,
      label: "access-sso",
      env: {
        RELAY_CONSOLE_PASSWORD: password,
        RELAY_ACCESS_SSO: "1",
        RELAY_ACCESS_TEAM_DOMAIN: TEAM,
        RELAY_ACCESS_AUD: AUD,
        RELAY_ACCESS_EMAILS: `${EMAIL}`,
        RELAY_ACCESS_CERTS_URL: jwksUrl,
      },
    });
  });

  after(async () => {
    await web?.stop();
    await cleanupTempDir(dataDir);
    await new Promise((resolve) => jwksServer.close(resolve));
  });

  test("Access JWT is treated as the operator and seeds the console cookie", async () => {
    const token = makeToken(key);
    const response = await fetch(`${web.baseUrl}/admin`, { headers: { "cf-access-jwt-assertion": token }, redirect: "manual" });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "/cloud-admin", "an Access-authenticated operator skips the password page");
    const setCookie = response.headers.get("set-cookie") ?? "";
    assert.match(setCookie, /relay_console_session=/, "the console session cookie must be issued");

    const session = await fetch(`${web.baseUrl}/api/session`, { headers: { cookie: setCookie.split(";")[0] } });
    const body = await session.json();
    assert.equal(body.role, "operator");
  });

  test("without Access the password page is still served", async () => {
    const response = await fetch(`${web.baseUrl}/admin`, { redirect: "manual" });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /id="password"/, "password fallback must remain for direct access");
  });

  test("an unknown Access email is refused and falls back to the password page", async () => {
    const token = makeToken(key, { email: OTHER_EMAIL });
    const response = await fetch(`${web.baseUrl}/admin`, { headers: { "cf-access-jwt-assertion": token }, redirect: "manual" });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /id="password"/);
  });
});
