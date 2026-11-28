/**
 * Cloudflare Access SSO for the operator console.
 *
 * When the console is published behind Cloudflare Access, Access authenticates
 * the visitor (one-time PIN, Google, …) and forwards a signed
 * `Cf-Access-Jwt-Assertion` header (also present as the `CF_Authorization`
 * cookie). This module verifies that JWT against the Access JWKS and the app's
 * audience tag, then lets the console treat the request as the operator — no
 * second password prompt.
 *
 * The console password (`RELAY_CONSOLE_PASSWORD`) is kept as a fallback for
 * direct/local access: it still signs the `relay_console_session` cookie that
 * the rest of the console (e.g. `/api/*`, which Access does not front) trusts.
 *
 * Configuration (all via environment):
 *   RELAY_ACCESS_SSO=1                          enable
 *   RELAY_ACCESS_TEAM_DOMAIN=relay-duitpoket.cloudflareaccess.com
 *   RELAY_ACCESS_AUD=<aud1>,<aud2>              one per Access app
 *   RELAY_ACCESS_EMAILS=<email1>,<email2>       allowlist (required)
 */
import { createPublicKey, verify as verifySignature } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { parseCookies } from "./http.js";

export interface AccessIdentity {
  email: string;
  audiences: string[];
}

export interface AccessSsoOptions {
  teamDomain: string;
  audiences: string[];
  allowedEmails: string[];
  /** Override the JWKS endpoint (tests). */
  certsUrl?: string;
  /** Override fetch (tests). */
  fetchImpl?: typeof fetch;
  /** Override the clock, seconds since epoch (tests). */
  now?: () => number;
  logger?: (message: string) => void;
}

interface Jwk {
  kid?: string;
  kty?: string;
  alg?: string;
  [key: string]: unknown;
}

const HEADER_NAME = "cf-access-jwt-assertion";
const COOKIE_NAME = "CF_Authorization";
const JWKS_TTL_MS = 10 * 60 * 1000;
const CLOCK_SKEW_S = 60;
const JWKS_TIMEOUT_MS = 5000;

function base64UrlDecode(value: string): Buffer {
  return Buffer.from(value, "base64url");
}

function normalizeTeamDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
}

function splitList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function truthy(raw: string | undefined): boolean {
  if (raw === undefined) return false;
  return ["1", "true", "yes", "on"].includes(raw.trim().toLowerCase());
}

export class AccessSso {
  readonly enabled: boolean;
  private readonly teamDomain: string;
  private readonly audiences: Set<string>;
  private readonly allowedEmails: Set<string>;
  private readonly certsUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly logger?: (message: string) => void;
  private keys: Jwk[] = [];
  private keysFetchedAt = 0;
  private keysPromise: Promise<Jwk[]> | null = null;

  constructor(options: AccessSsoOptions) {
    this.teamDomain = normalizeTeamDomain(options.teamDomain);
    this.audiences = new Set(options.audiences.map((value) => value.trim()).filter(Boolean));
    this.allowedEmails = new Set(options.allowedEmails.map((value) => value.trim().toLowerCase()).filter(Boolean));
    this.certsUrl = options.certsUrl ?? `https://${this.teamDomain}/cdn-cgi/access/certs`;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
    this.logger = options.logger;
    this.enabled = this.teamDomain.length > 0 && this.audiences.size > 0 && this.allowedEmails.size > 0;
  }

  /** Verify the Access JWT on this request; returns the identity only when trusted. */
  async authenticate(req: IncomingMessage): Promise<AccessIdentity | null> {
    if (!this.enabled) return null;
    const token = this.tokenFromRequest(req);
    if (!token) return null;
    try {
      return await this.verify(token);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger?.(`access sso rejected token: ${message}`);
      return null;
    }
  }

  private tokenFromRequest(req: IncomingMessage): string | null {
    const header = req.headers[HEADER_NAME];
    const raw = Array.isArray(header) ? header[0] : header;
    if (raw && raw.trim().length > 0) return raw.trim();
    const cookie = parseCookies(req.headers.cookie)[COOKIE_NAME];
    return cookie && cookie.trim().length > 0 ? cookie.trim() : null;
  }

