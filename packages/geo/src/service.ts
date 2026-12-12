import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { EngineQueryResult, EngineRun, GeoAudit, GeoClient, GeoPrompt } from "./schema.js";
import { ENGINE_IDS } from "./schema.js";
import { buildPrompts } from "./prompts.js";
import { queryAllEngines } from "./engines/index.js";
import { engineRunFromResult, scoreRuns } from "./analysis.js";
import { buildFixes } from "./fixes/index.js";
import { buildPitch } from "./pitch.js";
import { buildReport, compareAudits, type AuditComparison } from "./reports.js";
import type { GeoStore } from "./store.js";

export interface GeoServiceOptions {
  store: GeoStore;
  env: NodeJS.ProcessEnv;
  artifactsDir: string;
  logger?: (message: string) => void;
  fetchImpl?: typeof fetch;
}

export interface GeoAuditResult {
  audit: GeoAudit;
  runs: EngineRun[];
  report: string;
}

function safeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 100);
}

export class GeoService {
  private readonly logger: (message: string) => void;

  constructor(private readonly options: GeoServiceOptions) {
    this.logger = options.logger ?? (() => undefined);
  }

  async runAudit(clientId: string, hooks: { onAuditCreated?: (audit: GeoAudit) => void } = {}): Promise<GeoAuditResult> {
    const client = this.options.store.getClient(clientId);
    if (!client) throw new Error("GEO client not found");
    const previous = this.options.store.latestAudit(clientId);
    const prompts = buildPrompts(client);
    const audit = this.options.store.createAudit(clientId, prompts);
    hooks.onAuditCreated?.(audit);
    const maxCalls = Math.max(1, Math.min(200, Number(this.options.env.GEO_MAX_ENGINE_CALLS_PER_AUDIT ?? "80")));
    const runs: EngineRun[] = [];
    let calls = 0;
    let engineFailure = "";

    for (const prompt of prompts) {
      const startedAt = new Date().toISOString();
      let results: EngineQueryResult[];
      if (calls + ENGINE_IDS.length > maxCalls) {
        results = ENGINE_IDS.map((engine) => ({
          engine,
          status: "unavailable" as const,
          answerText: "",
          citations: [],
          raw: null,
          error: "Engine call budget exhausted for this audit",
          durationMs: 0,
        }));
      } else {
        calls += ENGINE_IDS.length;
        try {
          results = await queryAllEngines(prompt.text, this.options.env, {
            concurrency: Math.max(1, Math.min(4, Number(this.options.env.GEO_ENGINE_CONCURRENCY ?? "2"))),
            ...(this.options.fetchImpl ? { fetchImpl: this.options.fetchImpl } : {}),
          });
        } catch (error) {
          engineFailure = error instanceof Error ? error.message : "Engine batch failed";
          results = ENGINE_IDS.map((engine) => ({
            engine,
            status: "error" as const,
            answerText: "",
            citations: [],
            raw: null,
            error: engineFailure,
            durationMs: 0,
          }));
        }
      }

      for (const result of results) {
        const completedAt = new Date().toISOString();
        const artifactPath = await this.saveArtifact(audit.id, result, prompt);
        runs.push(
          engineRunFromResult(
            audit.id,
            prompt,
            result.engine,
            {
              status: result.status,
              answerText: result.answerText,
              citations: result.citations,
              ...(result.error ? { error: result.error } : {}),
            },
            startedAt,
            completedAt,
            artifactPath,
            client,
          ),
        );
      }
      this.logger(
        `[geo] ${client.businessName}: ${runs.length}/${prompts.length * ENGINE_IDS.length} runs`,
      );
    }

    this.options.store.saveRuns(runs);
    const scores = scoreRuns(runs);
    const provisional: GeoAudit = {
      ...audit,
      status: runs.some((run) => run.status === "ok") ? "partial" : "failed",
      completedAt: new Date().toISOString(),
      overallScore: scores.overall,
      coverage: scores.coverage,
      engineScores: scores.engineScores,
      languageScores: scores.languageScores,
      sourceRanking: scores.sourceRanking,
      error: engineFailure || null,
    };
    const fixes = buildFixes(client, prompts, provisional);
    const pitch = buildPitch(client, provisional, runs);
    const comparison: AuditComparison | null = compareAudits(previous, provisional);
    const finalAudit: GeoAudit = {
      ...provisional,
      status: provisional.status === "failed" ? "failed" : provisional.coverage.enginesAvailable === ENGINE_IDS.length ? "complete" : "partial",
      fixes,
      pitch,
      comparison,
    };
    const report = buildReport(client, finalAudit, comparison, pitch);
    this.options.store.saveAudit(finalAudit, report);
    return { audit: finalAudit, runs, report };
  }

  private async saveArtifact(auditId: string, result: EngineQueryResult, prompt: GeoPrompt): Promise<string | null> {
    if (result.raw === null) return null;
    try {
      const dir = path.join(this.options.artifactsDir, safeName(auditId));
      await mkdir(dir, { recursive: true });
      const file = path.join(dir, `${safeName(result.engine)}_${safeName(prompt.id)}.json`);
      await writeFile(
        file,
        JSON.stringify(
          {
            engine: result.engine,
            prompt: prompt.text,
            language: prompt.language,
            status: result.status,
            answerText: result.answerText,
            citations: result.citations,
            raw: result.raw,
            error: result.error ?? null,
            timestamp: new Date().toISOString(),
          },
          null,
          2,
        ),
        "utf8",
      );
      return file;
    } catch (error) {
      this.logger(`[geo] artifact write failed: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  getAudit(id: string): GeoAudit | null {
    return this.options.store.getAudit(id);
  }

  scheduleWeekly(clientId: string, dueAt: string): void {
    this.options.store.upsertWeeklyJob(clientId, dueAt);
  }
}
