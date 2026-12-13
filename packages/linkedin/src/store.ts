import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  LinkedInMetricInputSchema,
  LinkedInSettingsSchema,
  LinkedInSubscriptionSchema,
  LinkedInSubscriptionUpdateSchema,
  planByCode,
  type LinkedInEntitlement,
  type LinkedInMetric,
  type LinkedInSettings,
  type LinkedInSettingsPatch,
  type LinkedInSubscription,
  type LinkedInSubscriptionUpdate,
} from "./schema.js";

type Row = Record<string, unknown>;

function text(row: Row, key: string): string {
  return typeof row[key] === "string" ? row[key] : "";
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

const DEFAULT_SETTINGS: LinkedInSettings = {
  niche: "",
  audience: "",
  offer: "",
  tone: "direct",
  timezone: "Asia/Kuala_Lumpur",
  cadencePerWeek: 3,
  postingWindows: ["08:30", "12:30"],
  goals: ["followers", "inbound leads"],
  defaultFormat: "text",
};

export class LinkedInStore {
  private constructor(private readonly db: DatabaseSync) {}

  static open(dbPath: string): LinkedInStore {
    mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    const store = new LinkedInStore(db);
    store.migrate();
    return store;
  }

  private migrate(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS li_settings (
        id TEXT PRIMARY KEY,
        settings_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS li_metrics (
        id TEXT PRIMARY KEY,
        post_id TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        impressions INTEGER NOT NULL,
        reactions INTEGER NOT NULL,
        comments INTEGER NOT NULL,
        shares INTEGER NOT NULL,
        followers INTEGER NOT NULL,
        source TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS li_metrics_post ON li_metrics(post_id, captured_at DESC);
      CREATE TABLE IF NOT EXISTS li_subscription (
        id TEXT PRIMARY KEY,
        plan TEXT,
        status TEXT NOT NULL,
        current_period_end TEXT,
        provider_subscription_id TEXT,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS li_post_meta (
        post_id TEXT PRIMARY KEY,
        format TEXT NOT NULL,
        hook TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  close(): void {
    this.db.close();
  }

  getSettings(): LinkedInSettings {
    const row = this.db.prepare("SELECT settings_json FROM li_settings WHERE id = 'default'").get() as Row | undefined;
    if (!row) return { ...DEFAULT_SETTINGS };
    const parsed = parseJson<Partial<LinkedInSettings>>(row.settings_json, {});
    return LinkedInSettingsSchema.parse({ ...DEFAULT_SETTINGS, ...parsed });
  }

  saveSettings(patch: LinkedInSettingsPatch): LinkedInSettings {
    const current = this.getSettings();
    const next = LinkedInSettingsSchema.parse({ ...current, ...patch });
    this.db
      .prepare("INSERT INTO li_settings (id, settings_json, updated_at) VALUES ('default', ?, ?) ON CONFLICT(id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = excluded.updated_at")
      .run(JSON.stringify(next), new Date().toISOString());
    return next;
  }

  getSubscription(): LinkedInSubscription {
    const row = this.db.prepare("SELECT * FROM li_subscription WHERE id = 'default'").get() as Row | undefined;
    if (!row) return { plan: null, status: "none", currentPeriodEnd: null, providerSubscriptionId: null };
    return LinkedInSubscriptionSchema.parse({
      plan: text(row, "plan") || null,
      status: text(row, "status") || "none",
      currentPeriodEnd: text(row, "current_period_end") || null,
      providerSubscriptionId: text(row, "provider_subscription_id") || null,
    });
  }

  setSubscription(input: LinkedInSubscriptionUpdate): LinkedInSubscription {
    const parsed = LinkedInSubscriptionUpdateSchema.parse(input);
    const next = LinkedInSubscriptionSchema.parse({
      plan: parsed.plan,
      status: parsed.status,
      currentPeriodEnd: parsed.currentPeriodEnd ?? null,
      providerSubscriptionId: parsed.providerSubscriptionId ?? null,
    });
    this.db
      .prepare("INSERT INTO li_subscription (id, plan, status, current_period_end, provider_subscription_id, updated_at) VALUES ('default', ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET plan = excluded.plan, status = excluded.status, current_period_end = excluded.current_period_end, provider_subscription_id = excluded.provider_subscription_id, updated_at = excluded.updated_at")
      .run(next.plan, next.status, next.currentPeriodEnd, next.providerSubscriptionId, new Date().toISOString());
    return next;
  }

  entitlement(postsUsed: number, now = new Date()): LinkedInEntitlement {
    const subscription = this.getSubscription();
    const plan = subscription.plan ? planByCode(subscription.plan) : null;
    const active =
      subscription.status === "active" &&
      plan !== null &&
      (subscription.currentPeriodEnd === null || Date.parse(subscription.currentPeriodEnd) > now.getTime());
    return {
      plan: active ? plan : null,
      status: subscription.status,
      active,
      postsUsed,
      postsLimit: active ? plan.includedPosts : 0,
      canUseDocument: active && (plan.code === "pro" || plan.code === "agency"),
      canUseReport: active && (plan.code === "pro" || plan.code === "agency"),
      canUseCoach: true,
    };
  }

  addMetric(input: unknown): LinkedInMetric {
    const parsed = LinkedInMetricInputSchema.parse(input);
    const id = `metric_${randomUUID()}`;
    const capturedAt = parsed.capturedAt ?? new Date().toISOString();
    const createdAt = new Date().toISOString();
    this.db
      .prepare("INSERT INTO li_metrics (id, post_id, captured_at, impressions, reactions, comments, shares, followers, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, parsed.postId, capturedAt, parsed.impressions, parsed.reactions, parsed.comments, parsed.shares, parsed.followers, parsed.source, createdAt);
    return { ...parsed, id, capturedAt, createdAt };
  }

  listMetrics(limit = 100): LinkedInMetric[] {
    const rows = this.db
      .prepare("SELECT * FROM li_metrics ORDER BY captured_at DESC LIMIT ?")
      .all(limit) as Row[];
    return rows.map((row) => ({
      id: text(row, "id"),
      postId: text(row, "post_id"),
      capturedAt: text(row, "captured_at"),
      impressions: Number(row.impressions ?? 0),
      reactions: Number(row.reactions ?? 0),
      comments: Number(row.comments ?? 0),
      shares: Number(row.shares ?? 0),
      followers: Number(row.followers ?? 0),
      source: text(row, "source") as LinkedInMetric["source"],
      createdAt: text(row, "created_at"),
    }));
  }

  recordPost(postId: string, format: string, hook: string): void {
    this.db
      .prepare("INSERT OR REPLACE INTO li_post_meta (post_id, format, hook, created_at) VALUES (?, ?, ?, ?)")
      .run(postId, format, hook.slice(0, 500), new Date().toISOString());
  }

  postsThisMonth(now = new Date()): number {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const row = this.db
      .prepare("SELECT COUNT(*) AS total FROM li_post_meta WHERE created_at >= ?")
      .get(start) as Row | undefined;
    return Number(row?.total ?? 0);
  }
}