  private async verify(token: string): Promise<AccessIdentity> {
    const parts = token.split(".");
    if (parts.length !== 3) throw new Error("malformed token");
    const [headerPart, payloadPart, signaturePart] = parts;

    const header = JSON.parse(base64UrlDecode(headerPart).toString("utf8")) as { alg?: string; kid?: string };
    if (header.alg !== "RS256") throw new Error(`unsupported alg ${String(header.alg)}`);
    if (!header.kid) throw new Error("missing kid");

    const payload = JSON.parse(base64UrlDecode(payloadPart).toString("utf8")) as Record<string, unknown>;
    this.checkClaims(payload);

    const key = await this.publicKey(header.kid);
    const signingInput = Buffer.from(`${headerPart}.${payloadPart}`, "utf8");
    const signature = base64UrlDecode(signaturePart);
    if (!verifySignature("RSA-SHA256", signingInput, key, signature)) throw new Error("bad signature");

    const email = String(payload.email ?? "").trim().toLowerCase();
    if (!email) throw new Error("token has no email claim");
    if (!this.allowedEmails.has(email)) throw new Error(`email not allowed: ${email}`);

    const aud = payload.aud;
    const audiences = Array.isArray(aud) ? aud.map(String) : [String(aud ?? "")];
    return { email, audiences };
  }

  private checkClaims(payload: Record<string, unknown>): void {
    const expectedIssuer = `https://${this.teamDomain}`;
    if (String(payload.iss ?? "") !== expectedIssuer) throw new Error(`issuer mismatch: ${String(payload.iss)}`);

    const aud = payload.aud;
    const audiences = Array.isArray(aud) ? aud.map(String) : [String(aud ?? "")];
    if (!audiences.some((value) => this.audiences.has(value))) throw new Error("audience mismatch");

    const now = this.now();
    const exp = Number(payload.exp);
    const nbf = Number(payload.nbf);
    if (!Number.isFinite(exp)) throw new Error("missing exp");
    if (exp + CLOCK_SKEW_S < now) throw new Error("token expired");
    if (Number.isFinite(nbf) && nbf - CLOCK_SKEW_S > now) throw new Error("token not yet valid");
  }

  private async publicKey(kid: string): Promise<ReturnType<typeof createPublicKey>> {
    const cached = this.keys.find((key) => key.kid === kid);
    if (cached) return createPublicKey({ key: cached as never, format: "jwk" });
    const keys = await this.loadKeys(true);
    const fresh = keys.find((key) => key.kid === kid);
    if (!fresh) throw new Error(`unknown kid ${kid}`);
    return createPublicKey({ key: fresh as never, format: "jwk" });
  }

  private async loadKeys(force: boolean): Promise<Jwk[]> {
    if (!force && this.keys.length > 0 && Date.now() - this.keysFetchedAt < JWKS_TTL_MS) return this.keys;
    if (this.keysPromise) return this.keysPromise;
    this.keysPromise = (async () => {
      const response = await this.fetchImpl(this.certsUrl, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(JWKS_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`jwks HTTP ${response.status}`);
      const body = (await response.json()) as { keys?: unknown };
      const keys = Array.isArray(body.keys) ? (body.keys as Jwk[]) : [];
      if (keys.length === 0) throw new Error("jwks empty");
      this.keys = keys;
      this.keysFetchedAt = Date.now();
      return keys;
    })();
    try {
      return await this.keysPromise;
    } finally {
      this.keysPromise = null;
    }
  }
}

/** Builds the SSO instance from the environment; `null` when not enabled. */
export function createAccessSso(
  env: NodeJS.ProcessEnv = process.env,
  logger?: (message: string) => void,
): AccessSso | null {
  if (!truthy(env.RELAY_ACCESS_SSO)) return null;
  const teamDomain = env.RELAY_ACCESS_TEAM_DOMAIN?.trim() ?? "";
  const audiences = splitList(env.RELAY_ACCESS_AUD);
  const allowedEmails = splitList(env.RELAY_ACCESS_EMAILS);
  const certsOverride = env.RELAY_ACCESS_CERTS_URL?.trim() || undefined;
  const sso = new AccessSso({ teamDomain, audiences, allowedEmails, certsUrl: certsOverride, logger });
  if (!sso.enabled) {
    logger?.("access sso disabled: team domain, audience or email allowlist missing");
    return null;
  }
  logger?.(`access sso enabled for ${allowedEmails.length} email(s), ${audiences.length} audience(s)`);
  return sso;
}
