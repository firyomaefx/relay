// Traceability: REQ-016
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { RelayError } from "./errors.js";

export type EmailAudienceImportKind = "csv" | "tsv" | "txt" | "xlsx" | "xls" | "pdf" | "paste";

export interface EmailAudienceContact {
  email: string;
  name?: string;
}

export interface EmailAudienceImportResult {
  id: string;
  kind: EmailAudienceImportKind;
  filename: string;
  totalRows: number;
  imported: number;
  duplicates: number;
  invalid: number;
  contacts: EmailAudienceContact[];
}

export interface EmailAudienceLimits {
  maxBytes: number;
  maxRows: number;
  maxPdfPages: number;
  maxContacts: number;
}

export const DEFAULT_EMAIL_AUDIENCE_LIMITS: EmailAudienceLimits = {
  maxBytes: 10 * 1024 * 1024,
  maxRows: 20_000,
  maxPdfPages: 50,
  maxContacts: 25_000,
};

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function normalizeEmail(value: string): string | null {
  const trimmed = value.trim().replace(/^mailto:/i, "").replace(/[),.;:]+$/, "");
  if (trimmed.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  const [local, domain] = trimmed.split("@");
  if (!local || !domain || domain.includes("..")) return null;
  return `${local}@${domain}`.toLowerCase();
}

function extractEmails(text: string, name?: string): EmailAudienceContact[] {
  const out: EmailAudienceContact[] = [];
  const matches = text.match(EMAIL_RE) ?? [];
  for (const raw of matches) {
    const email = normalizeEmail(raw);
    if (email) out.push({ email, ...(name?.trim() ? { name: name.trim().slice(0, 120) } : {}) });
  }
  return out;
}

function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function sniffDelimiter(text: string): string {
  const sample = text.slice(0, 4096);
  const commas = (sample.match(/,/g) ?? []).length;
  const tabs = (sample.match(/\t/g) ?? []).length;
  const semis = (sample.match(/;/g) ?? []).length;
  if (tabs >= commas && tabs >= semis && tabs > 0) return "\t";
  if (semis > commas) return ";";
  return ",";
}

function decodeText(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(buffer.subarray(2));
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(buffer.subarray(2));
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(buffer).replace(/^\uFEFF/, "");
}

function contactsFromText(text: string, limits: EmailAudienceLimits): { contacts: EmailAudienceContact[]; totalRows: number } {
  const delimiter = sniffDelimiter(text);
  const rows = parseDelimited(text, delimiter).slice(0, limits.maxRows + 1);
  if (rows.length > limits.maxRows) {
    throw new RelayError(`This file has more than ${limits.maxRows.toLocaleString()} rows. Split it and upload again.`, "email_audience_too_many_rows", undefined, 413);
  }
  const contacts: EmailAudienceContact[] = [];
  for (const row of rows) {
    const joined = row.join(" ");
    if (!joined.trim()) continue;
    const found = extractEmails(joined);
    const nameCandidate = row.find((cell) => cell.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cell));
    EMAIL_RE.lastIndex = 0;
    for (const item of found) contacts.push({ ...item, ...(nameCandidate ? { name: nameCandidate.trim().slice(0, 120) } : {}) });
  }
  return { contacts, totalRows: rows.length };
}

async function contactsFromXlsx(buffer: Buffer, limits: EmailAudienceLimits): Promise<{ contacts: EmailAudienceContact[]; totalRows: number }> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "buffer", sheetRows: limits.maxRows + 1, cellFormula: false, cellHTML: false, bookVBA: false });
  const contacts: EmailAudienceContact[] = [];
  let totalRows = 0;
  for (const sheetName of workbook.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<(string | number | boolean)[]>(workbook.Sheets[sheetName]!, { header: 1, blankrows: false, raw: false });
    totalRows += rows.length;
    if (totalRows > limits.maxRows) {
      throw new RelayError(`This workbook has more than ${limits.maxRows.toLocaleString()} rows. Split it and upload again.`, "email_audience_too_many_rows", undefined, 413);
    }
    for (const row of rows) {
      const values = row.map((value) => String(value ?? ""));
      const joined = values.join(" ");
      const found = extractEmails(joined);
      const nameCandidate = values.find((value) => value.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value));
      EMAIL_RE.lastIndex = 0;
      for (const item of found) contacts.push({ ...item, ...(nameCandidate ? { name: nameCandidate.trim().slice(0, 120) } : {}) });
    }
  }
  return { contacts, totalRows };
}

