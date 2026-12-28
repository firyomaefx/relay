// Traceability: REQ-016
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { errorMessage, RelayError } from "./errors.js";
import { applyActivePromoToQueue, clampEmailAutomation, findEmailLibraryEntry } from "./email-library.js";
import type { JsonStore } from "./json-store.js";
import type {
  BrevoProviderRef,
  EmailAutomationAction,
  EmailInboundClassification,
  EmailLibraryEntry,
  PostDraft,
} from "./types.js";

const API_BASE = "https://api.brevo.com/v3";
const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL = "deepseek-chat";
const PROMO_COOLDOWN_MS = 24 * 60 * 60 * 1000;
/** rspamd's "add header" level: mail at or above this is very likely spam. */
const SPAM_SCORE_LIMIT = 6;
const FORWARD_BODY_LIMIT = 20_000;
const INBOUND_CLASSIFY_PROMPT = `You classify inbound marketing email replies. Return JSON only: {"classification":"promo_candidate"|"question"|"unsubscribe"|"complaint"|"noise"}`;

export function emailAutomationEnvEnabled(env: NodeJS.ProcessEnv): boolean {
  const raw = env.RELAY_EMAIL_AUTOMATION_ENABLED?.trim().toLowerCase();
  if (!raw) return true;
  return !["0", "false", "no", "off", "disabled"].includes(raw);
}

function brevoHeaders(key: string): Record<string, string> {
  return { "api-key": key, accept: "application/json", "content-type": "application/json" };
}

function inboundKey(from: string, subject: string, at?: string): string {
  return createHash("sha256").update(`${from.toLowerCase()}|${subject}|${at ?? ""}`).digest("hex");
}

function normalizeClassification(value: unknown): EmailInboundClassification | null {
  const allowed: EmailInboundClassification[] = ["promo_candidate", "question", "unsubscribe", "complaint", "noise"];
  return typeof value === "string" && (allowed as string[]).includes(value) ? (value as EmailInboundClassification) : null;
}

function ruleBasedClassification(body: string, subject: string): EmailInboundClassification {
  const text = `${subject}\n${body}`.toLowerCase();
  if (/\b(unsubscribe|remove me|opt out|stop email|stop mailing)\b/.test(text)) return "unsubscribe";
  if (/\b(scam|fraud|sue|lawyer|report you|terrible|angry|hate)\b/.test(text)) return "complaint";
  if (/\?/.test(text) || /\b(how|what|when|where|why|price|cost)\b/.test(text)) return "question";
  if (text.trim().length < 4) return "noise";
  return "promo_candidate";
}

export interface EmailAutomationEngineOptions {
  store: JsonStore;
  now: () => Date;
  logger: (message: string) => void;
  fetchImpl?: typeof fetch;
  env: NodeJS.ProcessEnv;
  deepSeekApiKey?: () => string | undefined;
  brevoApiKey?: () => string | undefined;
  publicBaseUrl?: () => string | undefined;
  sendPost: (draft: PostDraft) => Promise<{ ok: boolean; error?: string; providerRef?: BrevoProviderRef }>;
  updateCampaign?: (campaignId: number, patch: { subject?: string; htmlContent?: string; previewText?: string }) => Promise<void>;
}

export class EmailAutomationEngine {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: EmailAutomationEngineOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  isEnabled(): boolean {
    return (
      emailAutomationEnvEnabled(this.options.env) &&
      this.options.store.read((db) => db.emailProgram.automationEnabled !== false)
    );
  }

  ensureWebhookSecret(): Promise<string> {
    return this.options.store.mutate((db) => {
      if (db.emailProgram.webhookSecret?.trim()) return db.emailProgram.webhookSecret;
      const secret = randomBytes(24).toString("base64url");
      db.emailProgram.webhookSecret = secret;
      return secret;
    });
  }

  webhookUrl(secret: string): string | undefined {
    const base = this.options.publicBaseUrl?.()?.replace(/\/+$/, "");
    if (!base) return undefined;
    return `${base}/api/hooks/brevo-inbound/${secret}`;
  }

