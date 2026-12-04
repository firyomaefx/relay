import { createHmac, timingSafeEqual } from "node:crypto";

const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface RegistrationApprovalClaims {
  registrationId: string;
  expiresAt: number;
}

function secret(env: NodeJS.ProcessEnv): string | null {
  const value = env.RELAY_REGISTRATION_APPROVAL_SECRET?.trim()
    || env.RELAY_CUSTOMER_SESSION_SECRET?.trim()
    || "";
  return value.length >= 24 ? value : null;
}

function sign(payload: string, key: string): string {
  return createHmac("sha256", key).update(payload, "utf8").digest("base64url");
}

export function registrationApprovalSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  return secret(env);
}

/** Opaque bearer token. The registration id and expiry are inside the signed payload. */
export function createRegistrationApprovalToken(
  registrationId: string,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
  ttlMs = DEFAULT_TTL_MS,
): string | null {
  const key = secret(env);
  if (!key || !registrationId) return null;
  const payload = Buffer.from(JSON.stringify({
    id: registrationId,
    exp: Math.floor((now + ttlMs) / 1000),
  }), "utf8").toString("base64url");
  return `${payload}.${sign(payload, key)}`;
}

export function verifyRegistrationApprovalToken(
  token: string,
  env: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
): RegistrationApprovalClaims | null {
  const key = secret(env);
  if (!key || !token || token.length > 2048) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;
  const expected = sign(payload, key);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { id?: unknown; exp?: unknown };
    const registrationId = typeof parsed.id === "string" ? parsed.id : "";
    const expiresAt = Number(parsed.exp);
    if (!registrationId || !Number.isFinite(expiresAt) || expiresAt * 1000 < now) return null;
    return { registrationId, expiresAt };
  } catch {
    return null;
  }
}