async function contactsFromPdf(buffer: Buffer, limits: EmailAudienceLimits): Promise<{ contacts: EmailAudienceContact[]; totalRows: number }> {
  // pdfjs-dist is ESM-only; keep the import dynamic so the text parser does not load it.
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), useWorkerFetch: false, isEvalSupported: false });
  const doc = await task.promise;
  try {
    if (doc.numPages > limits.maxPdfPages) {
      throw new RelayError(`This PDF has more than ${limits.maxPdfPages} pages. Split it and upload again.`, "email_audience_too_many_pages", undefined, 413);
    }
    const lines: string[] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      lines.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    const text = lines.join("\n");
    if (!text.trim()) {
      throw new RelayError("This PDF has no readable text. Upload a CSV or Excel file instead.", "email_audience_pdf_no_text", undefined, 422);
    }
    return contactsFromText(text, limits);
  } finally {
    await doc.destroy();
  }
}

export async function parseEmailAudienceFile(buffer: Buffer, filename: string, limits = DEFAULT_EMAIL_AUDIENCE_LIMITS): Promise<{ contacts: EmailAudienceContact[]; totalRows: number; kind: EmailAudienceImportKind }> {
  if (buffer.length > limits.maxBytes) {
    throw new RelayError(`File is larger than ${Math.round(limits.maxBytes / 1024 / 1024)} MB.`, "email_audience_file_too_large", undefined, 413);
  }
  const lower = filename.toLowerCase();
  const kind: EmailAudienceImportKind | undefined = lower.endsWith(".pdf") ? "pdf"
    : lower.endsWith(".xlsx") ? "xlsx"
      : lower.endsWith(".xls") ? "xls"
        : lower.endsWith(".tsv") ? "tsv"
          : lower.endsWith(".csv") ? "csv"
            : lower.endsWith(".txt") ? "txt"
              : undefined;
  if (!kind) throw new RelayError("Upload a CSV, Excel, PDF or TXT file.", "email_audience_unsupported_type", undefined, 415);
  if (kind === "pdf" && buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw new RelayError("That file is not a valid PDF.", "email_audience_invalid_pdf", undefined, 415);
  }
  if ((kind === "xlsx" || kind === "xls") && buffer.subarray(0, 2).toString("ascii") !== "PK" && !(buffer[0] === 0xd0 && buffer[1] === 0xcf)) {
    throw new RelayError("That file is not a valid Excel workbook.", "email_audience_invalid_excel", undefined, 415);
  }
  if (kind === "pdf") return { ...(await contactsFromPdf(buffer, limits)), kind };
  if (kind === "xlsx" || kind === "xls") return { ...(await contactsFromXlsx(buffer, limits)), kind };
  return { ...contactsFromText(decodeText(buffer), limits), kind };
}

export function parseEmailAudiencePaste(text: string, limits = DEFAULT_EMAIL_AUDIENCE_LIMITS): { contacts: EmailAudienceContact[]; totalRows: number } {
  if (text.length > 2_000_000) throw new RelayError("Pasted text is too large. Upload a file instead.", "email_audience_paste_too_large", undefined, 413);
  return contactsFromText(text, limits);
}

export class EmailAudienceStore {
  private readonly db: DatabaseSync;

