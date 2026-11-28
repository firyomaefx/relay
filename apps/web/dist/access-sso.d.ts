import type { IncomingMessage } from "node:http";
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
export declare class AccessSso {
    readonly enabled: boolean;
    private readonly teamDomain;
    private readonly audiences;
    private readonly allowedEmails;
    private readonly certsUrl;
    private readonly fetchImpl;
    private readonly now;
    private readonly logger?;
    private keys;
    private keysFetchedAt;
    private keysPromise;
    constructor(options: AccessSsoOptions);
    /** Verify the Access JWT on this request; returns the identity only when trusted. */
    authenticate(req: IncomingMessage): Promise<AccessIdentity | null>;
    private tokenFromRequest;
    private verify;
    private checkClaims;
    private publicKey;
    private loadKeys;
}
/** Builds the SSO instance from the environment; `null` when not enabled. */
export declare function createAccessSso(env?: NodeJS.ProcessEnv, logger?: (message: string) => void): AccessSso | null;