  async registerBrevoInboundWebhook(): Promise<{ ok: boolean; detail: string }> {
    const { priorIds, registeredDomain } = this.options.store.read((db) => ({
      priorIds: [...(db.emailProgram.brevoWebhookIds ?? [])],
      registeredDomain: db.emailProgram.inboundDomain?.trim() ?? "",
    }));
    const inboundDomain = this.operatorInboundDomain() ?? registeredDomain;
    if (priorIds.length > 0 && inboundDomain === registeredDomain) {
      return { ok: true, detail: "Inbound webhook already registered" };
    }
    const key = this.options.brevoApiKey?.()?.trim();
    if (!key) return { ok: false, detail: "Brevo API key missing" };
    const secret = await this.ensureWebhookSecret();
    const url = this.webhookUrl(secret);
    if (!url) return { ok: false, detail: "RELAY_PUBLIC_BASE_URL or RELAY_PUBLIC_URL is not set" };
    // Never guess this from a sender address: Brevo only receives mail for a
    // separate domain whose MX records point to Brevo.
    if (!inboundDomain) return { ok: false, detail: "Set RELAY_BREVO_INBOUND_DOMAIN to your Brevo inbound domain" };
    try {
      const settings = {
        url,
        domain: inboundDomain,
        events: ["inboundEmailProcessed"],
        auth: { type: "bearer", token: secret },
        description: "Relay email automation",
      };
      // Brevo allows one webhook per URL, so a new domain must update the existing webhook.
      let id = priorIds.at(-1);
      if (id !== undefined) {
        try {
          await this.brevoFetch(key, "Brevo update inbound webhook", `${API_BASE}/webhooks/${id}`, {
            method: "PUT",
            body: JSON.stringify(settings),
          });
        } catch (error) {
          if (!(error instanceof RelayError) || error.statusCode !== 404) throw error;
          id = undefined;
        }
      }
      if (id === undefined) {
        const body = await this.brevoFetch(key, "Brevo create inbound webhook", `${API_BASE}/webhooks`, {
          method: "POST",
          body: JSON.stringify({ ...settings, type: "inbound" }),
        });
        id = typeof body === "object" && body && "id" in body ? Number((body as { id: unknown }).id) : NaN;
        if (!Number.isFinite(id)) return { ok: false, detail: "Brevo did not return a webhook id" };
      }
      const webhookId = id;
      await this.options.store.mutate((db) => {
        db.emailProgram.brevoWebhookIds = [webhookId];
        db.emailProgram.inboundDomain = inboundDomain;
      });
      return { ok: true, detail: "Inbound webhook registered" };
    } catch (error) {
      const reason = error instanceof RelayError ? (error.details as { body?: unknown } | undefined)?.body : undefined;
      return { ok: false, detail: `${errorMessage(error)}${typeof reason === "string" && reason ? ` ${reason}` : ""}` };
    }
  }