  private constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.db = new DatabaseSync(path.join(dataDir, "email-database.sqlite"));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS email_contacts (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        email_normalized TEXT NOT NULL UNIQUE,
        name TEXT,
        source TEXT,
        source_import_id TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS email_imports (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        total_rows INTEGER NOT NULL DEFAULT 0,
        imported INTEGER NOT NULL DEFAULT 0,
        duplicates INTEGER NOT NULL DEFAULT 0,
        invalid INTEGER NOT NULL DEFAULT 0,
        brevo_list_id INTEGER,
        error_code TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL,
        completed_at TEXT
      );
    `);
  }

  static open(dataDir: string): EmailAudienceStore {
    return new EmailAudienceStore(dataDir);
  }

  count(): number {
    return Number(this.db.prepare("SELECT COUNT(*) AS n FROM email_contacts WHERE status = 'active'").get()?.n ?? 0);
  }

  latestImport(): Record<string, unknown> | null {
    return (this.db.prepare("SELECT * FROM email_imports ORDER BY created_at DESC LIMIT 1").get() as Record<string, unknown> | undefined) ?? null;
  }

  listContacts(query: string, limit = 50): Array<Record<string, unknown>> {
    const q = query.trim().toLowerCase();
    if (q) {
      return this.db.prepare("SELECT id, email, name, status, created_at FROM email_contacts WHERE status = 'active' AND (email_normalized LIKE ? OR name LIKE ?) ORDER BY created_at DESC LIMIT ?")
        .all(`%${q}%`, `%${q}%`, Math.min(Math.max(limit, 1), 200)) as Array<Record<string, unknown>>;
    }
    return this.db.prepare("SELECT id, email, name, status, created_at FROM email_contacts WHERE status = 'active' ORDER BY created_at DESC LIMIT ?")
      .all(Math.min(Math.max(limit, 1), 200)) as Array<Record<string, unknown>>;
  }

  startImport(kind: EmailAudienceImportKind, filename: string): string {
    const id = `aud_${randomUUID()}`;
    const now = new Date().toISOString();
    this.db.prepare("INSERT INTO email_imports (id, filename, kind, status, created_at) VALUES (?, ?, ?, 'processing', ?)").run(id, filename.slice(0, 240), kind, now);
    return id;
  }

  completeImport(input: {
    id: string;
    totalRows: number;
    contacts: EmailAudienceContact[];
    invalid: number;
    brevoListId?: number | null;
  }): { imported: number; duplicates: number } {
    const now = new Date().toISOString();
    const stmt = this.db.prepare("INSERT OR IGNORE INTO email_contacts (id, email, email_normalized, name, source, source_import_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)");
    let imported = 0;
    let duplicates = 0;
    this.db.exec("BEGIN");
    try {
      for (const contact of input.contacts) {
        const normalized = normalizeEmail(contact.email);
        if (!normalized) continue;
        const result = stmt.run(`em_${randomUUID()}`, contact.email, normalized, contact.name ?? null, "upload", input.id, now, now);
        if (Number(result.changes) > 0) imported += 1;
        else duplicates += 1;
      }
      this.db.prepare("UPDATE email_imports SET status = 'completed', total_rows = ?, imported = ?, duplicates = ?, invalid = ?, brevo_list_id = ?, completed_at = ? WHERE id = ?")
        .run(input.totalRows, imported, duplicates, input.invalid, input.brevoListId ?? null, now, input.id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      this.failImport(input.id, "email_audience_import_failed", error instanceof Error ? error.message : String(error));
      throw error;
    }
    return { imported, duplicates };
  }

  setImportBrevoList(id: string, listId: number | null): void {
    this.db.prepare("UPDATE email_imports SET brevo_list_id = ? WHERE id = ?").run(listId, id);
  }

  failImport(id: string, code: string, message: string): void {
    this.db.prepare("UPDATE email_imports SET status = 'failed', error_code = ?, error_message = ?, completed_at = ? WHERE id = ?")
      .run(code, message.slice(0, 500), new Date().toISOString(), id);
  }

  contactsForBrevo(): string[] {
    return (this.db.prepare("SELECT email FROM email_contacts WHERE status = 'active' ORDER BY created_at").all() as Array<{ email: string }>).map((row) => row.email);
  }

  close(): void {
    this.db.close();
  }
}
