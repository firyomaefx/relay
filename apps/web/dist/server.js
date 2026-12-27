/**
 * Relay console HTTP server.
 *
 * Serves the single-page console from ../public and a JSON API over the same
 * RelayService used by the MCP server. No framework, no external dependencies.
 */
import { randomBytes } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { errorMessage, isPlatformId, RelayError, DEFAULT_EMAIL_AUDIENCE_LIMITS, EmailAudienceStore, parseEmailAudienceFile, parseEmailAudiencePaste, } from "@relay/core";
import { createRelay } from "@relay/platforms";
import { PriceTable, TenantManager, assertAccountCanConnect, authenticateApiKey, defaultPricePath, effectiveFreeLimit, issueCustomerInvite, } from "@relay/cloud";
import { CLIENT_MATRIX, generateArtifact, probeMcpTool, verifyMcp } from "@relay/connector";
import { approveRegistration, openCloudAdmin, handleCloudAdmin, rejectRegistration } from "./cloud-admin.js";
import { createConnectSession, lookupConnectSession, verifyConnectSession } from "./connect-session.js";
import { notifyPendingRegistrationApprovals, notifyRegistrationApproval } from "./registration-notify.js";
import { verifyRegistrationApprovalToken } from "./registration-approval-token.js";
import { r2MediaConfig, uploadR2Media } from "./r2.js";
import { createCheckoutSession, loadStripeConfig, stripeReady, topupPlan, TOPUP_PLANS, verifyStripeSignature } from "./billing.js";
import { centsToMilliUSD, createPolarCheckout, loadPolarConfig, verifyPolarWebhook } from "./polar.js";
import { sendEmail, waitlistConfirmationEmail, registrationConfirmationEmail, registrationVerificationEmail, maybeSendTopupReceiptEmail, runLowBalanceChecksForActiveCustomers, approveWaitlistAndInvite, waitlistAutoApproveEnabled, maybeSendOperatorAutomationDigest, maybeSendOperatorRevenueDigest, maybeAutoEnableThreadsAutoReply, afterCustomerTopupCredit, bootstrapCustomerAfterSetup, processPendingWaitlistAutoApprovals, runOnboardingTopupNudges, maybeEnsureBrevoInboundWebhook, parseEmailFrom, recordTenantSchedulerPulse, tenantSchedulerPulseStatus, } from "@relay/cloud";
import { SessionManager } from "./auth.js";
import { createAccessSso } from "./access-sso.js";
import { CustomerAuth, LoginThrottle, createInviteToken, hashCustomerPassword, hashInviteToken, verifyCustomerPassword, } from "./customer-auth.js";
import { readConfig } from "./config.js";
import { buildWaitlistCreatedPayload, loadWaitlistWebhookConfig, notifyWaitlistCreated } from "./waitlist-webhook.js";
import { asRecord, contentTypeFor, readJsonBody, readRawBody, redirect, resolveWithin, sendFile, sendJson, } from "./http.js";
import { GeoRuntime } from "./geo-runtime.js";
import { handleGeoApi } from "./geo-routes.js";
import { LinkedInRuntime } from "./linkedin-runtime.js";
import { handleLinkedInApi } from "./linkedin-routes.js";
import { LinkedInStore, planByCode } from "@relay/linkedin";
const MAX_JSON_BYTES = 2 * 1024 * 1024;
const MAX_MEDIA_JSON_BYTES = 90 * 1024 * 1024;
const MAX_MEDIA_BYTES = 64 * 1024 * 1024;
const MAX_EMAIL_AUDIENCE_BYTES = 10 * 1024 * 1024;
const emailAudienceStores = new Map();
function emailAudienceFor(relay) {
    const key = path.resolve(relay.dataDir);
    let store = emailAudienceStores.get(key);
    if (!store) {
        store = EmailAudienceStore.open(key);
        emailAudienceStores.set(key, store);
    }
    return store;
}
/** Local console posts created after this point are settled against the owner ledger. */
const CONSOLE_BILLING_SINCE = "2026-11-11T14:20:00.000Z";
/** Charge newly recorded console posts once, idempotently, using the same list prices. */
function settleConsoleBilling(records, cloudAdmin, config, customerId) {
    if (!cloudAdmin || !config)
        return;
    const owner = customerId
        ? cloudAdmin.store.getCustomer(customerId)
        : cloudAdmin.store.ensureOwnerCustomer("Owner");
    if (!owner)
        return;
    const prices = PriceTable.fromConfig(config);
    const baseFreeLimit = Number(config.free_allowance_milli_usd ?? 0);
    const freeLimit = effectiveFreeLimit(cloudAdmin.ledger, owner, baseFreeLimit);
    const excluded = new Set(config.free_excluded_platforms ?? []);
    const ordered = [...records].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    for (const record of ordered) {
        const createdAt = Date.parse(record.createdAt);
        if (!Number.isFinite(createdAt) || createdAt < Date.parse(CONSOLE_BILLING_SINCE))
            continue;
        const succeeded = new Set(record.results.filter((entry) => entry.ok).map((entry) => entry.platform));
        if (succeeded.size === 0)
            continue;
        try {
            const quote = prices.quote(record.draft, record.draft.platforms ?? []);
            let freeRemaining = freeLimit > 0 ? cloudAdmin.ledger.freeRemaining(owner.id, freeLimit) : 0;
            let paid = 0;
            let free = 0;
            const successfulLines = quote.quotes.filter((line) => succeeded.has(line.platform));
            for (const line of successfulLines) {
                const freeAmount = freeLimit > 0 && !excluded.has(line.platform) ? Math.min(line.amount, freeRemaining) : 0;
                freeRemaining -= freeAmount;
                free += freeAmount;
                paid += line.amount - freeAmount;
            }
            if (paid === 0 && free === 0)
                continue;
            const reservation = cloudAdmin.ledger.reserve({
                customerId: owner.id,
                amount: paid,
                freeUnits: free,
                freeLimit,
                freeJson: JSON.stringify(quote.quotes),
                idempotencyKey: `console-post:${record.id}`,
                ttlMs: 24 * 60 * 60 * 1000,
            });
            if (reservation.status === "held") {
                const postId = record.results.find((entry) => entry.ok)?.postId;
                cloudAdmin.ledger.commit(reservation.id, paid, postId, free);
            }
        }
        catch {
            // Do not block history or a published post on billing reconciliation.
        }
    }
}
/** Add the list-price cost of each recorded draft without mutating history. */
function historyWithCost(records, config) {
    if (!config)
        return records;
    const prices = PriceTable.fromConfig(config);
    return records.map((record) => {
        try {
            const platforms = Array.isArray(record.draft?.platforms) ? record.draft.platforms : [];
            if (platforms.length === 0)
                return record;
            const quote = prices.quote(record.draft, platforms);
            return {
                ...record,
                cost: {
                    currency: quote.currency,
                    total: quote.total,
                    parts: quote.quotes.reduce((sum, line) => sum + line.parts, 0),
                    lines: quote.quotes.map((line) => ({ platform: line.platform, parts: line.parts, amount: line.amount })),
                },
            };
        }
        catch {
            return record;
        }
    });
}
function waitlistLimit() {
    const parsed = Number(process.env.RELAY_WAITLIST_LIMIT ?? "100");
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 100;
}
function openRegistrationEnabled(env = process.env) {
    return /^(1|true|yes)$/i.test(env.RELAY_OPEN_REGISTRATION?.trim() ?? "");
}
const registrationAttempts = new Map();
const CONNECT_INAPP_PATTERNS = [
    [/Telegram/i, "telegram"],
    [/Instagram/i, "instagram"],
    [/FBAN|FBAV|FB_IAB|FB4A/i, "facebook"],
    [/LinkedInApp/i, "linkedin"],
    [/Line\//i, "line"],
    [/WhatsApp/i, "whatsapp"],
    [/Twitter/i, "x"],
    [/MicroMessenger/i, "wechat"],
    [/Snapchat/i, "snapchat"],
];
export function classifyConnectDevice(userAgent) {
    const ua = userAgent || "";
    for (const [pattern, name] of CONNECT_INAPP_PATTERNS) {
        if (pattern.test(ua))
            return `inapp:${name}`;
    }
    if (/iPhone|iPad|iPod/i.test(ua)) {
        if (/CriOS/i.test(ua))
            return "ios-chrome";
        if (/Safari/i.test(ua) && !/FxiOS|EdgiOS|OPiOS/i.test(ua))
            return "ios-safari";
        return "ios-other";
    }
    if (/Android/i.test(ua)) {
        if (/SamsungBrowser/i.test(ua))
            return "android-samsung";
        if (/Chrome|CriOS/i.test(ua))
            return "android-chrome";
        return "android-other";
    }
    return /Windows|Macintosh|Linux|X11/i.test(ua) ? "desktop" : "unknown";
}
function recordConnectEvent(deps, req, input) {
    try {
        deps.cloudAdmin?.store.recordConnectEvent({
            ...input,
            deviceClass: classifyConnectDevice(String(req.headers["user-agent"] ?? "")),
        });
    }
    catch {
        // Telemetry must never break the connection flow.
    }
}
function registrationClientKey(req) {
    const forwarded = req.headers["cf-connecting-ip"];
    const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    return value?.trim() || req.socket.remoteAddress?.trim() || "unknown";
}
/** Temporary grant-demo guard; manual approval remains the real anti-abuse gate. */
function checkRegistrationRate(req) {
    const key = registrationClientKey(req);
    const now = Date.now();
    const recent = (registrationAttempts.get(key) ?? []).filter((at) => now - at < 60_000);
    if (recent.length >= 10) {
        throw new RelayError("Too many registration attempts. Try again in a minute.", "registration_rate_limited", undefined, 429);
    }
    recent.push(now);
    registrationAttempts.set(key, recent);
    if (registrationAttempts.size > 1_000) {
        for (const [entryKey, times] of registrationAttempts) {
            if (times.every((at) => now - at >= 60_000))
                registrationAttempts.delete(entryKey);
        }
    }
}
const STATIC_EXTENSIONS = new Set([
    ".html",
    ".css",
    ".js",
    ".svg",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".ico",
    ".woff2",
    ".txt",
    ".webmanifest",
]);
// Public HTML pages served before the console session gate.
const PUBLIC_PAGES = {
    "/home": "landing.html",
    "/about": "about.html",
    "/about.html": "about.html",
    "/linkedin-consult": "linkedin-consult.html",
    "/linkedin-consult.html": "linkedin-consult.html",
    "/docs": "docs.html",
    "/docs.html": "docs.html",
    "/terms": "terms.html",
    "/terms.html": "terms.html",
    "/privacy": "privacy.html",
    "/privacy.html": "privacy.html",
    "/refund": "refund.html",
    "/refund.html": "refund.html",
    "/topup": "topup.html",
    "/topup.html": "topup.html",
    "/status": "status.html",
    "/status.html": "status.html",
};
// Only these file types are ever served publicly from the media folder.
const PUBLIC_MEDIA_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".mp4", ".mov", ".pdf"]);
const MEDIA_KINDS_BY_EXTENSION = {
    ".jpg": "image",
    ".jpeg": "image",
    ".png": "image",
    ".webp": "image",
    ".mp4": "video",
    ".m4v": "video",
    ".mov": "video",
    ".webm": "video",
    ".pdf": "document",
};
const loginThrottle = new LoginThrottle();
const mcpLinkThrottle = new LoginThrottle(20, 60 * 60 * 1000);
function linkedInStoreForCustomer(deps, customerId) {
    if (!deps.cloudAdmin || !customerId)
        return null;
    const customer = deps.cloudAdmin.store.getCustomer(customerId);
    if (!customer)
        return null;
    const dataDir = deps.cloudAdmin.store.getCustomerData(customer.id)
        ?? (customer.owner
            ? deps.cloudAdmin.config.ownerDataDir
            : path.join(deps.cloudAdmin.config.tenantDataRoot, customer.id));
    if (deps.linkedin)
        return deps.linkedin.forStore(dataDir);
    return LinkedInStore.open(path.join(dataDir, "linkedin.sqlite"));
}
async function resolveRequestSession(req, deps, accessIdentity) {
    // Cloudflare Access already proved who the visitor is; treat it as the operator.
    if (accessIdentity)
        return { kind: "operator" };
    if (deps.session.enabled && deps.session.authenticated(req))
        return { kind: "operator" };
    if (deps.customerAuth.enabled && deps.cloudAdmin) {
        const token = deps.customerAuth.sessionFromRequest(req);
        if (token) {
            const record = deps.cloudAdmin.store.getCustomerAuthById(token.customerId);
            if (record &&
                record.customer.status === "active" &&
                !record.customer.owner &&
                record.sessionVersion === token.sessionVersion) {
                return { kind: "customer", customer: record.customer };
            }
        }
    }
    // Legacy installations with no auth configured keep the original open-console behaviour.
    if (!deps.session.enabled && !deps.customerAuth.enabled)
        return { kind: "operator" };
    return null;
}
async function relayForSession(session, deps) {
    if (session.kind === "operator")
        return deps.relay();
    if (!deps.cloudAdmin || !deps.tenantManager) {
        throw new RelayError("Customer sessions are not configured.", "customer_auth_unavailable", undefined, 503);
    }
    const record = deps.cloudAdmin.store.getCustomerAuthById(session.customer.id);
    if (!record || record.customer.status !== "active" || record.customer.owner) {
        throw new RelayError("This customer session is no longer valid.", "unauthorized", undefined, 401);
    }
    const relay = await deps.tenantManager.get(record.customer);
    // Customer consoles can schedule posts; the tenant owns its own scheduler lock.
    await relay.startScheduler().catch((error) => deps.logger(`tenant scheduler failed: ${errorMessage(error)}`));
    return relay;
}
function requireOperator(session) {
    if (!session || session.kind !== "operator") {
        throw new RelayError("Operator access required.", "operator_required", undefined, 403);
    }
}
function sendJsonWithCookies(res, status, value, cookies) {
    if (cookies.length > 0)
        res.setHeader("Set-Cookie", cookies);
    sendJson(res, status, value);
}
function isOwnerAdminPath(pathname) {
    return (pathname === "/cloud-admin"
        || pathname === "/cloud-admin.html"
        || pathname === "/manage"
        || pathname === "/manage.html");
}
function splitPath(pathname) {
    const parts = pathname.split("/").filter((part) => part.length > 0);
    return parts.map((part) => {
        try {
            return decodeURIComponent(part);
        }
        catch {
            throw new RelayError("Malformed URL", "bad_request", undefined, 400);
        }
    });
}
function requirePlatform(value) {
    if (!value || !isPlatformId(value)) {
        throw new RelayError(`Unknown platform: ${value ?? ""}`, "platform_unknown", undefined, 404);
    }
    return value;
}
function createHandler(deps) {
    return (req, res) => {
        void handleRequest(req, res, deps).catch((error) => {
            if (res.writableEnded)
                return;
            if (res.headersSent) {
                res.destroy();
                return;
            }
            if (error instanceof RelayError) {
                sendJson(res, error.statusCode, {
                    error: error.message,
                    code: error.code,
                    ...(error.details === undefined ? {} : { details: error.details }),
                });
                return;
            }
            deps.logger(`request failed: ${errorMessage(error)}`);
            sendJson(res, 500, { error: "Internal server error", code: "internal_error" });
        });
    };
}
async function handleRequest(req, res, deps) {
    const method = (req.method ?? "GET").toUpperCase();
    const isGet = method === "GET" || method === "HEAD";
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "strict-origin-when-cross-origin");
    res.setHeader("x-frame-options", "DENY");
    res.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("strict-transport-security", "max-age=31536000; includeSubDomains");
    let url;
    try {
        url = new URL(req.url ?? "/", "http://relay.local");
    }
    catch {
        throw new RelayError("Malformed request URL", "bad_request", undefined, 400);
    }
    const pathname = url.pathname;
    const segments = splitPath(pathname);
    if (!isGet) {
        const origin = req.headers.origin;
        const expected = process.env.RELAY_PUBLIC_URL?.trim().replace(/\/+$/, "");
        if (origin && expected && origin !== expected) {
            throw new RelayError("Cross-origin request refused.", "origin_refused", undefined, 403);
        }
    }
    const accessIdentity = deps.accessSso ? await deps.accessSso.authenticate(req) : null;
    const requestSession = await resolveRequestSession(req, deps, accessIdentity);
    // Access covers /admin and /api/cloud/admin only. Once it has proved the
    // operator's identity, bridge the rest of the console (/api/*, static) by
    // issuing the usual signed console cookie, without asking for the password.
    if (accessIdentity
        && deps.session.enabled
        && !deps.session.authenticated(req)
        && !res.hasHeader("set-cookie")) {
        res.setHeader("Set-Cookie", deps.session.cookieHeader());
    }
    if (method === "POST" &&
        segments.length === 4 &&
        segments[0] === "api" &&
        segments[1] === "hooks" &&
        segments[2] === "brevo-inbound") {
        const secret = decodeURIComponent(segments[3] ?? "").trim();
        if (!secret)
            throw new RelayError("Webhook secret is required", "webhook_secret_missing", undefined, 400);
        const authHeader = req.headers.authorization ?? "";
        const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
        if (bearer && bearer !== secret) {
            throw new RelayError("Invalid webhook authorization", "webhook_unauthorized", undefined, 401);
        }
        // One inbound email carries its text, HTML and full headers.
        const raw = await readJsonBody(req, 5 * 1024 * 1024);
        const body = asRecord(raw);
        const items = Array.isArray(raw) ? raw.map((entry) => asRecord(entry)) : Array.isArray(body.items) ? body.items.map((entry) => asRecord(entry)) : [body];
        let relay = null;
        if (deps.tenantManager) {
            const match = await deps.tenantManager.findByBrevoWebhookSecret(secret);
            relay = match?.relay ?? null;
        }
        else if (deps.relay().brevoInboundWebhookSecret() === secret) {
            relay = deps.relay();
        }
        if (!relay)
            throw new RelayError("Unknown Brevo inbound webhook", "webhook_unknown", undefined, 404);
        for (const item of items) {
            await relay.handleBrevoInboundWebhook(item);
        }
        sendJson(res, 200, { received: true, count: items.length });
        return;
    }
    // The OAuth provider redirects the browser here; the signed state parameter is
    // the protection, so this route stays reachable without a console session.
    if (isGet && segments.length === 3 && segments[0] === "auth" && segments[1] === "callback") {
        const platformSegment = segments[2] ?? "";
        const callbackState = url.searchParams.get("state") ?? "";
        const relay = requestSession ? await relayForSession(requestSession, deps) : null;
        if (!relay) {
            // An app switch can drop the customer cookie. The cloud-side state
            // mapping is a single-use, customer-bound recovery path for that case.
            let recovered = null;
            try {
                const mapped = callbackState && deps.cloudAdmin ? deps.cloudAdmin.store.consumeOauthState(callbackState) : null;
                if (mapped && mapped.platform === platformSegment && deps.cloudAdmin && deps.tenantManager) {
                    const customer = deps.cloudAdmin.store.getCustomer(mapped.customerId);
                    if (customer)
                        recovered = await deps.tenantManager.get(customer);
                }
            }
            catch {
                recovered = null;
            }
            if (!recovered) {
                recordConnectEvent(deps, req, { platform: platformSegment || "unknown", stage: "callback_session_lost" });
                redirect(res, `/login?oauth_session_lost=${encodeURIComponent(platformSegment || "provider")}`);
                return;
            }
            await handleAuthCallback(req, res, platformSegment, url, deps, recovered, { loginReturn: true });
            return;
        }
        await handleAuthCallback(req, res, segments[2], url, deps, relay);
        return;
    }
    // Polar sandbox/production webhook: raw body, Standard Webhooks signature, idempotent top-up.
    if (method === "POST" && segments.length === 3 && segments[0] === "api" && segments[1] === "polar" && segments[2] === "webhook") {
        if (!deps.polar?.webhookSecret || !deps.cloudAdmin) {
            throw new RelayError("Polar payments are not configured yet.", "polar_unavailable", undefined, 503);
        }
        const raw = await readRawBody(req, 1024 * 1024);
        if (!verifyPolarWebhook(raw, req.headers, deps.polar.webhookSecret)) {
            throw new RelayError("Invalid Polar signature.", "polar_signature_invalid", undefined, 400);
        }
        let event;
        try {
            event = JSON.parse(raw.toString("utf8"));
        }
        catch {
            throw new RelayError("Invalid Polar payload.", "polar_payload_invalid", undefined, 400);
        }
        if (event.type === "order.paid" && event.data?.id) {
            const customerId = String(event.data.metadata?.customer_id ?? "");
            const amount = Number(event.data.metadata?.amount_milli) || centsToMilliUSD(Number(event.data.totalAmount));
            if (deps.cloudAdmin.store.getCustomer(customerId) && Number.isInteger(amount) && amount > 0) {
                const credited = deps.cloudAdmin.ledger.recordTopup({
                    customerId,
                    amount,
                    currency: String(event.data.currency ?? deps.pricing?.currency ?? "USD").toUpperCase(),
                    provider: "polar",
                    reference: event.data.id,
                    note: "Polar checkout",
                });
                if (!credited.paymentReplayed) {
                    const customer = deps.cloudAdmin.store.getCustomer(customerId);
                    if (customer) {
                        void maybeSendTopupReceiptEmail(deps.cloudAdmin.email, customer, amount, "polar").catch(() => undefined);
                        if (deps.tenantManager) {
                            void afterCustomerTopupCredit(customer, deps.tenantManager, deps.cloudAdmin.ledger).catch(() => undefined);
                        }
                    }
                }
            }
        }
        sendJson(res, 200, { received: true });
        return;
    }
    // Stripe webhook: public, raw-body signature verification, idempotent top-up.
    if (method === "POST" && segments.length === 3 && segments[0] === "api" && segments[1] === "stripe" && segments[2] === "webhook") {
        if (!deps.billing?.webhookSecret || !deps.cloudAdmin) {
            throw new RelayError("Card payments are not configured yet.", "stripe_unavailable", undefined, 503);
        }
        const raw = await readRawBody(req, 1024 * 1024);
        const signature = req.headers["stripe-signature"];
        if (typeof signature !== "string" || !verifyStripeSignature(raw.toString("utf8"), signature, deps.billing.webhookSecret)) {
            throw new RelayError("Invalid Stripe signature.", "stripe_signature_invalid", undefined, 400);
        }
        let event;
        try {
            event = JSON.parse(raw.toString("utf8"));
        }
        catch {
            throw new RelayError("Invalid Stripe payload.", "stripe_payload_invalid", undefined, 400);
        }
        const session = event.data?.object;
        if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") &&
            session?.mode === "subscription" &&
            session.metadata?.kind === "linkedin") {
            const customerId = String(session.metadata.customer_id ?? "");
            const plan = String(session.metadata.plan ?? "");
            const store = linkedInStoreForCustomer(deps, customerId);
            if (store && planByCode(plan)) {
                store.setSubscription({
                    plan: plan,
                    status: "active",
                    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
                    providerSubscriptionId: session.subscription ?? null,
                });
            }
            else {
                deps.logger(`stripe webhook: LinkedIn subscription for unknown customer/plan ${customerId}/${plan}`);
            }
            sendJson(res, 200, { received: true });
            return;
        }
        if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
            const subscription = event.data?.object;
            if (subscription?.metadata?.kind === "linkedin") {
                const customerId = String(subscription.metadata.customer_id ?? "");
                const plan = String(subscription.metadata.plan ?? "");
                const store = linkedInStoreForCustomer(deps, customerId);
                if (store && planByCode(plan)) {
                    const status = event.type === "customer.subscription.deleted"
                        ? "canceled"
                        : subscription.status === "active"
                            ? "active"
                            : subscription.status === "past_due"
                                ? "past_due"
                                : "canceled";
                    store.setSubscription({
                        plan: plan,
                        status,
                        currentPeriodEnd: subscription.current_period_end
                            ? new Date(subscription.current_period_end * 1000).toISOString()
                            : null,
                        providerSubscriptionId: subscription.id ?? null,
                    });
                }
                sendJson(res, 200, { received: true });
                return;
            }
        }
        const paidEvent = event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded";
        if (paidEvent && session?.id && session.payment_status === "paid") {
            const customerId = String(session.metadata?.customer_id ?? "");
            const amount = Number(session.metadata?.amount_milli ?? 0);
            // When Stripe reports the charged total, it must match the credit we are about to grant.
            const totalMatches = session.amount_total === undefined || session.amount_total === null || Number(session.amount_total) * 10 === amount;
            const currencyMatches = !session.currency || session.currency.toLowerCase() === deps.billing.currency;
            if (!totalMatches || !currencyMatches) {
                deps.logger(`stripe webhook: session ${session.id} amount or currency mismatch; not credited`);
            }
            else if (deps.cloudAdmin.store.getCustomer(customerId) && Number.isInteger(amount) && amount > 0) {
                const credited = deps.cloudAdmin.ledger.recordTopup({
                    customerId,
                    amount,
                    currency: deps.pricing?.currency ?? "USD",
                    provider: "stripe",
                    reference: session.id,
                    note: "Stripe checkout",
                });
                if (!credited.paymentReplayed) {
                    const customer = deps.cloudAdmin.store.getCustomer(customerId);
                    if (customer) {
                        void maybeSendTopupReceiptEmail(deps.cloudAdmin.email, customer, amount, "stripe").catch(() => undefined);
                        if (deps.tenantManager) {
                            void afterCustomerTopupCredit(customer, deps.tenantManager, deps.cloudAdmin.ledger).catch(() => undefined);
                        }
                    }
                }
            }
        }
        sendJson(res, 200, { received: true });
        return;
    }
    // Public endpoints: the login screen and the health probe need them.
    if (segments[0] === "api") {
        if (method === "POST" && segments.length === 2 && segments[1] === "contact") {
            const body = asRecord(await readJsonBody(req, 64 * 1024));
            const name = String(body.name ?? "").trim();
            const email = String(body.email ?? "").trim();
            const message = String(body.message ?? "").trim();
            if (!name || !email || !message || name.length > 120 || email.length > 200 || message.length > 4000 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                throw new RelayError("Name, a valid email and a message are required.", "contact_invalid", undefined, 400);
            }
            if (!deps.contactFile)
                throw new RelayError("Contact requests are not configured.", "contact_unavailable", undefined, 503);
            await mkdir(path.dirname(deps.contactFile), { recursive: true });
            const record = { name, email, message, createdAt: new Date().toISOString(), ip: req.socket.remoteAddress ?? null };
            await appendFile(deps.contactFile, `${JSON.stringify(record)}\\n`, "utf8");
            const webhook = process.env.RELAY_CONTACT_WEBHOOK_URL?.trim();
            if (webhook) {
                void fetch(webhook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: `Relay contact request from ${name} <${email}>: ${message}` }), signal: AbortSignal.timeout(5000) })
                    .catch((error) => deps.logger(`contact webhook failed: ${errorMessage(error)}`));
            }
            const contactTo = parseEmailFrom(process.env.RELAY_CONTACT_EMAIL?.trim() ||
                process.env.RELAY_BREVO_SENDER?.trim() ||
                process.env.RELAY_EMAIL_FROM?.trim() ||
                "").email;
            if (contactTo && deps.cloudAdmin?.email?.apiKey) {
                const safe = (value) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char));
                void sendEmail(deps.cloudAdmin.email, {
                    to: contactTo,
                    subject: `Relay contact request from ${name}`,
                    text: `From: ${name} <${email}>\n\n${message}`,
                    html: `<p><strong>From:</strong> ${safe(name)} &lt;${safe(email)}&gt;</p><pre style="white-space:pre-wrap;font:inherit">${safe(message)}</pre>`,
                }).catch((error) => deps.logger(`contact email failed: ${errorMessage(error)}`));
            }
            sendJson(res, 201, { ok: true });
            return;
        }
        if (segments.length === 2 && segments[1] === "register" && method === "POST") {
            if (!deps.cloudAdmin)
                throw new RelayError("Registration is not available.", "registration_unavailable", undefined, 503);
            if (!openRegistrationEnabled())
                throw new RelayError("Registration is closed. Join the waitlist instead.", "registration_closed", undefined, 403);
            if (!deps.cloudAdmin.email?.apiKey || !deps.cloudAdmin.email.from) {
                throw new RelayError("Registration email is not configured.", "registration_email_unavailable", undefined, 503);
            }
            checkRegistrationRate(req);
            const body = asRecord(await readJsonBody(req, 32 * 1024));
            const name = String(body.name ?? "").trim();
            const email = String(body.email ?? "").trim().toLowerCase();
            const password = String(body.password ?? "");
            const confirmPassword = String(body.confirmPassword ?? "");
            if (!name)
                throw new RelayError("Your name is required.", "registration_name_required", undefined, 400);
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                throw new RelayError("A valid email is required.", "registration_email_invalid", undefined, 400);
            }
            if (password.length < 10) {
                throw new RelayError("Choose a password with at least 10 characters.", "registration_password_short", undefined, 400);
            }
            if (password !== confirmPassword) {
                throw new RelayError("Passwords do not match.", "registration_password_mismatch", undefined, 400);
            }
            const registrationLimit = (() => {
                const parsed = Number(process.env.RELAY_REGISTRATION_LIMIT ?? process.env.RELAY_WAITLIST_LIMIT ?? "25");
                return Number.isInteger(parsed) && parsed > 0 ? parsed : 25;
            })();
            if (deps.cloudAdmin.store.pendingRegistrationActiveCount() >= registrationLimit) {
                throw new RelayError("Registration is full for this batch. Join the waitlist.", "registration_full", undefined, 409);
            }
            const existing = deps.cloudAdmin.store.getPendingRegistrationByEmail(email);
            if (existing) {
                sendJson(res, 200, {
                    ok: true,
                    duplicate: true,
                    status: existing.status,
                    message: existing.status === "approved"
                        ? "This email already has an account. Sign in instead."
                        : "This email is already registered. Check your inbox or wait for approval.",
                });
                return;
            }
            const token = createInviteToken();
            const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
            const created = deps.cloudAdmin.store.createPendingRegistration({
                name,
                email,
                passwordHash: await hashCustomerPassword(password),
                verificationTokenHash: token.tokenHash,
                verificationExpiresAt: expiresAt,
            });
            if (created.duplicate) {
                sendJson(res, 200, { ok: true, duplicate: true, status: created.entry.status });
                return;
            }
            const publicBase = (process.env.RELAY_PUBLIC_URL?.trim() || "https://relay.duitpoket.fun").replace(/\/+$/, "");
            const verifyUrl = `${publicBase}/register/verify?token=${encodeURIComponent(token.token)}`;
            const sent = await sendEmail(deps.cloudAdmin.email, {
                ...registrationVerificationEmail({ name, verifyUrl }),
                to: email,
            });
            sendJson(res, 201, {
                ok: true,
                duplicate: false,
                status: "unverified",
                emailSent: sent.sent,
                ...(sent.sent ? {} : { emailError: sent.error ?? sent.skipped }),
            });
            return;
        }
        if (segments.length === 3 && segments[1] === "register" && segments[2] === "verify" && method === "POST") {
            if (!deps.cloudAdmin)
                throw new RelayError("Registration is not available.", "registration_unavailable", undefined, 503);
            const body = asRecord(await readJsonBody(req, 32 * 1024));
            const token = String(body.token ?? "").trim();
            if (!token)
                throw new RelayError("This verification link is invalid or expired.", "registration_token_invalid", undefined, 400);
            const verified = deps.cloudAdmin.store.verifyPendingRegistration(hashInviteToken(token));
            if (!verified)
                throw new RelayError("This verification link is invalid or expired.", "registration_token_invalid", undefined, 400);
            void notifyRegistrationApproval(deps.cloudAdmin.store, deps.cloudAdmin.email, verified.entry, process.env, (message) => deps.logger(message))
                .catch((error) => deps.logger(`registration notification: ${errorMessage(error)}`));
            sendJson(res, 200, { ok: true, status: verified.entry.status, message: "Email verified. Your registration is waiting for approval." });
            return;
        }
        if (segments.length === 4 && segments[1] === "register" && segments[2] === "approval" && segments[3] === "lookup" && method === "POST") {
            if (!deps.cloudAdmin)
                throw new RelayError("Registration is not available.", "registration_unavailable", undefined, 503);
            checkRegistrationRate(req);
            const body = asRecord(await readJsonBody(req, 16 * 1024));
            const claims = verifyRegistrationApprovalToken(String(body.token ?? "").trim());
            if (!claims)
                throw new RelayError("This approval link is invalid or expired.", "registration_approval_invalid", undefined, 400);
            const entry = deps.cloudAdmin.store.getPendingRegistration(claims.registrationId);
            if (!entry)
                throw new RelayError("This registration no longer exists.", "registration_not_found", undefined, 404);
            sendJson(res, 200, {
                ok: true,
                registrationId: entry.id,
                name: entry.name,
                email: entry.email,
                status: entry.status,
                createdAt: entry.createdAt,
                expiresAt: new Date(claims.expiresAt * 1000).toISOString(),
            });
            return;
        }
        if (segments.length === 3 && segments[1] === "register" && segments[2] === "approval" && method === "POST") {
            if (!deps.cloudAdmin)
                throw new RelayError("Registration is not available.", "registration_unavailable", undefined, 503);
            checkRegistrationRate(req);
            const body = asRecord(await readJsonBody(req, 16 * 1024));
            const claims = verifyRegistrationApprovalToken(String(body.token ?? "").trim());
            if (!claims)
                throw new RelayError("This approval link is invalid or expired.", "registration_approval_invalid", undefined, 400);
            const entry = deps.cloudAdmin.store.getPendingRegistration(claims.registrationId);
            if (!entry)
                throw new RelayError("This registration no longer exists.", "registration_not_found", undefined, 404);
            if (entry.status === "approved")
                throw new RelayError("This registration is already approved.", "registration_already_approved", undefined, 409);
            if (entry.status === "rejected")
                throw new RelayError("This registration was already rejected.", "registration_already_rejected", undefined, 409);
            if (entry.status !== "pending_approval")
                throw new RelayError("The user must verify their email before approval.", "registration_unverified", undefined, 409);
            const action = String(body.action ?? "").trim().toLowerCase();
            if (action === "reject") {
                const rejected = rejectRegistration(deps.cloudAdmin, entry.id);
                sendJson(res, 200, { ok: true, status: rejected.status, registrationId: rejected.id });
                return;
            }
            if (action !== "approve")
                throw new RelayError("Unknown approval action.", "registration_action_invalid", undefined, 400);
            const approved = await approveRegistration({ ...deps.cloudAdmin, tenants: deps.tenantManager }, entry.id);
            sendJson(res, 200, {
                ok: true,
                status: approved.entry.status,
                registrationId: approved.entry.id,
                customer: approved.customer,
                loginUrl: approved.loginUrl,
                emailSent: approved.emailSent,
                ...(approved.emailError ? { emailError: approved.emailError } : {}),
            });
            return;
        }
        if (segments.length === 3 && segments[1] === "register" && segments[2] === "status" && method === "GET") {
            if (!deps.cloudAdmin)
                throw new RelayError("Registration is not available.", "registration_unavailable", undefined, 503);
            const token = new URL(req.url ?? "/", "http://relay.local").searchParams.get("token") ?? "";
            if (!token)
                throw new RelayError("A registration token is required.", "registration_token_required", undefined, 400);
            const entry = deps.cloudAdmin.store.getPendingRegistrationByTokenHash(hashInviteToken(token));
            if (!entry)
                throw new RelayError("This registration link is invalid or expired.", "registration_token_invalid", undefined, 404);
            sendJson(res, 200, { ok: true, status: entry.status, name: entry.name, email: entry.email });
            return;
        }
        if (segments.length === 2 && segments[1] === "registration" && method === "GET") {
            sendJson(res, 200, { open: openRegistrationEnabled() });
            return;
        }
        if (segments.length === 2 && segments[1] === "waitlist") {
            if (!deps.cloudAdmin)
                throw new RelayError("Waitlist is not configured.", "waitlist_unavailable", undefined, 503);
            const limit = waitlistLimit();
            if (isGet) {
                const accepted = deps.cloudAdmin.store.waitlistAcceptedCount();
                sendJson(res, 200, {
                    open: accepted < limit,
                    acceptingRequests: true,
                    registrationOpen: openRegistrationEnabled(),
                    batch: accepted < limit ? "founding" : "next",
                    accepted,
                    limit,
                    remaining: Math.max(0, limit - accepted),
                    emailConfigured: Boolean(deps.cloudAdmin.email?.apiKey && deps.cloudAdmin.email.from),
                });
                return;
            }
            if (method !== "POST")
                throw new RelayError("Method not allowed.", "method_not_allowed", undefined, 405);
            const body = asRecord(await readJsonBody(req, 32 * 1024));
            const registration = String(body.source ?? "").trim().toLowerCase() === "register";
            if (registration && !openRegistrationEnabled()) {
                throw new RelayError("Registration is closed. Join the waitlist instead.", "registration_closed", undefined, 403);
            }
            if (registration)
                checkRegistrationRate(req);
            // Bots fill hidden fields; humans leave this empty.
            if (String(body.website ?? "").trim()) {
                sendJson(res, 201, { ok: true, position: 0, duplicate: false, status: "pending", batch: "founding", approvalRequired: registration });
                return;
            }
            const accepted = deps.cloudAdmin.store.waitlistAcceptedCount();
            const batch = accepted < limit ? "founding" : "next";
            const platforms = Array.isArray(body.platforms)
                ? body.platforms.map((item) => String(item)).filter(Boolean).join(", ")
                : String(body.platforms ?? "");
            const result = deps.cloudAdmin.store.createWaitlistEntry({
                name: String(body.name ?? ""),
                email: String(body.email ?? ""),
                phone: String(body.phone ?? ""),
                platforms,
                volume: String(body.volume ?? ""),
                useCase: String(body.use_case ?? body.useCase ?? ""),
            });
            if (!result.duplicate) {
                const pendingTotal = deps.cloudAdmin.store.waitlistStatusCounts().pending ?? 0;
                notifyWaitlistCreated(loadWaitlistWebhookConfig(process.env), buildWaitlistCreatedPayload(result.entry, pendingTotal), (message) => deps.logger(message));
            }
            const position = deps.cloudAdmin.store.waitlistPosition(result.entry.id);
            let status = result.entry.status;
            let autoApproved = false;
            let setupUrl;
            if (!result.duplicate
                && !registration
                && batch === "founding"
                && waitlistAutoApproveEnabled(process.env)
                && result.entry.status === "pending") {
                try {
                    const publicBase = (process.env.RELAY_PUBLIC_URL?.trim() || "https://relay.duitpoket.fun").replace(/\/+$/, "");
                    const mcpBase = process.env.RELAY_CLOUD_PUBLIC_MCP_URL?.trim() || "https://cloud-mcp.duitpoket.fun";
                    const invited = await approveWaitlistAndInvite(deps.cloudAdmin.store, deps.cloudAdmin.email, result.entry.id, {
                        waitlistLimit: limit,
                        publicBase,
                        mcpBase,
                    });
                    status = invited.entry.status;
                    setupUrl = invited.setupUrl;
                    autoApproved = true;
                }
                catch (error) {
                    deps.logger(`waitlist auto-approve failed for ${result.entry.id}: ${errorMessage(error)}`);
                }
            }
            const emailResult = result.duplicate
                ? { sent: false }
                : autoApproved
                    ? { sent: true }
                    : await sendEmail(deps.cloudAdmin.email, {
                        ...(registration
                            ? registrationConfirmationEmail({ name: result.entry.name })
                            : waitlistConfirmationEmail({ name: result.entry.name, position, batch })),
                        to: result.entry.email,
                    });
            sendJson(res, result.duplicate ? 200 : 201, {
                ok: true,
                position,
                duplicate: result.duplicate,
                status,
                batch,
                autoApproved,
                approvalRequired: registration,
                ...(setupUrl ? { setupUrl } : {}),
                emailSent: emailResult.sent,
            });
            return;
        }
        // Self-serve card top-up for Relay Cloud customers. Authenticated by the
        // customer's own API key (never stored by the page), credited by the webhook.
        if (segments.length === 3 && segments[1] === "billing" && segments[2] === "topup") {
            const ready = stripeReady(deps.billing) && Boolean(deps.cloudAdmin);
            if (isGet) {
                sendJson(res, 200, {
                    available: ready,
                    currency: "USD",
                    plans: Object.entries(TOPUP_PLANS).map(([id, plan]) => ({ id, amountMilli: plan.amountMilli, label: plan.label })),
                });
                return;
            }
            if (method !== "POST")
                throw new RelayError("Method not allowed.", "method_not_allowed", undefined, 405);
            if (!ready || !deps.billing || !deps.cloudAdmin) {
                throw new RelayError("Card payments are not configured yet.", "stripe_unavailable", undefined, 503);
            }
            const identity = authenticateApiKey(deps.cloudAdmin.store, req);
            const body = asRecord(await readJsonBody(req, 4 * 1024));
            const plan = topupPlan(body.plan);
            if (!plan)
                throw new RelayError("Choose the US$9.90 or US$49.90 top-up.", "stripe_plan_invalid", undefined, 400);
            let session;
            try {
                session = await createCheckoutSession(deps.billing, {
                    customerId: identity.customer.id,
                    amount: plan.amountMilli,
                    baseUrl: process.env.RELAY_PUBLIC_URL?.trim() || "https://relay.duitpoket.fun",
                    productName: plan.label,
                    plan: plan.id,
                });
            }
            catch (error) {
                deps.logger(`stripe checkout failed: ${errorMessage(error)}`);
                throw new RelayError("Could not start card checkout. Please try again shortly.", "stripe_checkout_failed", undefined, 502);
            }
            sendJson(res, 200, { id: session.id, url: session.url });
            return;
        }
        if (isGet && segments.length === 2 && segments[1] === "health") {
            sendJson(res, 200, {
                ok: true,
                status: "ok",
                name: "relay-web",
                version: "0.1.0",
                mock: deps.relay().isMockForced,
                payments: {
                    stripeConfigured: Boolean(deps.billing?.webhookSecret),
                    polarConfigured: Boolean(deps.polar?.accessToken && deps.polar?.productId),
                    polarSandbox: Boolean(deps.polar?.apiBase.includes("sandbox")),
                },
                emailConfigured: Boolean(deps.cloudAdmin?.email?.apiKey && deps.cloudAdmin.email.from),
                cloud: deps.cloudAdmin
                    ? (() => {
                        const pulseMs = Number(process.env.RELAY_CLOUD_TENANT_SCHEDULER_MS ?? "60000");
                        const pulse = tenantSchedulerPulseStatus("console");
                        return {
                            enabled: true,
                            tenantSchedulerPulseMs: pulseMs,
                            publicBaseConfigured: Boolean(process.env.RELAY_PUBLIC_URL?.trim() || process.env.RELAY_PUBLIC_BASE_URL?.trim()),
                            revenueGoalMyr: Number(process.env.RELAY_REVENUE_GOAL_MYR ?? "4000"),
                            lastTenantPulseAt: pulse?.at ?? null,
                            lastTenantPulseCount: pulse?.tenantCount ?? null,
                        };
                    })()
                    : { enabled: false },
                gitSha: process.env.RELAY_GIT_SHA?.trim() || null,
                uptimeSeconds: Math.round(process.uptime()),
                timestamp: new Date().toISOString(),
            });
            return;
        }
        if (isGet && segments.length === 2 && segments[1] === "pricing") {
            if (!deps.pricing) {
                throw new RelayError("Pricing is not configured", "pricing_unavailable", undefined, 503);
            }
            sendJson(res, 200, {
                currency: deps.pricing.currency,
                unit: deps.pricing.unit,
                freeAllowanceMilliUsd: deps.pricing.free_allowance_milli_usd ?? 0,
                freeAllowancePosts: deps.pricing.free_allowance_posts ?? 0,
                freeAllowanceUnits: deps.pricing.free_allowance_units ?? deps.pricing.free_allowance_posts ?? 0,
                freeExcludedPlatforms: deps.pricing.free_excluded_platforms ?? [],
                display: {
                    currency: deps.pricing.display_currency ?? "MYR",
                    usdMyrRate: deps.pricing.usd_myr_rate ?? null,
                    rateCheckedAt: deps.pricing.rate_checked_at ?? null,
                    note: "Billing is in US dollars. RM figures are estimates at the displayed rate.",
                },
                prices: deps.pricing.prices,
            });
            return;
        }
        if (method === "POST" && segments.length === 3 && segments[1] === "customer" && segments[2] === "login") {
            await handleCustomerLogin(req, res, deps);
            return;
        }
        if (method === "POST" && segments.length === 3 && segments[1] === "customer" && segments[2] === "accept-invite") {
            await handleAcceptCustomerInvite(req, res, deps);
            return;
        }
        if (isGet && segments.length === 3 && segments[1] === "customer" && segments[2] === "invite-preview") {
            await handleCustomerInvitePreview(res, url, deps);
            return;
        }
        if (method === "POST" && segments.length === 3 && segments[1] === "customer" && segments[2] === "forgot-password") {
            await handleCustomerForgotPassword(req, res, deps);
            return;
        }
        if (method === "POST" && segments.length === 3 && segments[1] === "customer" && segments[2] === "change-password") {
            await handleCustomerChangePassword(req, res, deps, requestSession);
            return;
        }
        if (method === "POST" && segments.length === 3 && segments[1] === "customer" && segments[2] === "logout") {
            await readJsonBody(req, MAX_JSON_BYTES).catch(() => undefined);
            sendJsonWithCookies(res, 200, { ok: true }, [
                deps.session.clearCookieHeader(),
                deps.customerAuth.clearCookieHeader(),
            ]);
            return;
        }
        if (method === "POST" && segments.length === 2 && segments[1] === "login") {
            await handleLogin(req, res, deps);
            return;
        }
        if (method === "POST" && segments.length === 2 && segments[1] === "logout") {
            await readJsonBody(req, MAX_JSON_BYTES).catch(() => undefined);
            sendJsonWithCookies(res, 200, { ok: true }, [
                deps.session.clearCookieHeader(),
                deps.customerAuth.clearCookieHeader(),
            ]);
            return;
        }
        if (isGet && segments.length === 2 && segments[1] === "session") {
            sendJson(res, 200, {
                protected: deps.session.enabled || deps.customerAuth.enabled,
                authenticated: requestSession !== null,
                role: requestSession?.kind ?? null,
                operatorEnabled: deps.session.enabled,
                customerEnabled: deps.customerAuth.enabled,
            });
            return;
        }
    }
    // Customer sign-in page.
    if (isGet && (pathname === "/login" || pathname === "/login.html")) {
        if (requestSession) {
            redirect(res, "/");
            return;
        }
        const served = await sendFile(req, res, path.join(deps.publicDir, "customer-login.html"), { html: true, headers: { "X-Robots-Tag": "noindex" } });
        if (!served)
            throw new RelayError("The customer login page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // Operator sign-in page.
    if (isGet && (pathname === "/admin" || pathname === "/admin/" || pathname === "/admin/login")) {
        if (requestSession?.kind === "operator") {
            redirect(res, "/cloud-admin");
            return;
        }
        const served = await sendFile(req, res, path.join(deps.publicDir, "login.html"), { html: true, headers: { "X-Robots-Tag": "noindex" } });
        if (!served)
            throw new RelayError("The operator login page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // Customer setup page (one-time invite token in the URL).
    if (isGet && (pathname === "/setup" || pathname === "/setup.html")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, "setup.html"), { html: true });
        if (!served)
            throw new RelayError("The account setup page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    if (isGet && (pathname === "/reset-password" || pathname === "/reset-password.html")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, "reset-password.html"), { html: true });
        if (!served)
            throw new RelayError("The password reset page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    if (isGet && (pathname === "/forgot-password" || pathname === "/forgot-password.html")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, "forgot-password.html"), { html: true });
        if (!served)
            throw new RelayError("The forgot-password page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // Public pricing page. It must work without a console session.
    if (isGet && (pathname === "/pricing" || pathname === "/pricing.html")) {
        let html;
        try {
            html = await readFile(path.join(deps.publicDir, "pricing.html"), "utf8");
        }
        catch {
            throw new RelayError("The pricing page is missing", "console_assets_missing", undefined, 500);
        }
        const seeded = JSON.stringify(deps.pricing ?? null).replace(/</g, "\\u003c");
        html = html.replace("__PRICE_DATA__", seeded);
        res.statusCode = 200;
        res.setHeader("content-type", "text/html; charset=utf-8");
        res.setHeader("content-length", Buffer.byteLength(html));
        res.end(html);
        return;
    }
    // Public connection guide. It must work without a console session.
    if (isGet && (pathname === "/connect" || pathname === "/connect.html")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, "connect.html"), { html: true });
        if (!served)
            throw new RelayError("The connection guide is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // Public Stripe return pages; no session required.
    if (isGet && (pathname === "/billing/success" || pathname === "/billing/success.html")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, "billing-success.html"), { html: true });
        if (!served)
            throw new RelayError("The billing return page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    if (isGet && (pathname === "/billing/cancel" || pathname === "/billing/cancel.html")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, "billing-cancel.html"), { html: true });
        if (!served)
            throw new RelayError("The billing return page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    if (isGet && (pathname === "/health" || pathname === "/health/")) {
        redirect(res, "/status");
        return;
    }
    // Public marketing, docs and policy pages. No console session needed.
    const publicPage = PUBLIC_PAGES[pathname];
    if (isGet && publicPage) {
        const served = await sendFile(req, res, path.join(deps.publicDir, publicPage), { html: true });
        if (!served)
            throw new RelayError("This page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // AEO discovery files. These must be served as real text/XML, not the SPA shell.
    if (isGet && (pathname === "/llms.txt" || pathname === "/sitemap.xml" || pathname === "/robots.txt")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, pathname.slice(1)), {
            cacheControl: "public, max-age=300",
        });
        if (!served)
            throw new RelayError("This discovery file is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // Operator approval page. The signed token lives in the URL fragment and is
    // read by approve-registration.js; no auth cookie is required.
    if (isGet && (pathname === "/approve-registration" || pathname === "/approve-registration.html")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, "approve-registration.html"), {
            html: true,
            headers: { "X-Robots-Tag": "noindex" },
        });
        if (!served)
            throw new RelayError("The approval page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // Temporary grant registration page; account is created only after operator approval.
    if (isGet && (pathname === "/register" || pathname === "/register.html" || pathname === "/register/verify")) {
        if (!openRegistrationEnabled()) {
            redirect(res, "/waitlist");
            return;
        }
        const served = await sendFile(req, res, path.join(deps.publicDir, "register.html"), { html: true, headers: { "X-Robots-Tag": "noindex" } });
        if (!served)
            throw new RelayError("The registration page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // Public waitlist page for the first 100 customers.
    if (isGet && (pathname === "/waitlist" || pathname === "/waitlist.html")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, "waitlist.html"), { html: true });
        if (!served)
            throw new RelayError("The waitlist page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // Public contact page for agency and access requests.
    if (isGet && (pathname === "/contact" || pathname === "/contact.html")) {
        const served = await sendFile(req, res, path.join(deps.publicDir, "contact.html"), { html: true });
        if (!served)
            throw new RelayError("The contact page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    // Uploaded media is public by design: Threads and TikTok fetch it from a
    // public URL (a tunnel pointed at this server), so it must not require a session.
    if (isGet && segments.length === 2 && segments[0] === "media") {
        await serveMedia(req, res, segments[1], deps);
        return;
    }
    // The Connector authenticates this lookup with a one-time scoped token, not
    // the console cookie. It must stay reachable before the console session gate.
    // REQ-003, REQ-030
    if (isGet && segments.length === 4 && segments[0] === "api" && segments[1] === "connect" && segments[2] === "session") {
        if (!deps.cloudAdmin) {
            throw new RelayError("Cloud connections are not configured yet.", "cloud_unavailable", undefined, 503);
        }
        await lookupConnectSession(req, res, segments[3], { store: deps.cloudAdmin.store });
        return;
    }
    // The Connector authenticates verification with the scoped session token.
    // REQ-016, REQ-030
    if (method === "POST" && segments.length === 3 && segments[0] === "api" && segments[1] === "connect" && segments[2] === "verify") {
        if (!deps.cloudAdmin) {
            throw new RelayError("Cloud connections are not configured yet.", "cloud_unavailable", undefined, 503);
        }
        const body = asRecord(await readJsonBody(req, 16 * 1024));
        const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
        if (!sessionId)
            throw new RelayError("sessionId is required.", "cloud_connect_session_required", undefined, 400);
        await verifyConnectSession(req, res, sessionId, {
            store: deps.cloudAdmin.store,
            mcpUrl: process.env.RELAY_CLOUD_MCP_URL?.trim() || publicMcpUrl(deps.relay()),
        });
        return;
    }
    // Everything else requires an operator or customer session.
    if ((deps.session.enabled || deps.customerAuth.enabled) && !requestSession) {
        // Visitors get the public landing page at /; signed-in users still get the console.
        if (isGet && (pathname === "/" || pathname === "/index.html")) {
            const served = await sendFile(req, res, path.join(deps.publicDir, "landing.html"), { html: true });
            if (!served)
                throw new RelayError("The landing page is missing", "console_assets_missing", undefined, 500);
            return;
        }
        if (isGet && isOwnerAdminPath(pathname)) {
            redirect(res, "/admin");
            return;
        }
        if (pathname.startsWith("/api/")) {
            throw new RelayError("Sign in to the Relay console first", "unauthorized", undefined, 401);
        }
        if (isGet) {
            const assetServed = await serveStatic(req, res, segments, deps.publicDir, false);
            if (assetServed)
                return;
        }
        redirect(res, pathname.startsWith("/admin") || isOwnerAdminPath(pathname) ? "/admin" : "/login");
        return;
    }
    if (isGet && (pathname === "/linkedin" || pathname === "/linkedin.html")) {
        if (!requestSession) {
            redirect(res, "/login");
            return;
        }
        const served = await sendFile(req, res, path.join(deps.publicDir, "linkedin.html"), { html: true });
        if (!served)
            throw new RelayError("The LinkedIn Studio page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    if (isGet && (pathname === "/geo" || pathname === "/geo.html")) {
        if (!requestSession) {
            redirect(res, "/login");
            return;
        }
        if (requestSession.kind !== "operator") {
            throw new RelayError("The AI Visibility Audit is operator-only.", "geo_forbidden", undefined, 403);
        }
        const served = await sendFile(req, res, path.join(deps.publicDir, "geo.html"), { html: true });
        if (!served)
            throw new RelayError("The GEO console page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    if (isGet && (pathname === "/" || pathname === "/index.html")) {
        if (requestSession && pathname === "/" && /^(1|true|yes)$/i.test(process.env.RELAY_LINKEDIN_FOCUS?.trim() ?? "")) {
            redirect(res, "/linkedin");
            return;
        }
        const served = await sendFile(req, res, path.join(deps.publicDir, "index.html"), { html: true });
        if (!served)
            throw new RelayError("The console UI is missing", "console_assets_missing", undefined, 500);
        return;
    }
    if (segments[0] === "api" && segments[1] === "geo") {
        if (!deps.geo)
            throw new RelayError("The GEO module is not available.", "geo_unavailable", undefined, 503);
        if (!requestSession)
            throw new RelayError("Sign in to the Relay console first", "unauthorized", undefined, 401);
        if (requestSession.kind !== "operator") {
            throw new RelayError("The AI Visibility Audit is operator-only.", "geo_forbidden", undefined, 403);
        }
        const geoUrl = new URL(req.url ?? "/", "http://relay.local");
        await handleGeoApi(req, res, method, segments, geoUrl, deps.geo);
        return;
    }
    if (segments[0] === "api") {
        const relay = requestSession ? await relayForSession(requestSession, deps) : null;
        if (!relay)
            throw new RelayError("Sign in to the Relay console first", "unauthorized", undefined, 401);
        await handleApi(req, res, method, segments, url, deps, requestSession, relay);
        return;
    }
    if (isGet && isOwnerAdminPath(pathname)) {
        if (requestSession?.kind !== "operator") {
            redirect(res, "/");
            return;
        }
        const served = await sendFile(req, res, path.join(deps.publicDir, "cloud-admin.html"), { html: true, headers: { "X-Robots-Tag": "noindex" } });
        if (!served)
            throw new RelayError("The owner admin page is missing", "console_assets_missing", undefined, 500);
        return;
    }
    if (isGet) {
        const served = await serveStatic(req, res, segments, deps.publicDir, true);
        if (served)
            return;
    }
    throw new RelayError("Not found", "not_found", undefined, 404);
}
function publicMcpUrl(relay) {
    return relay.consoleUrl.includes("//relay.")
        ? "https://cloud-mcp.duitpoket.fun/mcp"
        : "https://cloud-mcp.duitpoket.fun/mcp";
}
function cloudMcpEndpoint() {
    return process.env.RELAY_CLOUD_MCP_URL?.trim() || "https://cloud-mcp.duitpoket.fun/mcp";
}
function mcpCustomerForSession(session, deps) {
    if (!deps.cloudAdmin)
        return null;
    if (session.kind === "customer")
        return session.customer;
    if (session.kind === "operator")
        return deps.cloudAdmin.store.ensureOwnerCustomer("Owner");
    return null;
}
function mcpConnectionStatus(store, customerId) {
    const links = store.listConnectTokens(customerId).filter((token) => token.status === "active" && token.label === "Connect AI tab");
    const state = store.getCustomerMcp(customerId);
    return {
        verifiedAt: state?.verifiedAt ?? null,
        dismissedAt: state?.dismissedAt ?? null,
        lastCheckedAt: state?.lastCheckedAt ?? null,
        activeLinks: links.length,
        lastCreatedAt: links.length ? links[links.length - 1].createdAt : null,
    };
}
async function handleApi(req, res, method, segments, url, deps, session, relay) {
    const operator = session.kind === "operator";
    const billingCustomerId = operator
        ? deps.cloudAdmin?.store.ensureOwnerCustomer("Owner").id
        : session.customer.id;
    if (segments[1] === "linkedin") {
        if (!deps.linkedin) {
            throw new RelayError("LinkedIn Studio is not available.", "linkedin_unavailable", undefined, 503);
        }
        await handleLinkedInApi(req, res, method, segments, {
            relay,
            session,
            billing: deps.billing,
            customerId: billingCustomerId ?? "local-owner",
            publicBase: process.env.RELAY_PUBLIC_URL?.trim() || "https://relay.duitpoket.fun",
            linkedin: deps.linkedin,
        });
        return;
    }
    // REQ-001, REQ-022, REQ-023
    if (segments[1] === "connect" && segments[2] === "clients" && segments.length === 3) {
        if (method !== "GET")
            throw new RelayError("Method not allowed.", "method_not_allowed", undefined, 405);
        sendJson(res, 200, { clients: CLIENT_MATRIX, mcpUrl: publicMcpUrl(relay) });
        return;
    }
    // REQ-009 to REQ-015
    if (segments[1] === "connect" && segments[2] === "artifact" && segments.length === 4) {
        if (method !== "GET")
            throw new RelayError("Method not allowed.", "method_not_allowed", undefined, 405);
        const clientId = decodeURIComponent(segments[3] ?? "");
        try {
            sendJson(res, 200, generateArtifact({ clientId, mcpUrl: publicMcpUrl(relay) }));
        }
        catch (error) {
            throw new RelayError(errorMessage(error), "connect_artifact_unavailable", undefined, 404);
        }
        return;
    }
    // REQ-017: console-authenticated read of the Connector's stored result.
    if (segments[1] === "connect" && segments[2] === "status" && segments.length === 4) {
        if (method !== "GET")
            throw new RelayError("Method not allowed.", "method_not_allowed", undefined, 405);
        if (!deps.cloudAdmin)
            throw new RelayError("Cloud connections are not configured yet.", "cloud_unavailable", undefined, 503);
        sendJson(res, 200, { results: deps.cloudAdmin.store.listConnectVerifications(decodeURIComponent(segments[3] ?? "")) });
        return;
    }
    // REQ-002
    if (segments[1] === "connect" && segments[2] === "session" && segments.length === 3) {
        if (method !== "POST")
            throw new RelayError("Method not allowed.", "method_not_allowed", undefined, 405);
        if (!deps.cloudAdmin) {
            throw new RelayError("Cloud connections are not configured yet.", "cloud_unavailable", undefined, 503);
        }
        await createConnectSession(req, res, { store: deps.cloudAdmin.store });
        return;
    }
    if (segments[1] === "billing" && segments[2] === "stripe-checkout") {
        if (method !== "POST")
            throw new RelayError("Method not allowed.", "method_not_allowed", undefined, 405);
        if (!deps.billing?.webhookSecret || !deps.cloudAdmin) {
            throw new RelayError("Card payments are not configured yet.", "stripe_unavailable", undefined, 503);
        }
        const body = asRecord(await readJsonBody(req, 16 * 1024));
        const amount = Number(body.amount);
        if (!Number.isInteger(amount) || amount < 100 || amount > 50_000) {
            throw new RelayError("Top-ups must be between $1.00 and $500.00.", "stripe_amount_invalid", undefined, 400);
        }
        if (!billingCustomerId)
            throw new RelayError("Cloud billing is not configured.", "cloud_unavailable", undefined, 503);
        const session = await createCheckoutSession(deps.billing, {
            customerId: billingCustomerId,
            amount: amount * 10,
            baseUrl: process.env.RELAY_PUBLIC_URL?.trim() || "https://relay.duitpoket.fun",
        });
        sendJson(res, 200, { id: session.id, url: session.url });
        return;
    }
    if (segments[1] === "billing" && segments[2] === "polar-checkout") {
        if (method !== "POST")
            throw new RelayError("Method not allowed.", "method_not_allowed", undefined, 405);
        if (!deps.polar || !deps.cloudAdmin) {
            throw new RelayError("Polar payments are not configured yet.", "polar_unavailable", undefined, 503);
        }
        const body = asRecord(await readJsonBody(req, 16 * 1024));
        const amount = Number(body.amount);
        const productId = deps.polar.products[String(amount)];
        if (!Number.isInteger(amount) || !productId) {
            throw new RelayError("Choose an available top-up amount.", "polar_amount_invalid", undefined, 400);
        }
        if (!billingCustomerId)
            throw new RelayError("Cloud billing is not configured.", "cloud_unavailable", undefined, 503);
        const session = await createPolarCheckout(deps.polar, {
            customerId: billingCustomerId,
            productId,
            amountMilli: amount * 10,
        });
        sendJson(res, 200, { id: session.id, url: session.url });
        return;
    }
    if (segments[1] === "cloud" && segments[2] === "me" && segments.length === 3 && method === "GET") {
        if (!deps.cloudAdmin || !billingCustomerId)
            throw new RelayError("Cloud billing is not configured.", "cloud_unavailable", undefined, 503);
        const balance = deps.cloudAdmin.ledger.balanceWithHold(billingCustomerId);
        const baseFreeLimit = deps.pricing?.free_allowance_milli_usd ?? 0;
        const billingCustomer = deps.cloudAdmin.store.getCustomer(billingCustomerId);
        const freeLimit = billingCustomer
            ? effectiveFreeLimit(deps.cloudAdmin.ledger, billingCustomer, baseFreeLimit)
            : baseFreeLimit;
        const freeRemaining = freeLimit > 0 ? deps.cloudAdmin.ledger.freeRemaining(billingCustomerId, freeLimit) : 0;
        sendJson(res, 200, {
            customer: { id: billingCustomerId, owner: Boolean(billingCustomer?.owner) },
            balance,
            freeCredit: freeLimit > 0 ? { limit: freeLimit, remaining: freeRemaining, currency: "USD", owner: Boolean(billingCustomer?.owner) } : null,
            totalAvailable: balance.available + freeRemaining,
        });
        return;
    }
    if (segments[1] === "cloud" && segments[2] === "billing" && segments.length === 3 && method === "GET") {
        if (!deps.cloudAdmin || !billingCustomerId)
            throw new RelayError("Cloud billing is not configured.", "cloud_unavailable", undefined, 503);
        const customer = deps.cloudAdmin.store.getCustomer(billingCustomerId);
        if (!customer)
            throw new RelayError("Customer not found.", "cloud_customer_not_found", undefined, 404);
        const baseFreeLimit = deps.pricing?.free_allowance_milli_usd ?? 0;
        const freeLimit = effectiveFreeLimit(deps.cloudAdmin.ledger, customer, baseFreeLimit);
        const freeCredit = freeLimit > 0
            ? { limit: freeLimit, remaining: deps.cloudAdmin.ledger.freeRemaining(customer.id, freeLimit), currency: "USD" }
            : null;
        const balance = deps.cloudAdmin.ledger.balanceWithHold(customer.id);
        sendJson(res, 200, {
            customer: { id: customer.id, displayName: customer.displayName },
            balance,
            freeCredit,
            totalAvailable: balance.available + (freeCredit?.remaining ?? 0),
            payments: deps.cloudAdmin.ledger.listPayments(customer.id, 20),
            providers: { stripe: Boolean(deps.billing), polar: Boolean(deps.polar) },
            polarAmounts: Object.keys(deps.polar?.products ?? {}).map(Number).sort((a, b) => a - b),
            stripeAmounts: deps.billing?.webhookSecret ? [990, 2490, 4990] : [],
        });
        return;
    }
    if (segments[1] === "cloud" && segments[2] === "profile") {
        if (!deps.cloudAdmin)
            throw new RelayError("Cloud profile is not configured.", "cloud_unavailable", undefined, 503);
        const owner = operator
            ? deps.cloudAdmin.store.ensureOwnerCustomer("Relay Cloud")
            : session.customer;
        const profilePayload = () => {
            const current = deps.cloudAdmin.store.getCustomer(owner.id) ?? owner;
            return {
                customer: {
                    id: current.id,
                    displayName: current.displayName,
                    email: current.email,
                    phone: current.phone,
                },
                keys: deps.cloudAdmin.store.listApiKeys(current.id)
                    .filter((key) => key.status === "active")
                    .map((key) => ({ id: key.id, prefix: key.prefix, label: key.label, createdAt: key.createdAt, lastUsedAt: key.lastUsedAt })),
            };
        };
        if (method === "GET" && segments.length === 3) {
            sendJson(res, 200, profilePayload());
            return;
        }
        if (method === "POST" && segments.length === 3) {
            const body = asRecord(await readJsonBody(req, 16 * 1024));
            const email = typeof body.email === "string" ? body.email.trim() : "";
            const phone = typeof body.phone === "string" ? body.phone.trim() : "";
            if (!email || !phone) {
                throw new RelayError("Add your email and phone before saving the profile.", "cloud_profile_incomplete", undefined, 400);
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                throw new RelayError("Enter a valid email address.", "cloud_email_invalid", undefined, 400);
            }
            if (phone.replace(/\D/g, "").length < 6) {
                throw new RelayError("Enter a valid phone number.", "cloud_phone_invalid", undefined, 400);
            }
            deps.cloudAdmin.store.updateCustomerProfile(owner.id, { email, phone });
            sendJson(res, 200, profilePayload());
            return;
        }
        if (method === "POST" && segments.length === 4 && segments[3] === "api-key") {
            const current = deps.cloudAdmin.store.getCustomer(owner.id);
            if (!current?.email || !current.phone) {
                throw new RelayError("Add your email and phone in Profile & API key, then save, before generating an API key.", "cloud_profile_incomplete", undefined, 400);
            }
            const created = deps.cloudAdmin.store.createApiKey(owner.id, "Console profile");
            sendJson(res, 201, {
                ...profilePayload(),
                key: created.key,
                prefix: created.prefix,
                keyId: created.id,
            });
            return;
        }
        throw new RelayError("Not found", "not_found", undefined, 404);
    }
    if (segments[1] === "cloud" && segments[2] === "admin") {
        requireOperator(session);
        await handleCloudAdmin(req, res, segments, url, deps.cloudAdmin
            ? { ...deps.cloudAdmin, tenants: deps.tenantManager }
            : deps.cloudAdmin);
        return;
    }
    const resource = segments[1] ?? "";
    if (method === "POST" && segments.length === 3 && resource === "posts" && segments[2] === "edit") {
        requireOperator(session);
        const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
        const platform = requirePlatform(typeof body.platform === "string" ? body.platform : undefined);
        const postId = typeof body.postId === "string" ? body.postId.trim() : "";
        const text = typeof body.text === "string" ? body.text : "";
        if (!postId)
            throw new RelayError("A post id is required.", "post_id_required", undefined, 400);
        sendJson(res, 200, { outcome: await relay.editPublishedPost(platform, postId, text) });
        return;
    }
    if (method === "POST" && segments.length === 3 && resource === "posts" && segments[2] === "delete") {
        requireOperator(session);
        const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
        const platform = requirePlatform(typeof body.platform === "string" ? body.platform : undefined);
        const postId = typeof body.postId === "string" ? body.postId.trim() : "";
        if (!postId)
            throw new RelayError("A post id is required.", "post_id_required", undefined, 400);
        sendJson(res, 200, { outcome: await relay.deletePublishedPost(platform, postId) });
        return;
    }
    if (segments.length === 2) {
        if (method === "GET" && resource === "state") {
            // Polling clients use ?light=1: queue/accounts/settings only, no 50-post
            // history payload. Full state is still loaded on first paint and after
            // actions, while the 20s poll stays small.
            const light = url.searchParams.get("light") === "1";
            const [settings, accounts, queue, history, credentials, scheduler] = await Promise.all([
                relay.getSettings(),
                relay.accounts(),
                relay.listQueue(),
                light ? Promise.resolve([]) : relay.history(50),
                Promise.resolve(relay.credentialInfos()),
                relay.schedulerStatus(),
            ]);
            if (!light) {
                settleConsoleBilling(history, deps.cloudAdmin, deps.pricing, session.kind === "customer" ? session.customer.id : undefined);
            }
            sendJson(res, 200, {
                role: session.kind,
                settings: {
                    ...settings,
                    passwordProtected: deps.session.enabled,
                    linkedinPageEnabled: process.env.RELAY_LINKEDIN_PAGE === "1",
                    ...(operator ? {} : { dataDir: "" }),
                },
                accounts,
                queue,
                ...(light ? {} : { history: historyWithCost(history, deps.pricing) }),
                credentials,
                scheduler,
                limits: relay.platformLimits(),
                mcp: (() => {
                    if (!deps.cloudAdmin)
                        return null;
                    const mcpCustomer = mcpCustomerForSession(session, deps);
                    return mcpCustomer ? mcpConnectionStatus(deps.cloudAdmin.store, mcpCustomer.id) : null;
                })(),
            });
            return;
        }
        if (method === "GET" && resource === "limits") {
            sendJson(res, 200, { limits: relay.platformLimits() });
            return;
        }
        if (method === "GET" && resource === "queue") {
            sendJson(res, 200, { queue: await relay.listQueue() });
            return;
        }
        if (method === "GET" && resource === "analytics") {
            const raw = url.searchParams.get("days");
            const days = raw !== null && /^\d+$/.test(raw) ? Number(raw) : 30;
            const refresh = /^(1|true|yes)$/i.test(url.searchParams.get("refresh") ?? "");
            sendJson(res, 200, await relay.getAnalytics(days, refresh));
            return;
        }
        if (method === "POST" && resource === "analytics" && segments[2] === "refresh") {
            sendJson(res, 200, await relay.getAnalytics(30, true));
            return;
        }
        if (method === "GET" && resource === "history") {
            const raw = url.searchParams.get("limit");
            const limit = raw !== null && /^\d+$/.test(raw) ? Number(raw) : 50;
            const records = await relay.history(limit);
            settleConsoleBilling(records, deps.cloudAdmin, deps.pricing, session.kind === "customer" ? session.customer.id : undefined);
            sendJson(res, 200, { history: historyWithCost(records, deps.pricing) });
            return;
        }
        if (method === "POST" && resource === "posts") {
            await handleCreatePost(req, res, relay, deps, session);
            return;
        }
        if (method === "POST" && resource === "retry") {
            const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
            const result = await relay.retryFailed({
                ...(typeof body.recordId === "string" ? { recordId: body.recordId } : {}),
                ...(typeof body.jobId === "string" ? { jobId: body.jobId } : {}),
            });
            if (!result.scheduled && result.recordId) {
                settleConsoleBilling(await relay.history(5), deps.cloudAdmin, deps.pricing, session.kind === "customer" ? session.customer.id : undefined);
            }
            sendJson(res, 200, result);
            return;
        }
        if (method === "POST" && resource === "validate") {
            const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
            const draftValue = Object.prototype.hasOwnProperty.call(body, "draft") ? body.draft : body;
            const report = await relay.validate(relay.parseDraftFromJson(draftValue));
            sendJson(res, 200, report);
            return;
        }
        if (method === "POST" && resource === "preview") {
            const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
            const draftValue = Object.prototype.hasOwnProperty.call(body, "draft") ? body.draft : body;
            const preview = await relay.preview(relay.parseDraftFromJson(draftValue));
            sendJson(res, 200, preview);
            return;
        }
        if (method === "POST" && resource === "media") {
            await handleMediaUpload(req, res, relay);
            return;
        }
    }
    if (resource === "mcp" && segments[2] === "connection") {
        if (!deps.cloudAdmin) {
            throw new RelayError("Connect AI is available to Relay Cloud accounts.", "mcp_cloud_unavailable", undefined, 503);
        }
        const mcpCustomer = mcpCustomerForSession(session, deps);
        if (!mcpCustomer) {
            throw new RelayError("Connect AI is available to signed-in Relay accounts.", "mcp_account_only", undefined, 403);
        }
        const store = deps.cloudAdmin.store;
        if (method === "GET") {
            sendJson(res, 200, mcpConnectionStatus(store, mcpCustomer.id));
            return;
        }
        if (method === "POST" && segments.length === 4 && segments[3] === "verify") {
            const body = asRecord(await readJsonBody(req, 8 * 1024));
            const rawToken = typeof body.token === "string" ? body.token.trim() : "";
            if (!rawToken)
                throw new RelayError("A connection token is required.", "mcp_token_required", undefined, 400);
            let identity;
            try {
                identity = store.resolveConnectToken(rawToken);
            }
            catch {
                throw new RelayError("That connection link is no longer valid. Create a new one.", "mcp_token_invalid", undefined, 401);
            }
            if (identity.customer.id !== mcpCustomer.id) {
                throw new RelayError("That connection link belongs to another account.", "mcp_token_wrong_customer", undefined, 403);
            }
            const endpoint = cloudMcpEndpoint();
            const url = new URL(endpoint);
            url.searchParams.set("token", rawToken);
            try {
                const result = await verifyMcp(url.toString(), rawToken);
                store.markCustomerMcpVerified(mcpCustomer.id);
                let testRun;
                if (body.testRun === true) {
                    try {
                        const probe = await probeMcpTool(url.toString(), rawToken);
                        testRun = { ok: true, accountCount: probe.accountCount, summary: probe.summary };
                    }
                    catch (error) {
                        testRun = { ok: false, error: errorMessage(error).slice(0, 300) };
                    }
                }
                sendJson(res, 200, {
                    ok: true,
                    toolCount: result.toolCount,
                    protocolVersion: result.protocolVersion,
                    ...(testRun ? { testRun } : {}),
                });
            }
            catch (error) {
                store.touchCustomerMcpChecked(mcpCustomer.id);
                sendJson(res, 200, {
                    ok: false,
                    error: errorMessage(error).slice(0, 300),
                });
            }
            return;
        }
        if (method === "POST" && segments.length === 4 && segments[3] === "dismiss") {
            store.markCustomerMcpDismissed(mcpCustomer.id);
            sendJson(res, 200, { ok: true });
            return;
        }
        if (method === "POST" && segments.length === 3) {
            for (const token of store.listConnectTokens(mcpCustomer.id)) {
                if (token.status === "active" && token.label === "Connect AI tab") {
                    store.revokeConnectToken(token.id);
                }
            }
            const created = store.createConnectToken(mcpCustomer.id, "Connect AI tab");
            const mcpBase = cloudMcpEndpoint().replace(/\/+$/, "").replace(/\/mcp$/, "");
            const url = `${mcpBase}/mcp?token=${encodeURIComponent(created.token)}`;
            const publicBase = (process.env.RELAY_PUBLIC_URL?.trim() || "https://relay.duitpoket.fun").replace(/\/+$/, "");
            sendJson(res, 201, {
                id: created.id,
                prefix: created.prefix,
                url,
                guideUrl: `${publicBase}/connect?token=${encodeURIComponent(created.token)}`,
                createdAt: created.createdAt,
            });
            return;
        }
        throw new RelayError("Method not allowed.", "method_not_allowed", undefined, 405);
    }
    // Authenticated MCP connection details. The token is never served without a
    // valid console session, and the page asks before revealing it.
    if (segments.length === 3 && resource === "mcp" && segments[2] === "token" && method === "GET") {
        const tokenFile = path.join(relay.dataDir, "mcp-http-token");
        let token = "";
        try {
            token = (await readFile(tokenFile, "utf8")).trim();
        }
        catch {
            throw new RelayError("MCP HTTP token is not available. Start the Relay MCP HTTP service first.", "mcp_token_missing", undefined, 404);
        }
        if (!token)
            throw new RelayError("MCP HTTP token is empty.", "mcp_token_missing", undefined, 404);
        const mcpUrl = relay.consoleUrl.includes("//relay.")
            ? "https://cloud-mcp.duitpoket.fun/mcp"
            : "https://cloud-mcp.duitpoket.fun/mcp";
        sendJson(res, 200, { token, url: mcpUrl });
        return;
    }
    // Local Threads auto-reply log: posted replies, flagged comments and windows.
    if (segments.length === 4 &&
        resource === "threads" &&
        segments[2] === "autoreply" &&
        segments[3] === "log" &&
        method === "GET") {
        sendJson(res, 200, await relay.threadsAutoReplyLog());
        return;
    }
    // Settings flag for the local auto-reply feature.
    if (segments.length === 3 && resource === "threads" && segments[2] === "autoreply" && method === "POST") {
        const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
        if (typeof body.enabled !== "boolean") {
            throw new RelayError("enabled must be a boolean.", "threads_autoreply_enabled_invalid", undefined, 400);
        }
        const enabled = await relay.setThreadsAutoReplyEnabled(body.enabled);
        sendJson(res, 200, { ok: true, enabled });
        return;
    }
    // Save or clear the DeepSeek API key. Encrypted at rest. Cloud customers may save their own BYO key.
    if (segments.length === 3 && resource === "settings" && segments[2] === "deepseek" && method === "POST") {
        const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
        const key = typeof body.apiKey === "string" ? body.apiKey : null;
        if (key !== null && key.trim().length < 10) {
            throw new RelayError("Enter a valid DeepSeek API key.", "deepseek_api_key_invalid", undefined, 400);
        }
        const configured = await relay.setDeepSeekApiKey(key);
        let autoReplyEnabled = false;
        if (configured && session.kind === "customer" && deps.cloudAdmin) {
            const result = await maybeAutoEnableThreadsAutoReply(session.customer, relay, deps.cloudAdmin.ledger);
            autoReplyEnabled = result.enabled;
        }
        sendJson(res, 200, { ok: true, configured, threadsAutoReplyEnabled: autoReplyEnabled || relay.isThreadsAutoReplyEnabled() });
        return;
    }
    // Live DeepSeek key check. Never returns the key.
    if (segments.length === 4 && resource === "settings" && segments[2] === "deepseek" && segments[3] === "test" && method === "POST") {
        sendJson(res, 200, await relay.testDeepSeekKey());
        return;
    }
    // READ-ONLY Threads comments endpoint. It never posts replies or publishes.
    if (segments.length === 3 && resource === "threads" && segments[2] === "comments" && method === "GET") {
        const rawLimit = url.searchParams.get("limit_posts");
        const limitPosts = rawLimit === null ? 10 : Number(rawLimit);
        if (!Number.isInteger(limitPosts) || limitPosts < 1 || limitPosts > 50) {
            throw new RelayError("limit_posts must be an integer from 1 to 50.", "limit_posts_invalid", undefined, 400);
        }
        sendJson(res, 200, await relay.readThreadsComments(limitPosts));
        return;
    }
    // EXPLICIT-ONLY Threads reply endpoint. A reply is posted only when this
    // route is called with a comment id and text; no scheduler or automatic path
    // ever invokes it.
    if (segments.length === 3 && resource === "threads" && segments[2] === "reply" && method === "POST") {
        const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
        const commentId = typeof body.comment_id === "string" ? body.comment_id.trim() : "";
        if (!commentId) {
            throw new RelayError("comment_id is required: pass the id of the Threads comment to reply to.", "threads_reply_comment_id_invalid", undefined, 400);
        }
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (!text) {
            throw new RelayError("text is required and must not be empty.", "threads_reply_text_required", undefined, 400);
        }
        const length = Array.from(text).length;
        if (length > 500) {
            throw new RelayError(`Threads replies allow at most 500 characters; this reply has ${length}.`, "threads_reply_text_too_long", { maxLength: 500, length }, 400);
        }
        const result = await relay.replyToThreadsComment(commentId, text);
        sendJson(res, 200, {
            id: result.id,
            ...(result.permalink ? { permalink: result.permalink } : {}),
        });
        return;
    }
    if (segments.length === 3 && resource === "connect" && method === "POST") {
        const platform = requirePlatform(segments[2]);
        const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
        const redirectBase = typeof body.redirectBase === "string" && body.redirectBase.trim() ? body.redirectBase.trim() : undefined;
        const label = typeof body.label === "string" && body.label.trim() ? body.label.trim() : undefined;
        const requestedId = typeof body.accountId === "string" && body.accountId.trim() ? body.accountId.trim() : undefined;
        const actor = platform === "linkedin" && body.actor === "organization" ? "organization" : undefined;
        if (actor === "organization" && process.env.RELAY_LINKEDIN_PAGE !== "1") {
            throw new RelayError("LinkedIn Page posting is waiting for LinkedIn Community Management API approval. The page connect will be enabled after LinkedIn authorizes the organization scopes.", "linkedin_page_not_enabled", undefined, 403);
        }
        const accounts = await relay.accounts();
        if (actor === "organization") {
            if (accounts.some((account) => account.platform === "linkedin" && account.actorType === "organization")) {
                throw new RelayError("A LinkedIn Page is already connected. Disconnect it before connecting another Page.", "linkedin_page_already_connected", undefined, 409);
            }
        }
        else {
            assertAccountCanConnect(accounts, platform, requestedId);
        }
        const accountId = requestedId;
        if (platform === "telegram") {
            const token = typeof body.token === "string"
                ? body.token.trim()
                : typeof body.botToken === "string"
                    ? body.botToken.trim()
                    : "";
            const channel = typeof body.channel === "string"
                ? body.channel.trim()
                : typeof body.channelId === "string"
                    ? body.channelId.trim()
                    : "";
            if (!token) {
                throw new RelayError("Paste the bot token from BotFather.", "telegram_token_required", undefined, 400);
            }
            if (!channel) {
                throw new RelayError("Enter the channel @username or numeric -100… id.", "telegram_channel_required", undefined, 400);
            }
            const account = await relay.connectWithToken("telegram", token, channel, {
                ...(label ? { label } : {}),
                ...(accountId ? { accountId } : {}),
            });
            sendJson(res, 200, { mode: "connected", account });
            return;
        }
        if (platform === "facebook") {
            const pageId = typeof body.pageId === "string"
                ? body.pageId.trim()
                : typeof body.page_id === "string"
                    ? body.page_id.trim()
                    : "";
            const pageToken = typeof body.pageToken === "string"
                ? body.pageToken.trim()
                : typeof body.page_token === "string"
                    ? body.page_token.trim()
                    : "";
            if (pageToken || pageId) {
                if (!pageToken) {
                    throw new RelayError("Paste the Facebook Page access token.", "connect_page_token_missing", undefined, 400);
                }
                if (!pageId) {
                    throw new RelayError("Enter the Facebook Page ID.", "connect_page_id_missing", undefined, 400);
                }
                const account = await relay.connectWithPageToken("facebook", pageToken, pageId, {
                    ...(label ? { label } : {}),
                    ...(accountId ? { accountId } : {}),
                });
                sendJson(res, 200, { mode: "connected", account });
                return;
            }
        }
        if (platform === "brevo" && typeof body.apiKey === "string" && body.apiKey.trim()) {
            const account = await relay.connectWithApiKey("brevo", body.apiKey.trim(), {
                ...(label ? { label } : {}),
                ...(accountId ? { accountId } : {}),
            });
            sendJson(res, 200, { mode: "connected", account });
            return;
        }
        const result = await relay.beginConnect(platform, {
            ...(redirectBase ? { redirectBase } : {}),
            ...(label ? { label } : {}),
            ...(accountId ? { accountId } : {}),
            ...(actor ? { actor } : {}),
        });
        if (result.mode === "redirect") {
            recordConnectEvent(deps, req, {
                customerId: session.kind === "customer" ? session.customer.id : null,
                platform,
                stage: "start",
            });
            // Keep a cloud-side mapping so a mobile browser that loses its customer
            // cookie during an app switch can still finish this state safely.
            if (session.kind === "customer" && deps.cloudAdmin) {
                try {
                    deps.cloudAdmin.store.saveOauthState(result.state, session.customer.id, platform);
                }
                catch {
                    // The tenant-side state remains authoritative.
                }
            }
        }
        sendJson(res, 200, result);
        return;
    }
    if (segments.length === 3 && resource === "disconnect" && method === "POST") {
        const platform = requirePlatform(segments[2]);
        const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES).catch(() => ({})));
        const accountId = typeof body.accountId === "string" && body.accountId.trim() ? body.accountId.trim() : undefined;
        const removed = await relay.disconnect(platform, accountId);
        sendJson(res, 200, { ok: true, removed });
        return;
    }
    if (segments.length === 4 && resource === "queue" && segments[3] === "cancel" && method === "POST") {
        const id = segments[2];
        await readJsonBody(req, MAX_JSON_BYTES).catch(() => undefined);
        const jobs = await relay.listQueue();
        if (!jobs.some((job) => job.id === id)) {
            throw new RelayError("No queued job with that id", "job_not_found", undefined, 404);
        }
        const canceled = await relay.cancelJob(id);
        sendJson(res, 200, { ok: true, canceled });
        return;
    }
    if (segments.length === 3 && resource === "credentials" && method === "PUT") {
        requireOperator(session);
        const platform = requirePlatform(segments[2]);
        const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
        const clientId = typeof body.clientId === "string" ? body.clientId.trim() : "";
        const clientSecret = typeof body.clientSecret === "string" ? body.clientSecret.trim() : "";
        if (platform === "brevo") {
            await relay.saveCredentials(platform, { clientId: clientId || "api-key", clientSecret });
            void relay.ensureBrevoEmailAutomation().catch(() => undefined);
        }
        else {
            await relay.saveCredentials(platform, { clientId, clientSecret });
        }
        sendJson(res, 200, { ok: true, credentials: relay.credentialInfos() });
        return;
    }
    if (segments.length === 3 && resource === "credentials" && method === "DELETE") {
        requireOperator(session);
        const platform = requirePlatform(segments[2]);
        await readJsonBody(req, MAX_JSON_BYTES).catch(() => undefined);
        await relay.removeCredentials(platform);
        sendJson(res, 200, { ok: true, credentials: relay.credentialInfos() });
        return;
    }
    if (resource === "email") {
        if (segments.length === 3 && segments[2] === "workspace" && method === "GET") {
            const store = emailAudienceFor(relay);
            const [library, jobs, sender] = await Promise.all([
                relay.listEmailLibrary(),
                relay.listEmailScheduledJobs(),
                relay.emailSenderStatus(),
            ]);
            const scheduledIds = new Set(jobs
                .map((job) => job.draft.options?.brevo?.emailLibraryId)
                .filter((id) => typeof id === "string" && id.length > 0));
            const drafts = library.filter((entry) => !scheduledIds.has(entry.id));
            const latest = store.latestImport();
            sendJson(res, 200, {
                audience: {
                    count: store.count(),
                    brevoListId: latest && typeof latest.brevo_list_id === "number" ? latest.brevo_list_id : null,
                    brevoConnected: sender.connected,
                    lastImportAt: latest && typeof latest.completed_at === "string" ? latest.completed_at : null,
                    lastImported: latest && typeof latest.imported === "number" ? latest.imported : 0,
                },
                drafts,
                plans: jobs.map((job) => ({
                    id: job.id,
                    status: job.status,
                    scheduleAt: job.scheduleAt,
                    subject: job.draft.options?.brevo?.brevoSubject ?? job.draft.text ?? "Email",
                    audienceCount: store.count(),
                })),
                sender,
                program: await relay.getEmailProgram(),
            });
            return;
        }
        if (segments.length === 4 && segments[2] === "audience" && segments[3] === "upload" && method === "POST") {
            await handleEmailAudienceUpload(req, res, relay, "file");
            return;
        }
        if (segments.length === 4 && segments[2] === "audience" && segments[3] === "paste" && method === "POST") {
            await handleEmailAudienceUpload(req, res, relay, "paste");
            return;
        }
        if (segments.length === 4 && segments[2] === "audience" && segments[3] === "contacts" && method === "GET") {
            const store = emailAudienceFor(relay);
            sendJson(res, 200, { contacts: store.listContacts(url.searchParams.get("q") ?? "", Number(url.searchParams.get("limit") ?? "50")) });
            return;
        }
        if (segments.length === 3 && segments[2] === "program" && method === "GET") {
            sendJson(res, 200, await relay.getEmailProgram());
            return;
        }
        if (segments.length === 3 && segments[2] === "library" && method === "GET") {
            sendJson(res, 200, { library: await relay.listEmailLibrary() });
            return;
        }
        if (segments.length === 3 && segments[2] === "library" && method === "POST") {
            const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
            const entry = await relay.saveEmailLibraryEntry({
                kind: typeof body.kind === "string" ? body.kind : "broadcast",
                subject: String(body.subject ?? ""),
                htmlContent: String(body.htmlContent ?? body.html ?? ""),
                previewText: typeof body.previewText === "string" ? body.previewText : undefined,
                brevoMode: body.brevoMode === "campaign" ? "campaign" : "transactional",
                sender: body.sender && typeof body.sender === "object"
                    ? body.sender
                    : defaultEmailSender(),
                recipients: body.recipients && typeof body.recipients === "object" ? body.recipients : undefined,
                scheduleAt: typeof body.scheduleAt === "string" ? body.scheduleAt : undefined,
                tags: Array.isArray(body.tags) ? body.tags.filter((tag) => typeof tag === "string") : undefined,
            });
            sendJson(res, 200, { entry });
            return;
        }
        if (segments.length === 4 && segments[2] === "library" && method === "PATCH") {
            const id = decodeURIComponent(segments[3] ?? "");
            const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
            const entry = await relay.saveEmailLibraryEntry({
                kind: typeof body.kind === "string" ? body.kind : "broadcast",
                subject: String(body.subject ?? ""),
                htmlContent: String(body.htmlContent ?? body.html ?? ""),
                previewText: typeof body.previewText === "string" ? body.previewText : undefined,
                brevoMode: body.brevoMode === "campaign" ? "campaign" : "transactional",
                sender: body.sender && typeof body.sender === "object"
                    ? body.sender
                    : undefined,
                recipients: body.recipients && typeof body.recipients === "object" ? body.recipients : undefined,
                scheduleAt: typeof body.scheduleAt === "string" ? body.scheduleAt : undefined,
                tags: Array.isArray(body.tags) ? body.tags.filter((tag) => typeof tag === "string") : undefined,
            }, id);
            sendJson(res, 200, { entry });
            return;
        }
        if (segments.length === 4 && segments[2] === "library" && method === "DELETE") {
            const id = decodeURIComponent(segments[3] ?? "");
            const removed = await relay.removeEmailLibraryEntry(id);
            sendJson(res, 200, { ok: removed });
            return;
        }
        if (segments.length === 5 && segments[2] === "library" && segments[4] === "schedule" && method === "POST") {
            const id = decodeURIComponent(segments[3] ?? "");
            const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
            const scheduleAt = typeof body.scheduleAt === "string" ? body.scheduleAt : undefined;
            const result = await relay.scheduleEmailFromLibrary(id, scheduleAt);
            if (session.kind === "customer" && deps.cloudAdmin) {
                settleConsoleBilling(await relay.history(5), deps.cloudAdmin, deps.pricing, session.customer.id);
            }
            sendJson(res, result.scheduled ? 202 : 200, result);
            return;
        }
        if (segments.length === 3 && segments[2] === "scheduled" && method === "GET") {
            sendJson(res, 200, { queue: await relay.listEmailScheduledJobs() });
            return;
        }
        if (segments.length === 4 && segments[2] === "automation" && segments[3] === "log" && method === "GET") {
            const limit = Number(url.searchParams.get("limit") ?? "100");
            sendJson(res, 200, await relay.emailAutomationLog(Number.isFinite(limit) ? limit : 100));
            return;
        }
        if (segments.length === 4 && segments[2] === "brevo" && segments[3] === "lists" && method === "GET") {
            sendJson(res, 200, { lists: await relay.listBrevoEmailLists() });
            return;
        }
    }
    throw new RelayError("Not found", "not_found", undefined, 404);
}
async function handleCreatePost(req, res, relay, deps, session) {
    const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
    const draftValue = Object.prototype.hasOwnProperty.call(body, "draft") ? body.draft : body;
    const draft = relay.parseDraftFromJson(draftValue);
    if (draft.platforms.includes("linkedin")) {
        const service = deps.linkedin?.forDataDir(relay.dataDir);
        const entitlement = service?.getEntitlement();
        const hasDocument = (draft.media ?? []).some((item) => item.kind === "document")
            || (draft.thread ?? []).some((part) => (part.media ?? []).some((item) => item.kind === "document"));
        if (hasDocument && !entitlement?.canUseDocument) {
            throw new RelayError("LinkedIn document carousels require a Pro or Agency Studio plan.", "linkedin_plan_required", undefined, 402);
        }
        if (entitlement?.active && entitlement.postsUsed >= entitlement.postsLimit) {
            throw new RelayError(`The ${entitlement.plan?.name ?? "LinkedIn"} plan includes ${entitlement.postsLimit} posts this month. Upgrade or use prepaid credit for another LinkedIn post.`, "linkedin_plan_limit", undefined, 402);
        }
    }
    const force = body.force === true;
    const result = await relay.createPost(draft, { force });
    if (draft.platforms.includes("linkedin")) {
        const service = deps.linkedin?.forDataDir(relay.dataDir);
        const postId = result.jobId ?? result.recordId;
        if (service && postId)
            service.recordPost(postId, "text", draft.text ?? "");
    }
    if (!result.scheduled && result.recordId) {
        settleConsoleBilling(await relay.history(5), deps.cloudAdmin, deps.pricing, session.kind === "customer" ? session.customer.id : undefined);
    }
    // Validation failures are a domain outcome, not a transport error: the client
    // renders `report.issues` and `results` directly. Only malformed JSON is a 400.
    sendJson(res, 200, result);
}
async function handleEmailAudienceUpload(req, res, relay, mode) {
    const store = emailAudienceFor(relay);
    const limits = DEFAULT_EMAIL_AUDIENCE_LIMITS;
    let filename = mode === "paste" ? "Pasted emails" : "upload";
    let importId = "";
    try {
        let parsed;
        if (mode === "file") {
            const headerName = req.headers["x-filename"];
            filename = path.basename(typeof headerName === "string" && headerName.trim() ? headerName.trim() : "upload").slice(0, 200);
            const buffer = await readRawBody(req, MAX_EMAIL_AUDIENCE_BYTES);
            if (!buffer.length)
                throw new RelayError("Choose a file to upload.", "email_audience_file_required", undefined, 400);
            importId = store.startImport("csv", filename);
            const result = await parseEmailAudienceFile(buffer, filename, limits);
            parsed = { ...result, kind: result.kind };
        }
        else {
            const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
            const text = typeof body.text === "string" ? body.text : "";
            if (!text.trim())
                throw new RelayError("Paste some email addresses first.", "email_audience_text_required", undefined, 400);
            importId = store.startImport("paste", filename);
            parsed = { ...parseEmailAudiencePaste(text, limits), kind: "paste" };
        }
        if (store.count() + parsed.contacts.length > limits.maxContacts) {
            throw new RelayError(`This workspace can hold up to ${limits.maxContacts.toLocaleString()} contacts.`, "email_audience_contact_limit", undefined, 413);
        }
        if (!parsed.contacts.length) {
            throw new RelayError("No email addresses were found in that file.", "email_audience_no_emails", undefined, 422);
        }
        const result = store.completeImport({
            id: importId,
            totalRows: parsed.totalRows,
            contacts: parsed.contacts,
            invalid: 0,
            brevoListId: null,
        });
        const allEmails = store.contactsForBrevo();
        const sync = await relay.syncEmailAudience(`Relay audience ${new Date().toISOString().slice(0, 10)}`, allEmails);
        if (sync.listId)
            store.setImportBrevoList(importId, sync.listId);
        sendJson(res, 200, {
            ok: true,
            importId,
            imported: result.imported,
            duplicates: result.duplicates,
            invalid: 0,
            totalRows: parsed.totalRows,
            contacts: store.count(),
            brevoListId: sync.listId,
            warning: sync.error,
        });
    }
    catch (error) {
        if (importId) {
            store.failImport(importId, error instanceof RelayError ? error.code : "email_audience_failed", errorMessage(error));
        }
        throw error;
    }
}
async function handleMediaUpload(req, res, relay) {
    const body = asRecord(await readJsonBody(req, MAX_MEDIA_JSON_BYTES));
    const filename = typeof body.filename === "string" ? body.filename.trim() : "";
    const encoded = typeof body.dataBase64 === "string" ? body.dataBase64 : "";
    if (!filename)
        throw new RelayError("A filename is required", "filename_required", undefined, 400);
    if (!encoded)
        throw new RelayError("File data (dataBase64) is required", "file_data_required", undefined, 400);
    const cleaned = encoded.replace(/^data:[^;,]+;base64,/i, "").replace(/\s+/g, "");
    if (cleaned.length === 0)
        throw new RelayError("File data is empty", "file_empty", undefined, 400);
    if (cleaned.length % 4 === 1)
        throw new RelayError("File data is not valid base64", "file_invalid", undefined, 400);
    const buffer = Buffer.from(cleaned, "base64");
    if (buffer.length === 0)
        throw new RelayError("File data is empty", "file_empty", undefined, 400);
    if (buffer.length > MAX_MEDIA_BYTES) {
        throw new RelayError(`Uploads are limited to ${Math.round(MAX_MEDIA_BYTES / (1024 * 1024))} MB in the console`, "file_too_large", undefined, 413);
    }
    const baseName = path.basename(filename).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.\-]+/, "");
    const extension = path.extname(baseName).toLowerCase();
    const kind = MEDIA_KINDS_BY_EXTENSION[extension];
    if (!kind) {
        throw new RelayError(`Unsupported media type "${extension || "(none)"}". Use JPG, PNG, WebP, PDF, MP4, MOV or WebM.`, "media_type_unsupported", undefined, 400);
    }
    const stem = path.basename(baseName, extension).slice(0, 60) || "upload";
    const name = `${Date.now().toString(36)}-${randomBytes(5).toString("hex")}-${stem}${extension}`;
    const filePath = path.join(path.resolve(relay.mediaDir), name);
    await mkdir(relay.mediaDir, { recursive: true });
    await writeFile(filePath, buffer, { flag: "wx" });
    // Store a public copy in R2 when configured. The local file remains the
    // fallback for development and for a failed upload.
    let publicUrl = `/media/${encodeURIComponent(name)}`;
    const r2 = r2MediaConfig();
    if (r2) {
        try {
            publicUrl = await uploadR2Media(r2, name, buffer, contentTypeFor(filePath));
        }
        catch (error) {
            console.error(`[relay] R2 media upload failed for ${name}: ${errorMessage(error)}`);
        }
    }
    sendJson(res, 200, {
        path: filePath,
        url: publicUrl,
        filename: name,
        name,
        kind,
        size: buffer.length,
        mimeType: contentTypeFor(filePath),
    });
}
function clientKey(req) {
    return req.socket.remoteAddress?.trim() || "unknown";
}
async function verifyTurnstile(req, token) {
    const secret = process.env.RELAY_TURNSTILE_SECRET_KEY?.trim();
    if (!secret)
        return;
    if (!token.trim()) {
        throw new RelayError("Complete the verification challenge.", "turnstile_required", undefined, 400);
    }
    const form = new URLSearchParams({
        secret,
        response: token,
        remoteip: clientKey(req),
    });
    let result;
    try {
        const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: form,
        });
        result = await response.json();
    }
    catch {
        throw new RelayError("Verification is temporarily unavailable. Try again.", "turnstile_unavailable", undefined, 503);
    }
    if (asRecord(result).success !== true) {
        throw new RelayError("Verification failed. Try again.", "turnstile_failed", undefined, 403);
    }
}
async function handleCustomerLogin(req, res, deps) {
    if (!deps.customerAuth.enabled || !deps.cloudAdmin) {
        throw new RelayError("Customer sign-in is not enabled.", "customer_auth_unavailable", undefined, 503);
    }
    const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
    await verifyTurnstile(req, String(body.turnstileToken ?? ""));
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const throttleKey = `customer:${clientKey(req)}:${email}`;
    loginThrottle.check(throttleKey);
    const record = email ? deps.cloudAdmin.store.getCustomerAuthByEmail(email) : null;
    const valid = record && record.customer.status === "active" && !record.customer.owner && record.passwordHash
        ? await verifyCustomerPassword(password, record.passwordHash)
        : false;
    if (!record || !valid) {
        throw new RelayError("Email or password is incorrect.", "invalid_credentials", undefined, 401);
    }
    loginThrottle.clear(throttleKey);
    sendJsonWithCookies(res, 200, { ok: true, role: "customer" }, [
        deps.customerAuth.cookieHeader({ customerId: record.customer.id, sessionVersion: record.sessionVersion }),
        deps.session.clearCookieHeader(),
    ]);
}
async function handleAcceptCustomerInvite(req, res, deps) {
    if (!deps.customerAuth.enabled || !deps.cloudAdmin) {
        throw new RelayError("Customer sign-in is not enabled.", "customer_auth_unavailable", undefined, 503);
    }
    const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
    const token = String(body.token ?? "").trim();
    const password = String(body.password ?? "");
    if (!token || password.length < 10) {
        throw new RelayError("Choose a password with at least 10 characters.", "password_invalid", undefined, 400);
    }
    const peek = deps.cloudAdmin.store.peekCustomerInvite(hashInviteToken(token));
    if (!peek) {
        throw new RelayError("This link is invalid or has expired.", "invite_invalid", undefined, 400);
    }
    const record = deps.cloudAdmin.store.consumeCustomerInvite(hashInviteToken(token));
    if (!record || record.customer.status !== "active" || record.customer.owner) {
        throw new RelayError("This link is invalid or has expired.", "invite_invalid", undefined, 400);
    }
    const updated = deps.cloudAdmin.store.setCustomerPassword(record.customer.id, await hashCustomerPassword(password));
    if (peek.invite.purpose === "setup" && deps.tenantManager) {
        const publicBase = (process.env.RELAY_PUBLIC_URL?.trim() || "https://relay.duitpoket.fun").replace(/\/+$/, "");
        void bootstrapCustomerAfterSetup(record.customer, deps.tenantManager, deps.cloudAdmin.store, deps.cloudAdmin.email, {
            publicBase,
            sendWelcome: Boolean(record.customer.email),
        }).catch((error) => deps.logger(`post-setup bootstrap: ${errorMessage(error)}`));
    }
    sendJsonWithCookies(res, 200, { ok: true, role: "customer", purpose: peek.invite.purpose }, [
        deps.customerAuth.cookieHeader({ customerId: updated.customer.id, sessionVersion: updated.sessionVersion }),
        deps.session.clearCookieHeader(),
    ]);
}
async function handleCustomerInvitePreview(res, url, deps) {
    if (!deps.customerAuth.enabled || !deps.cloudAdmin) {
        throw new RelayError("Customer sign-in is not enabled.", "customer_auth_unavailable", undefined, 503);
    }
    const token = String(url.searchParams.get("token") ?? "").trim();
    if (!token)
        throw new RelayError("This link is missing its token.", "invite_token_missing", undefined, 400);
    const peek = deps.cloudAdmin.store.peekCustomerInvite(hashInviteToken(token));
    if (!peek)
        throw new RelayError("This link is invalid or has expired.", "invite_invalid", undefined, 400);
    sendJson(res, 200, { ok: true, purpose: peek.invite.purpose });
}
async function handleCustomerForgotPassword(req, res, deps) {
    if (!deps.customerAuth.enabled || !deps.cloudAdmin) {
        throw new RelayError("Customer sign-in is not enabled.", "customer_auth_unavailable", undefined, 503);
    }
    const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
    await verifyTurnstile(req, String(body.turnstileToken ?? ""));
    const email = String(body.email ?? "").trim().toLowerCase();
    const throttleKey = `forgot:${clientKey(req)}:${email}`;
    try {
        loginThrottle.check(throttleKey);
    }
    catch {
        throw new RelayError("Too many attempts. Try again later.", "login_rate_limited", undefined, 429);
    }
    const record = email ? deps.cloudAdmin.store.getCustomerAuthByEmail(email) : null;
    if (record && record.customer.status === "active" && !record.customer.owner && record.passwordHash && record.customer.email) {
        await issueCustomerInvite(deps.cloudAdmin.store, deps.cloudAdmin.email, {
            customer: record.customer,
            purpose: "reset",
            publicBase: process.env.RELAY_PUBLIC_URL?.trim() || "https://relay.duitpoket.fun",
        });
    }
    sendJson(res, 200, {
        ok: true,
        message: "If that email is on file, we sent a password reset link.",
    });
}
async function handleCustomerChangePassword(req, res, deps, session) {
    if (!deps.customerAuth.enabled || !deps.cloudAdmin) {
        throw new RelayError("Customer sign-in is not enabled.", "customer_auth_unavailable", undefined, 503);
    }
    if (session?.kind !== "customer") {
        throw new RelayError("Sign in to change your password.", "auth_required", undefined, 401);
    }
    const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
    const currentPassword = String(body.currentPassword ?? "");
    const newPassword = String(body.newPassword ?? "");
    if (newPassword.length < 10) {
        throw new RelayError("Choose a new password with at least 10 characters.", "password_invalid", undefined, 400);
    }
    const record = deps.cloudAdmin.store.getCustomerAuthById(session.customer.id);
    if (!record || record.customer.owner || !record.passwordHash) {
        throw new RelayError("Password change is not available for this account.", "password_change_unavailable", undefined, 409);
    }
    const valid = await verifyCustomerPassword(currentPassword, record.passwordHash);
    if (!valid) {
        throw new RelayError("Current password is incorrect.", "invalid_credentials", undefined, 401);
    }
    const updated = deps.cloudAdmin.store.setCustomerPassword(record.customer.id, await hashCustomerPassword(newPassword));
    sendJsonWithCookies(res, 200, { ok: true }, [deps.customerAuth.cookieHeader({ customerId: updated.customer.id, sessionVersion: updated.sessionVersion })]);
}
async function handleLogin(req, res, deps) {
    const body = asRecord(await readJsonBody(req, MAX_JSON_BYTES));
    await verifyTurnstile(req, String(body.turnstileToken ?? ""));
    if (!deps.session.enabled) {
        sendJsonWithCookies(res, 200, { ok: true, protected: false, authenticated: true, role: "operator" }, [
            deps.customerAuth.clearCookieHeader(),
        ]);
        return;
    }
    if (!deps.session.verifyPassword(body.password)) {
        throw new RelayError("Incorrect password", "invalid_password", undefined, 401);
    }
    sendJsonWithCookies(res, 200, { ok: true, protected: true, authenticated: true, role: "operator" }, [
        deps.session.cookieHeader(),
        deps.customerAuth.clearCookieHeader(),
    ]);
}
async function handleAuthCallback(req, res, platformSegment, url, deps, relay, options = {}) {
    const logAuth = async (message) => {
        try {
            await mkdir(relay.dataDir, { recursive: true });
            await appendFile(path.join(relay.dataDir, "auth-debug.log"), `${new Date().toISOString()} ${message}\n`);
        }
        catch {
            // Debug logging must never break the callback.
        }
    };
    const loginBase = options.loginReturn ? "/login" : "/";
    let platform;
    try {
        platform = requirePlatform(platformSegment);
    }
    catch {
        redirect(res, `${loginBase}?error=unknown_platform`);
        return;
    }
    const state = url.searchParams.get("state");
    const providerError = url.searchParams.get("error");
    if (providerError) {
        const description = url.searchParams.get("error_description") ?? providerError;
        await logAuth(`provider_error platform=${platform} code=${providerError.slice(0, 80)} description=${description.slice(0, 500)}`);
        const mapped = state && deps.cloudAdmin ? (() => {
            try {
                return deps.cloudAdmin.store.consumeOauthState(state);
            }
            catch {
                return null;
            }
        })() : null;
        recordConnectEvent(deps, req, {
            customerId: mapped?.customerId ?? null,
            platform,
            stage: "callback_error",
            errorCode: `provider:${providerError}`.slice(0, 120),
        });
        const param = options.loginReturn ? "oauth_error" : "error";
        redirect(res, `${loginBase}?${param}=${encodeURIComponent(description)}`);
        return;
    }
    const code = url.searchParams.get("code");
    if (!code || !state) {
        await logAuth(`missing_code_or_state platform=${platform} code=${Boolean(code)} state=${Boolean(state)}`);
        const mapped = state && deps.cloudAdmin ? (() => {
            try {
                return deps.cloudAdmin.store.consumeOauthState(state);
            }
            catch {
                return null;
            }
        })() : null;
        recordConnectEvent(deps, req, {
            customerId: mapped?.customerId ?? null,
            platform,
            stage: "callback_error",
            errorCode: "oauth_missing_code_state",
        });
        const param = options.loginReturn ? "oauth_error" : "error";
        redirect(res, `${loginBase}?${param}=${encodeURIComponent("The provider did not return a code and state. Start the sign-in again.")}`);
        return;
    }
    try {
        await logAuth(`start platform=${platform} code=${Boolean(code)} state=${state.slice(0, 6)}`);
        await relay.completeConnect(platform, { code, state });
        await logAuth(`success platform=${platform}`);
        recordConnectEvent(deps, req, { platform, stage: "callback_success" });
        if (deps.cloudAdmin) {
            try {
                deps.cloudAdmin.store.deleteOauthState(state);
            }
            catch { /* best effort */ }
        }
        redirect(res, options.loginReturn ? `/login?connected=${encodeURIComponent(platform)}` : `/?connected=${encodeURIComponent(platform)}`);
    }
    catch (error) {
        await logAuth(`error platform=${platform} message=${errorMessage(error)} stack=${error?.stack ?? ""}`);
        const failureCode = error instanceof RelayError ? error.code : "oauth_callback_failed";
        const mapped = state && deps.cloudAdmin ? (() => {
            try {
                return deps.cloudAdmin.store.consumeOauthState(state);
            }
            catch {
                return null;
            }
        })() : null;
        recordConnectEvent(deps, req, {
            customerId: mapped?.customerId ?? null,
            platform,
            stage: "callback_error",
            errorCode: `callback:${failureCode}`.slice(0, 120),
        });
        if (deps.cloudAdmin) {
            try {
                deps.cloudAdmin.store.deleteOauthState(state);
            }
            catch { /* best effort */ }
        }
        const param = options.loginReturn ? "oauth_error" : "error";
        redirect(res, `${loginBase}?${param}=${encodeURIComponent(errorMessage(error))}`);
    }
}
async function serveMedia(req, res, name, deps) {
    const mediaDir = path.resolve(deps.relay().mediaDir);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/.test(name) || name.includes("..") || !PUBLIC_MEDIA_EXTENSIONS.has(path.extname(name).toLowerCase())) {
        throw new RelayError("Media not found", "media_not_found", undefined, 404);
    }
    const filePath = path.join(mediaDir, name);
    if (!filePath.startsWith(mediaDir + path.sep)) {
        throw new RelayError("Media not found", "media_not_found", undefined, 404);
    }
    const served = await sendFile(req, res, filePath, { cacheControl: "public, max-age=3600" });
    if (!served)
        throw new RelayError("Media not found", "media_not_found", undefined, 404);
}
async function serveStatic(req, res, segments, publicDir, allowHtml) {
    if (segments.length === 0)
        return false;
    const filePath = resolveWithin(publicDir, segments);
    if (!filePath)
        return false;
    const extension = path.extname(filePath).toLowerCase();
    if (!STATIC_EXTENSIONS.has(extension))
        return false;
    if (!allowHtml && extension === ".html")
        return false;
    const fileName = path.basename(filePath);
    const loginScript = fileName === "login.js" || fileName === "customer-login.js";
    // Console assets are not content-hashed, so they must revalidate: an
    // "immutable" year-long cache kept serving an old app.js after a deploy and
    // the new UI (e.g. the Email tab) silently did nothing.
    const revalidates = loginScript || fileName === "app.js" || fileName === "styles.css" || fileName === "cloud-admin.js";
    // Versioned static assets can be cached at the CDN and in the browser.
    // Login/console scripts revalidate so a deploy is picked up on the next load.
    // HTML stays no-store.
    return sendFile(req, res, filePath, {
        html: extension === ".html",
        cacheControl: extension === ".html"
            ? "no-store"
            : revalidates
                ? "no-cache"
                : "public, max-age=31536000, immutable",
    });
}
function normalizeDisplayHost(host) {
    if (host === "" || host === "0.0.0.0" || host === "::" || host === "::0")
        return "127.0.0.1";
    if (host.includes(":") && !host.startsWith("["))
        return `[${host}]`;
    return host;
}
/**
 * Brevo campaigns require an explicit sender. The email library UI only asks
 * for list IDs, so default the sender to RELAY_EMAIL_FROM (which must be a
 * verified sender in Brevo).
 */
function defaultEmailSender() {
    const from = (process.env.RELAY_BREVO_SENDER?.trim() || process.env.RELAY_EMAIL_FROM?.trim()) ?? "";
    if (!from)
        return undefined;
    const parsed = parseEmailFrom(from);
    return parsed.email ? parsed : undefined;
}
/**
 * Starts the Relay console. The returned `close` stops the HTTP listener, the
 * scheduler and the Relay service (scheduler lock included).
 */
export async function startServer(options = {}) {
    const env = options.env ?? process.env;
    const config = readConfig(env);
    const host = options.host ?? config.host;
    const requestedPort = options.port ?? config.port;
    const dataDirOption = options.dataDir ?? config.dataDir;
    const forceMock = options.forceMock ?? config.forceMock;
    const password = options.password !== undefined ? options.password : config.password;
    const logger = options.logger ?? ((message) => console.log(`[relay] ${message}`));
    const publicDir = options.publicDir ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");
    const session = new SessionManager(password);
    const accessSso = options.accessSso !== undefined ? options.accessSso : createAccessSso(env, logger);
    const secureCookies = /^https:/i.test(env.RELAY_PUBLIC_URL?.trim() ?? "") || env.NODE_ENV === "production";
    const customerAuth = new CustomerAuth(env.RELAY_CUSTOMER_SESSION_SECRET, { secure: secureCookies });
    if (!customerAuth.enabled)
        logger("customer auth disabled: RELAY_CUSTOMER_SESSION_SECRET missing or shorter than 32 chars");
    const billing = loadStripeConfig(env);
    const polar = loadPolarConfig(env);
    let cloudAdmin = null;
    let pricing = null;
    try {
        pricing = PriceTable.load(defaultPricePath(env)).list();
    }
    catch (error) {
        logger(`pricing page disabled: ${errorMessage(error)}`);
    }
    try {
        cloudAdmin = openCloudAdmin(env);
    }
    catch (error) {
        logger(`cloud admin disabled: ${errorMessage(error)}`);
    }
    let relay = null;
    let geoRuntime = null;
    let linkedinRuntime = null;
    let tenantManager;
    let tenantSchedulerTimer;
    try {
        geoRuntime = new GeoRuntime({
            dataDir: path.resolve(dataDirOption),
            env,
            logger: (message) => logger(message),
        });
        geoRuntime.start();
    }
    catch (error) {
        logger(`GEO module disabled: ${errorMessage(error)}`);
        geoRuntime = null;
    }
    try {
        linkedinRuntime = new LinkedInRuntime();
    }
    catch (error) {
        logger(`LinkedIn Studio disabled: ${errorMessage(error)}`);
        linkedinRuntime = null;
    }
    if (cloudAdmin) {
        tenantManager = new TenantManager({
            store: cloudAdmin.store,
            config: cloudAdmin.config,
            env,
            forceMock,
            consoleUrl: options.consoleUrl ?? config.consoleUrl ?? env.RELAY_CONSOLE_URL?.trim() ?? "https://relay.duitpoket.fun",
            logger,
            credentials: () => relay?.credentialValues() ?? {},
        });
    }
    const server = createServer(createHandler({
        session,
        accessSso,
        customerAuth,
        tenantManager,
        logger,
        publicDir,
        cloudAdmin: cloudAdmin ?? undefined,
        geo: geoRuntime ?? undefined,
        linkedin: linkedinRuntime ?? undefined,
        pricing,
        contactFile: path.join(path.resolve(dataDirOption), "contact-requests.ndjson"),
        billing: billing ?? undefined,
        polar: polar ?? undefined,
        relay: () => {
            if (!relay)
                throw new RelayError("The console is still starting", "not_ready", undefined, 503);
            return relay;
        },
    }));
    await new Promise((resolve, reject) => {
        const onError = (error) => {
            server.off("listening", onListening);
            reject(error);
        };
        const onListening = () => {
            server.off("error", onError);
            resolve();
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(requestedPort, host);
    });
    const address = server.address();
    const actualPort = address && typeof address === "object" ? address.port : requestedPort;
    const url = `http://${normalizeDisplayHost(host)}:${actualPort}`;
    const closeHttp = () => new Promise((resolve, reject) => {
        server.close((error) => {
            if (error && error.code !== "ERR_SERVER_NOT_RUNNING")
                reject(error);
            else
                resolve();
        });
        server.closeIdleConnections?.();
        const timer = setTimeout(() => server.closeAllConnections?.(), 250);
        timer.unref?.();
    });
    let closePromise = null;
    const close = () => {
        if (!closePromise) {
            closePromise = (async () => {
                await closeHttp();
                if (relay) {
                    const active = relay;
                    relay = null;
                    await active.stopScheduler();
                    await active.close();
                }
                for (const store of emailAudienceStores.values())
                    store.close();
                emailAudienceStores.clear();
                if (tenantSchedulerTimer) {
                    clearInterval(tenantSchedulerTimer);
                    tenantSchedulerTimer = undefined;
                }
                if (tenantManager) {
                    const activeTenants = tenantManager;
                    tenantManager = undefined;
                    await activeTenants.close();
                }
                if (geoRuntime) {
                    const activeGeo = geoRuntime;
                    geoRuntime = null;
                    activeGeo.close();
                }
                if (linkedinRuntime) {
                    linkedinRuntime.close();
                    linkedinRuntime = null;
                }
                if (cloudAdmin) {
                    const activeCloud = cloudAdmin;
                    cloudAdmin = null;
                    await activeCloud.close();
                }
            })();
        }
        return closePromise;
    };
    try {
        relay = await createRelay({
            dataDir: dataDirOption,
            forceMock,
            consoleUrl: options.consoleUrl ?? config.consoleUrl ?? url,
            env,
            logger,
        });
        await relay.startScheduler();
        if (cloudAdmin) {
            void notifyPendingRegistrationApprovals(cloudAdmin.store, cloudAdmin.email, env, logger)
                .catch((error) => logger(`registration notification sweep: ${errorMessage(error)}`));
        }
        if (tenantManager) {
            const pulseMs = Number(env.RELAY_CLOUD_TENANT_SCHEDULER_MS ?? "60000");
            if (Number.isFinite(pulseMs) && pulseMs > 0) {
                const pulse = () => {
                    void tenantManager
                        .pulseTenantSchedulers()
                        .then((result) => {
                        recordTenantSchedulerPulse("console", result);
                    })
                        .catch((error) => logger(`cloud tenant scheduler pulse: ${errorMessage(error)}`));
                    if (cloudAdmin) {
                        void notifyPendingRegistrationApprovals(cloudAdmin.store, cloudAdmin.email, env, logger)
                            .catch((error) => logger(`registration notification sweep: ${errorMessage(error)}`));
                        const freeAllowance = pricing?.free_allowance_milli_usd ?? 0;
                        void runLowBalanceChecksForActiveCustomers(cloudAdmin.store, cloudAdmin.ledger, cloudAdmin.email, freeAllowance).catch((error) => logger(`low balance email pass: ${errorMessage(error)}`));
                        void runOnboardingTopupNudges(cloudAdmin.store, cloudAdmin.ledger, cloudAdmin.email).catch((error) => logger(`onboarding top-up nudge: ${errorMessage(error)}`));
                        void (async () => {
                            for (const customer of cloudAdmin.store.listCustomers()) {
                                if (customer.owner || customer.status !== "active")
                                    continue;
                                try {
                                    const tenantRelay = await tenantManager.get(customer);
                                    await maybeEnsureBrevoInboundWebhook(customer, tenantRelay, cloudAdmin.ledger, env);
                                }
                                catch (error) {
                                    logger(`brevo webhook ensure ${customer.id}: ${errorMessage(error)}`);
                                }
                            }
                        })().catch((error) => logger(`brevo webhook ensure pass: ${errorMessage(error)}`));
                        if (tenantManager) {
                            void maybeSendOperatorAutomationDigest(cloudAdmin.store, cloudAdmin.ledger, tenantManager, cloudAdmin.email, env, "console").catch((error) => logger(`operator automation digest: ${errorMessage(error)}`));
                            void maybeSendOperatorRevenueDigest(cloudAdmin.store, cloudAdmin.ledger, tenantManager, cloudAdmin.email, cloudAdmin.pricing ?? null, env, "console").catch((error) => logger(`operator revenue digest: ${errorMessage(error)}`));
                        }
                        if (waitlistAutoApproveEnabled(env)) {
                            const mcpBase = (env.RELAY_CLOUD_PUBLIC_MCP_URL?.trim() || "https://cloud-mcp.duitpoket.fun").replace(/\/+$/, "");
                            const publicBase = (env.RELAY_PUBLIC_URL?.trim() || "https://relay.duitpoket.fun").replace(/\/+$/, "");
                            void processPendingWaitlistAutoApprovals(cloudAdmin.store, cloudAdmin.email, {
                                waitlistLimit: waitlistLimit(),
                                publicBase,
                                mcpBase: `${mcpBase}/mcp`,
                                env,
                            })
                                .then((out) => {
                                if (out.processed > 0)
                                    logger(`waitlist auto-invite: ${out.processed} processed, ${out.errors} errors`);
                            })
                                .catch((error) => logger(`waitlist auto-process: ${errorMessage(error)}`));
                        }
                    }
                };
                tenantSchedulerTimer = setInterval(pulse, pulseMs);
                tenantSchedulerTimer.unref?.();
                pulse();
            }
        }
    }
    catch (error) {
        await close().catch(() => undefined);
        throw error;
    }
    return {
        url,
        host,
        port: actualPort,
        dataDir: relay.dataDir,
        mock: relay.isMockForced,
        close,
    };
}
/** CLI entry point: starts the console and installs graceful shutdown. */
export async function runMain() {
    let running;
    try {
        running = await startServer();
    }
    catch (error) {
        console.error(`Relay console failed to start: ${errorMessage(error)}`);
        process.exitCode = 1;
        return;
    }
    console.log(`Relay console listening on ${running.url}`);
    console.log(running.mock
        ? "  mode: simulated (RELAY_MOCK=1). Nothing is sent to a real platform."
        : "  mode: live-capable. Platforms connect for real once credentials are configured.");
    console.log(`  data: ${running.dataDir}`);
    console.log("  set RELAY_CONSOLE_URL to the public URL of this console before connecting real accounts.");
    let shuttingDown = false;
    const shutdown = (signal) => {
        if (shuttingDown)
            return;
        shuttingDown = true;
        console.log(`Received ${signal}; shutting down the Relay console.`);
        void running
            .close()
            .then(() => process.exit(0))
            .catch((error) => {
            console.error(`Shutdown failed: ${errorMessage(error)}`);
            process.exit(1);
        });
    };
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
}
//# sourceMappingURL=server.js.map