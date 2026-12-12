import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { GeoAuditSchema, GeoClientInputSchema, type EngineRun, type GeoAudit, type GeoClient, type GeoClientInput, type GeoJob, type GeoPrompt } from "./schema.js";

type Row = Record<string, unknown>;

function text(row: Row, key: string): string {
  const value = row[key];
  return typeof value === "string" ? value : "";
}

function nullableText(row: Row, key: string): string | null {
  const value = row[key];
  return typeof value === "string" ? value : null;
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export class GeoStore {
  private constructor(private readonly db: DatabaseSync) {}

  static open(dbPath: string): GeoStore {
    mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    const store = new GeoStore(db);
    store.migrate();
    return store;
  }

  private migrate(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS geo_clients (
        id TEXT PRIMARY KEY,
        business_name TEXT NOT NULL,
        website TEXT NOT NULL,
        facebook_url TEXT NOT NULL,
        instagram_url TEXT NOT NULL,
        google_maps_url TEXT NOT NULL,
        service TEXT NOT NULL,
        area TEXT NOT NULL,
        state TEXT NOT NULL,
        languages_json TEXT NOT NULL,
        competitors_json TEXT NOT NULL,
        halal_certified INTEGER,
        address_line TEXT,
        postcode TEXT,
        phone TEXT,
        opening_hours_json TEXT,
        price_range_rm TEXT,
        waze_url TEXT,
        schema_type TEXT,
        report_language TEXT NOT NULL,
        report_email TEXT,
        whatsapp_number TEXT,
        retention_days INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS geo_audits (
        id TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        overall_score REAL,
        coverage_json TEXT NOT NULL,
        engine_scores_json TEXT NOT NULL,
        language_scores_json TEXT NOT NULL,
        source_ranking_json TEXT NOT NULL,
        prompts_json TEXT NOT NULL,
        fixes_json TEXT NOT NULL,
        pitch_json TEXT,
        comparison_json TEXT,
        report_md TEXT,
        error TEXT
      );
      CREATE INDEX IF NOT EXISTS geo_audits_client ON geo_audits(client_id, started_at DESC);
      CREATE TABLE IF NOT EXISTS geo_runs (
        id TEXT PRIMARY KEY,
        audit_id TEXT NOT NULL,
        engine TEXT NOT NULL,
        prompt_id TEXT NOT NULL,
        prompt TEXT NOT NULL,
        language TEXT NOT NULL,
        style TEXT NOT NULL,
        intent TEXT NOT NULL,
        status TEXT NOT NULL,
        mentioned INTEGER NOT NULL,
        rank INTEGER,
        competitors_json TEXT NOT NULL,
        citations_json TEXT NOT NULL,
        answer_text TEXT NOT NULL,
        artifact_path TEXT,
        error TEXT,
        started_at TEXT NOT NULL,
        completed_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS geo_runs_audit ON geo_runs(audit_id);
      CREATE TABLE IF NOT EXISTS geo_jobs (
        id TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        due_at TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL,
        last_error TEXT,
        last_audit_id TEXT
      );
      CREATE INDEX IF NOT EXISTS geo_jobs_due ON geo_jobs(status, due_at);
    `);
  }

  close(): void {
    this.db.close();
  }

  createClient(input: GeoClientInput): GeoClient {
    const parsed = GeoClientInputSchema.parse(input);
    const now = new Date().toISOString();
    const id = `geo_${randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO geo_clients (
          id, business_name, website, facebook_url, instagram_url, google_maps_url, service, area, state,
          languages_json, competitors_json, halal_certified, address_line, postcode, phone, opening_hours_json,
          price_range_rm, waze_url, schema_type, report_language, report_email, whatsapp_number, retention_days,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        parsed.businessName,
        parsed.website,
        parsed.facebookUrl,
        parsed.instagramUrl,
        parsed.googleMapsUrl,
        parsed.service,
        parsed.area,
        parsed.state,
        JSON.stringify(parsed.languages),
        JSON.stringify(parsed.competitors),
        parsed.halalCertified === undefined ? null : parsed.halalCertified ? 1 : 0,
        parsed.addressLine ?? null,
        parsed.postcode ?? null,
        parsed.phone ?? null,
        parsed.openingHours ? JSON.stringify(parsed.openingHours) : null,
        parsed.priceRangeRM ?? null,
        parsed.wazeUrl ?? null,
        parsed.schemaType ?? null,
        parsed.reportLanguage,
        parsed.reportEmail ?? null,
        parsed.whatsappNumber ?? null,
        parsed.retentionDays,
        now,
        now,
      );
    return { ...parsed, id, createdAt: now, updatedAt: now };
  }

  updateClient(id: string, patch: Partial<GeoClientInput>): GeoClient | null {
    const current = this.getClient(id);
    if (!current) return null;
    const merged = GeoClientInputSchema.parse({ ...current, ...patch });
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE geo_clients SET
          business_name = ?, website = ?, facebook_url = ?, instagram_url = ?, google_maps_url = ?,
          service = ?, area = ?, state = ?, languages_json = ?, competitors_json = ?, halal_certified = ?,
          address_line = ?, postcode = ?, phone = ?, opening_hours_json = ?, price_range_rm = ?, waze_url = ?,
          schema_type = ?, report_language = ?, report_email = ?, whatsapp_number = ?, retention_days = ?, updated_at = ?
        WHERE id = ?`,
      )
      .run(
        merged.businessName,
        merged.website,
        merged.facebookUrl,
        merged.instagramUrl,
        merged.googleMapsUrl,
        merged.service,
        merged.area,
        merged.state,
        JSON.stringify(merged.languages),
        JSON.stringify(merged.competitors),
        merged.halalCertified === undefined ? null : merged.halalCertified ? 1 : 0,
        merged.addressLine ?? null,
        merged.postcode ?? null,
        merged.phone ?? null,
        merged.openingHours ? JSON.stringify(merged.openingHours) : null,
        merged.priceRangeRM ?? null,
        merged.wazeUrl ?? null,
        merged.schemaType ?? null,
        merged.reportLanguage,
        merged.reportEmail ?? null,
        merged.whatsappNumber ?? null,
        merged.retentionDays,
        now,
        id,
      );
    return this.getClient(id);
  }

  listClients(): GeoClient[] {
    const rows = this.db.prepare("SELECT * FROM geo_clients ORDER BY updated_at DESC").all() as Row[];
    return rows.map((row) => this.clientFromRow(row));
  }

  getClient(id: string): GeoClient | null {
    const row = this.db.prepare("SELECT * FROM geo_clients WHERE id = ?").get(id) as Row | undefined;
    return row ? this.clientFromRow(row) : null;
  }

  private clientFromRow(row: Row): GeoClient {
    const halal = row.halal_certified;
    const openingHours = parseJson<string[] | null>(row.opening_hours_json, null);
    return {
      id: text(row, "id"),
      businessName: text(row, "business_name"),
      website: text(row, "website"),
      facebookUrl: text(row, "facebook_url"),
      instagramUrl: text(row, "instagram_url"),
      googleMapsUrl: text(row, "google_maps_url"),
      service: text(row, "service"),
      area: text(row, "area"),
      state: text(row, "state") as GeoClient["state"],
      languages: parseJson<GeoClient["languages"]>(row.languages_json, ["en"]),
      competitors: parseJson<string[]>(row.competitors_json, []),
      ...(halal === 0 || halal === 1 ? { halalCertified: halal === 1 } : {}),
      ...(nullableText(row, "address_line") ? { addressLine: nullableText(row, "address_line")! } : {}),
      ...(nullableText(row, "postcode") ? { postcode: nullableText(row, "postcode")! } : {}),
      ...(nullableText(row, "phone") ? { phone: nullableText(row, "phone")! } : {}),
      ...(openingHours ? { openingHours } : {}),
      ...(nullableText(row, "price_range_rm") ? { priceRangeRM: nullableText(row, "price_range_rm")! } : {}),
      ...(nullableText(row, "waze_url") ? { wazeUrl: nullableText(row, "waze_url")! } : {}),
      ...(nullableText(row, "schema_type") ? { schemaType: nullableText(row, "schema_type")! } : {}),
      reportLanguage: (text(row, "report_language") || "en") as "en" | "ms",
      ...(nullableText(row, "report_email") ? { reportEmail: nullableText(row, "report_email")! } : {}),
      ...(nullableText(row, "whatsapp_number") ? { whatsappNumber: nullableText(row, "whatsapp_number")! } : {}),
      retentionDays: Number(row.retention_days ?? 180),
      createdAt: text(row, "created_at"),
      updatedAt: text(row, "updated_at"),
    };
  }

  createAudit(clientId: string, prompts: GeoPrompt[]): GeoAudit {
    const id = `audit_${randomUUID()}`;
    const startedAt = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO geo_audits (id, client_id, status, started_at, coverage_json, engine_scores_json,
          language_scores_json, source_ranking_json, prompts_json, fixes_json, error)
         VALUES (?, ?, 'running', ?, '{}', '[]', '[]', '[]', ?, '[]', NULL)`,
      )
      .run(id, clientId, startedAt, JSON.stringify(prompts));
    return {
      id,
      clientId,
      status: "running",
      startedAt,
      completedAt: null,
      overallScore: null,
      coverage: { enginesTotal: 4, enginesAvailable: 0, runsCompleted: 0, runsTotal: 0 },
      engineScores: [],
      languageScores: [],
      sourceRanking: [],
      prompts,
      fixes: [],
      pitch: null,
      comparison: null,
      error: null,
    };
  }

  saveRuns(runs: EngineRun[]): void {
    const statement = this.db.prepare(
      `INSERT OR REPLACE INTO geo_runs
        (id, audit_id, engine, prompt_id, prompt, language, style, intent, status, mentioned, rank,
         competitors_json, citations_json, answer_text, artifact_path, error, started_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const run of runs) {
      statement.run(
        run.id,
        run.auditId,
        run.engine,
        run.promptId,
        run.prompt,
        run.language,
        run.style,
        run.intent,
        run.status,
        run.mentioned ? 1 : 0,
        run.rank,
        JSON.stringify(run.competitors),
        JSON.stringify(run.citations),
        run.answerText,
        run.artifactPath,
        run.error,
        run.startedAt,
        run.completedAt,
      );
    }
  }

  saveAudit(audit: GeoAudit, reportMd?: string | null): void {
    const parsed = GeoAuditSchema.parse(audit);
    this.db
      .prepare(
        `UPDATE geo_audits SET status = ?, completed_at = ?, overall_score = ?, coverage_json = ?,
          engine_scores_json = ?, language_scores_json = ?, source_ranking_json = ?, prompts_json = ?,
          fixes_json = ?, pitch_json = ?, comparison_json = ?, report_md = ?, error = ? WHERE id = ?`,
      )
      .run(
        parsed.status,
        parsed.completedAt,
        parsed.overallScore,
        JSON.stringify(parsed.coverage),
        JSON.stringify(parsed.engineScores),
        JSON.stringify(parsed.languageScores),
        JSON.stringify(parsed.sourceRanking),
        JSON.stringify(parsed.prompts),
        JSON.stringify(parsed.fixes),
        parsed.pitch ? JSON.stringify(parsed.pitch) : null,
        parsed.comparison ? JSON.stringify(parsed.comparison) : null,
        reportMd ?? null,
        parsed.error,
        parsed.id,
      );
  }

  getAudit(id: string): GeoAudit | null {
    const row = this.db.prepare("SELECT * FROM geo_audits WHERE id = ?").get(id) as Row | undefined;
    if (!row) return null;
    return this.auditFromRow(row);
  }

  listAudits(clientId: string, limit = 20): GeoAudit[] {
    const rows = this.db
      .prepare("SELECT * FROM geo_audits WHERE client_id = ? ORDER BY started_at DESC LIMIT ?")
      .all(clientId, limit) as Row[];
    return rows.map((row) => this.auditFromRow(row));
  }

  latestAudit(clientId: string): GeoAudit | null {
    const row = this.db
      .prepare("SELECT * FROM geo_audits WHERE client_id = ? ORDER BY started_at DESC LIMIT 1")
      .get(clientId) as Row | undefined;
    return row ? this.auditFromRow(row) : null;
  }

  reportMarkdown(auditId: string): string | null {
    const row = this.db.prepare("SELECT report_md FROM geo_audits WHERE id = ?").get(auditId) as Row | undefined;
    return row ? nullableText(row, "report_md") : null;
  }

  private auditFromRow(row: Row): GeoAudit {
    return {
      id: text(row, "id"),
      clientId: text(row, "client_id"),
      status: text(row, "status") as GeoAudit["status"],
      startedAt: text(row, "started_at"),
      completedAt: nullableText(row, "completed_at"),
      overallScore: typeof row.overall_score === "number" ? row.overall_score : null,
      coverage: parseJson(row.coverage_json, { enginesTotal: 4, enginesAvailable: 0, runsCompleted: 0, runsTotal: 0 }),
      engineScores: parseJson(row.engine_scores_json, []),
      languageScores: parseJson(row.language_scores_json, []),
      sourceRanking: parseJson(row.source_ranking_json, []),
      prompts: parseJson(row.prompts_json, []),
      fixes: parseJson(row.fixes_json, []),
      pitch: parseJson(row.pitch_json, null),
      comparison: parseJson(row.comparison_json, null),
      error: nullableText(row, "error"),
    };
  }

  getRuns(auditId: string): EngineRun[] {
    const rows = this.db
      .prepare("SELECT * FROM geo_runs WHERE audit_id = ? ORDER BY engine, prompt_id")
      .all(auditId) as Row[];
    return rows.map((row) => ({
      id: text(row, "id"),
      auditId: text(row, "audit_id"),
      engine: text(row, "engine") as EngineRun["engine"],
      promptId: text(row, "prompt_id"),
      prompt: text(row, "prompt"),
      language: text(row, "language") as EngineRun["language"],
      style: text(row, "style") as EngineRun["style"],
      intent: text(row, "intent") as EngineRun["intent"],
      status: text(row, "status") as EngineRun["status"],
      mentioned: row.mentioned === 1,
      rank: typeof row.rank === "number" ? row.rank : null,
      competitors: parseJson(row.competitors_json, []),
      citations: parseJson(row.citations_json, []),
      answerText: text(row, "answer_text"),
      artifactPath: nullableText(row, "artifact_path"),
      error: nullableText(row, "error"),
      startedAt: text(row, "started_at"),
      completedAt: text(row, "completed_at"),
    }));
  }

  createJob(clientId: string, dueAt: string): GeoJob {
    const id = `job_${randomUUID()}`;
    const job: GeoJob = { id, clientId, dueAt, status: "pending", attempts: 0, lastError: null, lastAuditId: null };
    this.db.prepare("INSERT INTO geo_jobs (id, client_id, due_at, status, attempts) VALUES (?, ?, ?, 'pending', 0)").run(id, clientId, dueAt);
    return job;
  }

  upsertWeeklyJob(clientId: string, dueAt: string): GeoJob {
    const existing = this.db
      .prepare("SELECT * FROM geo_jobs WHERE client_id = ? ORDER BY due_at DESC LIMIT 1")
      .get(clientId) as Row | undefined;
    if (existing) {
      const id = text(existing, "id");
      this.db.prepare("UPDATE geo_jobs SET due_at = ?, status = 'pending', last_error = NULL WHERE id = ?").run(dueAt, id);
      return {
        id,
        clientId,
        dueAt,
        status: "pending",
        attempts: Number(existing.attempts ?? 0),
        lastError: null,
        lastAuditId: nullableText(existing, "last_audit_id"),
      };
    }
    return this.createJob(clientId, dueAt);
  }

  dueJobs(nowIso: string, limit = 5): GeoJob[] {
    const rows = this.db
      .prepare("SELECT * FROM geo_jobs WHERE status = 'pending' AND due_at <= ? ORDER BY due_at ASC LIMIT ?")
      .all(nowIso, limit) as Row[];
    return rows.map((row) => ({
      id: text(row, "id"),
      clientId: text(row, "client_id"),
      dueAt: text(row, "due_at"),
      status: text(row, "status") as GeoJob["status"],
      attempts: Number(row.attempts ?? 0),
      lastError: nullableText(row, "last_error"),
      lastAuditId: nullableText(row, "last_audit_id"),
    }));
  }

  claimJob(id: string): boolean {
    const result = this.db
      .prepare("UPDATE geo_jobs SET status = 'running', attempts = attempts + 1 WHERE id = ? AND status = 'pending'")
      .run(id);
    return Number(result.changes ?? 0) > 0;
  }

  finishJob(id: string, status: "done" | "failed", error: string | null, auditId: string | null): void {
    this.db.prepare("UPDATE geo_jobs SET status = ?, last_error = ?, last_audit_id = ? WHERE id = ?").run(status, error, auditId, id);
  }

  nextJob(clientId: string): GeoJob | null {
    const row = this.db.prepare("SELECT * FROM geo_jobs WHERE client_id = ? ORDER BY due_at DESC LIMIT 1").get(clientId) as Row | undefined;
    if (!row) return null;
    return {
      id: text(row, "id"),
      clientId: text(row, "client_id"),
      dueAt: text(row, "due_at"),
      status: text(row, "status") as GeoJob["status"],
      attempts: Number(row.attempts ?? 0),
      lastError: nullableText(row, "last_error"),
      lastAuditId: nullableText(row, "last_audit_id"),
    };
  }
}