  private async brevoFetch(key: string, label: string, url: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        ...init,
        headers: { ...brevoHeaders(key), ...(init.headers as Record<string, string> | undefined) },
      });
    } catch (error) {
      throw new RelayError(`Could not reach Brevo: ${errorMessage(error)}`, "brevo_unreachable", undefined, 502);
    }
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new RelayError(`${label} failed: HTTP ${response.status}`, "brevo_http_error", { body: text.slice(0, 500) }, response.status);
    }
    if (response.status === 204) return null;
    return response.json().catch(() => null);
  }

  async handleInboundPayload(payload: Record<string, unknown>): Promise<void> {
    if (!this.isEnabled()) return;
    const { from, fromName, subject, body, eventAt, messageId } = readInbound(payload, this.options.now());
    if (!from) return;
    const key = messageId ? inboundKey(messageId, "") : inboundKey(from, subject, eventAt);
    const shouldProcess = await this.options.store.mutate((db) => {
      if (db.emailAutomation.inboundSeen.includes(key)) return false;
      db.emailAutomation.inboundSeen.push(key);
      db.emailProgram.lastWebhookAt = this.options.now().toISOString();
      clampEmailAutomation(db);
      return true;
    });
    if (!shouldProcess) return;

    const skip = this.skipReason(payload, from);
    if (skip) {
      await this.logAction({ kind: "inbound_ignored", fromEmail: from, subject, classification: "noise", detail: skip });
      return;
    }

    const classification = await this.classifyInbound(from, subject, body);
    await this.logAction({
      kind: "inbound_classified",
      fromEmail: from,
      subject,
      classification,
    });

    if (classification === "unsubscribe") {
      await this.blockContact(from).catch((error) => this.logError("unsubscribe", errorMessage(error)));
      await this.logAction({ kind: "unsubscribe", fromEmail: from, subject, classification });
      return;
    }
    // Replies no longer reach the sender's mailbox, so a person must get a copy.
    await this.forwardToOperator({ from, fromName, subject, body, classification }).catch((error) =>
      this.logError("forward", errorMessage(error)),
    );
    if (classification === "complaint" || classification === "noise") {
      await this.logAction({ kind: "inbound_ignored", fromEmail: from, subject, classification });
      return;
    }
    await this.maybeSendPromo(from, classification);
  }

  private async classifyInbound(from: string, subject: string, body: string): Promise<EmailInboundClassification> {
    const apiKey = this.options.deepSeekApiKey?.()?.trim();
    if (!apiKey) return ruleBasedClassification(body, subject);
    try {
      const response = await this.fetchImpl(DEEPSEEK_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: DEEPSEEK_MODEL,
          temperature: 0.2,
          max_tokens: 80,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: INBOUND_CLASSIFY_PROMPT },
            { role: "user", content: JSON.stringify({ from, subject, body: body.slice(0, 4000) }) },
          ],
        }),
      });
      if (!response.ok) return ruleBasedClassification(body, subject);
      const json = (await response.json().catch(() => null)) as { choices?: Array<{ message?: { content?: string } }> } | null;
      const content = json?.choices?.[0]?.message?.content;
      if (typeof content !== "string") return ruleBasedClassification(body, subject);
      const parsed = JSON.parse(content) as { classification?: unknown };
      return normalizeClassification(parsed.classification) ?? ruleBasedClassification(body, subject);
    } catch {
      return ruleBasedClassification(body, subject);
    }
  }

  private promoCooldownOk(email: string): boolean {
    const now = this.options.now().getTime();
    const last = this.options.store.read((db) => db.emailProgram.lastPromoSentAt?.[email.toLowerCase()]);
    if (!last) return true;
    return now - Date.parse(last) > PROMO_COOLDOWN_MS;
  }

  private activePromo(): EmailLibraryEntry | undefined {
    return this.options.store.read((db) => {
      const id = db.emailProgram.activePromoId;
      if (!id) return undefined;
      return findEmailLibraryEntry(db, id);
    });
  }

  private async maybeSendPromo(toEmail: string, classification: EmailInboundClassification): Promise<void> {
    if (!this.promoCooldownOk(toEmail)) {
      await this.logAction({
        kind: "inbound_ignored",
        fromEmail: toEmail,
        classification,
        detail: "promo cooldown",
      });
      return;
    }
    const promo = this.activePromo();
    if (!promo) {
      await this.logAction({
        kind: "error",
        fromEmail: toEmail,
        classification,
        detail: "No active promo in library",
      });
      return;
    }
    const draft: PostDraft = {
      platforms: ["brevo"],
      text: promo.subject.trim() || "Promo",
      options: {
        brevo: {
          brevoMode: "transactional",
          brevoSubject: promo.subject,
          brevoHtml: promo.htmlContent,
          brevoTo: [{ email: toEmail }],
          ...(promo.sender ? { brevoSender: promo.sender } : {}),
          emailLibraryId: promo.id,
        },
      },
    };
    const result = await this.options.sendPost(draft);
    const at = this.options.now().toISOString();
    await this.options.store.mutate((db) => {
      db.emailProgram.lastPromoSentAt = db.emailProgram.lastPromoSentAt ?? {};
      db.emailProgram.lastPromoSentAt[toEmail.toLowerCase()] = at;
      if (result.providerRef) {
        db.emailOutboundIndex.push({
          libraryId: promo.id,
          recipientEmail: toEmail,
          sentAt: at,
          ...(result.providerRef.messageId ? { messageId: result.providerRef.messageId } : {}),
          ...(result.providerRef.campaignId !== undefined ? { campaignId: result.providerRef.campaignId } : {}),
        });
      }
    });
    if (result.ok) {
      await this.logAction({
        kind: "promo_sent",
        fromEmail: toEmail,
        classification,
        libraryId: promo.id,
        providerRef: result.providerRef,
      });
    } else {
      await this.logAction({
        kind: "error",
        fromEmail: toEmail,
        classification,
        detail: result.error ?? "promo send failed",
      });
    }
  }

  private async blockContact(email: string): Promise<void> {
    const key = this.options.brevoApiKey?.()?.trim();
    if (!key) return;
    try {
      await this.brevoFetch(key, "Brevo block contact", `${API_BASE}/contacts/${encodeURIComponent(email)}`, {
        method: "PUT",
        body: JSON.stringify({ emailBlacklisted: true }),
      });
    } catch (error) {
      if (!(error instanceof RelayError) || error.statusCode !== 404) throw error;
      await this.brevoFetch(key, "Brevo create blocked contact", `${API_BASE}/contacts`, {
        method: "POST",
        body: JSON.stringify({ email, emailBlacklisted: true }),
      });
    }
  }

  /** Set only for the installation owner; customer workspaces never receive this setting. */
  private operatorInboundDomain(): string | undefined {
    return this.options.env.RELAY_BREVO_INBOUND_DOMAIN?.trim().toLowerCase() || undefined;
  }

  /** Reasons not to answer: automatic mail, spam and our own addresses can cause reply loops. */
  private skipReason(payload: Record<string, unknown>, from: string): string | null {
    const [local = "", domain = ""] = from.toLowerCase().split("@");
    if (/^(mailer-daemon|postmaster|no-?reply|do-?not-?reply)$/.test(local)) return "automatic sender";
    const own = [this.operatorInboundDomain(), mailbox(this.options.env.RELAY_EMAIL_FROM)?.split("@")[1]?.toLowerCase()];
    if (own.includes(domain)) return "own domain";
    const submitted = headerValue(payload, "auto-submitted").toLowerCase();
    if (submitted && submitted !== "no") return "automatic reply";
    if (headerValue(payload, "x-autoreply") || headerValue(payload, "x-autorespond")) return "automatic reply";
    if (/^(bulk|junk|list|auto_reply)$/i.test(headerValue(payload, "precedence"))) return "bulk mail";
    const nested = payload.Spam && typeof payload.Spam === "object" ? (payload.Spam as { Score?: unknown }).Score : undefined;
    const score = Number(payload.SpamScore ?? nested);
    if (Number.isFinite(score) && score >= SPAM_SCORE_LIMIT) return "spam";
    return null;
  }

  private async forwardToOperator(reply: {
    from: string;
    fromName: string;
    subject: string;
    body: string;
    classification: EmailInboundClassification;
  }): Promise<void> {
    if (!this.operatorInboundDomain()) return;
    const { env } = this.options;
    const key = this.options.brevoApiKey?.()?.trim();
    const to = mailbox(env.RELAY_CONTACT_EMAIL) ?? mailbox(env.RELAY_OPERATOR_EMAIL);
    const sender = mailbox(env.RELAY_EMAIL_FROM);
    if (!key || !to || !sender) return;
    await this.brevoFetch(key, "Brevo forward reply", `${API_BASE}/smtp/email`, {
      method: "POST",
      body: JSON.stringify({
        sender: { email: sender, name: "Relay replies" },
        to: [{ email: to }],
        replyTo: { email: reply.from, ...(reply.fromName ? { name: reply.fromName } : {}) },
        subject: `[Reply] ${reply.subject.replace(/\s+/g, " ").trim() || "(no subject)"}`.slice(0, 200),
        textContent: `From: ${reply.fromName ? `${reply.fromName} ` : ""}<${reply.from}>\nType: ${reply.classification}\n\n${reply.body.slice(0, FORWARD_BODY_LIMIT) || "(no text)"}`,
      }),
    });
  }

  async onPromoSaved(syncCampaigns: (campaignId: number, patch: { subject?: string; htmlContent?: string; previewText?: string }) => Promise<void>): Promise<number> {
    const synced = await this.options.store.mutate((db) => {
      const count = applyActivePromoToQueue(db);
      clampEmailAutomation(db);
      db.emailAutomation.actions.push({
        id: `evt_${randomUUID()}`,
        kind: "promo_synced",
        at: this.options.now().toISOString(),
        detail: `Updated ${count} queued job(s)`,
      });
      return { count, jobs: db.queue.filter((job) => job.status === "delegated" && job.draft.options?.brevo?.syncPromo) };
    });
    const promo = this.activePromo();
    if (promo && this.options.updateCampaign) {
      for (const job of synced.jobs) {
        const ref = job.providerRef;
        if (ref?.kind === "campaign" && ref.campaignId !== undefined) {
          await syncCampaigns(ref.campaignId, {
            subject: promo.subject,
            htmlContent: promo.htmlContent,
            ...(promo.previewText ? { previewText: promo.previewText } : {}),
          }).catch((error) => this.logError("campaign_sync", errorMessage(error)));
        }
      }
    }
    return synced.count;
  }

  private async logAction(partial: Omit<EmailAutomationAction, "id" | "at">): Promise<void> {
    await this.options.store.mutate((db) => {
      db.emailAutomation.actions.push({
        id: `evt_${randomUUID()}`,
        at: this.options.now().toISOString(),
        ...partial,
      });
      clampEmailAutomation(db);
    });
  }

  private async logError(kind: string, detail: string): Promise<void> {
    await this.logAction({ kind: "error", detail: `${kind}: ${detail}` });
  }
}

