import assert from "node:assert/strict";
import test from "node:test";
import { createRegistrationApprovalToken, verifyRegistrationApprovalToken } from "../../apps/web/dist/registration-approval-token.js";

const env = { RELAY_REGISTRATION_APPROVAL_SECRET: "x".repeat(40) };

test("approval token verifies and rejects tampering and expiry", () => {
  const token = createRegistrationApprovalToken("reg_123", env, 1_000_000, 60_000);
  assert.ok(token);
  const claims = verifyRegistrationApprovalToken(token, env, 1_030_000);
  assert.equal(claims?.registrationId, "reg_123");
  assert.equal(verifyRegistrationApprovalToken(`${token}x`, env, 1_030_000), null);
  assert.equal(verifyRegistrationApprovalToken(token, env, 2_000_000), null);
  assert.equal(verifyRegistrationApprovalToken(token, { RELAY_REGISTRATION_APPROVAL_SECRET: "y".repeat(40) }, 1_030_000), null);
  assert.equal(verifyRegistrationApprovalToken("not-a-token", env, 1_030_000), null);
});