function getNestedEmail(payload: Record<string, unknown>, field: string): string {
  const value = payload[field];
  if (typeof value === "string" && value.includes("@")) return value;
  if (value && typeof value === "object") {
    const email = (value as { email?: unknown }).email ?? (value as { Address?: unknown }).Address;
    if (typeof email === "string") return email;
  }
  return "";
}

function firstText(payload: Record<string, unknown>, fields: string[]): string {
  for (const field of fields) {
    const value = payload[field];
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

/** Brevo inbound webhooks use capitalised fields; the lower-case names are the older Relay format. */
function readInbound(payload: Record<string, unknown>, now: Date) {
  const mailboxName = payload.From && typeof payload.From === "object" ? (payload.From as { Name?: unknown }).Name : undefined;
  return {
    from:
      getNestedEmail(payload, "From") ||
      getNestedEmail(payload, "from") ||
      getNestedEmail(payload, "sender") ||
      (typeof payload.email === "string" ? payload.email : ""),
    fromName: typeof mailboxName === "string" ? mailboxName.trim() : "",
    subject: firstText(payload, ["Subject", "subject"]),
    // The extracted message has no quoted original, whose footer may say "unsubscribe".
    body: firstText(payload, ["ExtractedMarkdownMessage", "RawTextBody", "RawHtmlBody", "text", "snippet", "html"]),
    eventAt: firstText(payload, ["SentAtDate", "date"]) || now.toISOString(),
    messageId: firstText(payload, ["MessageId"]),
  };
}

function headerValue(payload: Record<string, unknown>, name: string): string {
  const headers = payload.Headers;
  if (!headers || typeof headers !== "object") return "";
  const value = Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first.trim() : "";
}

/** Accepts `Name <email@example.com>` or a bare address. */
function mailbox(value: string | undefined): string | undefined {
  const text = value?.trim() ?? "";
  const email = /<([^>]+)>$/.exec(text)?.[1]?.trim() ?? text;
  return email.includes("@") ? email : undefined;
}
