import path from "node:path";
import { GeoService, GeoScheduler, GeoStore, nextWeeklyRun } from "@relay/geo";
import type { GeoAudit, GeoClient, GeoClientInput, GeoClientPatch, GeoJob } from "@relay/geo";
import { loadEmailConfig, sendEmail, type EmailConfig } from "@relay/cloud";

export interface GeoRuntimeOptions {
  dataDir: string;
  env?: NodeJS.ProcessEnv;
  logger?: (message: string) => void;
}

export interface GeoAuditStart {
  auditId: string;
  status: "running";
}

function digitsOnly(value: string): string {
  return value.replace(/\D+/g, "");
}

export class GeoRuntime {
  readonly store: GeoStore;
  readonly service: GeoService;
  readonly scheduler: GeoScheduler;
  private readonly env: NodeJS.ProcessEnv;
  private readonly logger: (message: string) => void;
  private readonly email: EmailConfig | null;

  constructor(options: GeoRuntimeOptions) {
    this.env = options.env ?? process.env;
    this.logger = options.logger ?? (() => undefined);
    this.email = loadEmailConfig(this.env);
    this.store = GeoStore.open(path.join(options.dataDir, "geo.sqlite"));
    this.service = new GeoService({
      store: this.store,
      env: this.env,
      artifactsDir: path.join(options.dataDir, "geo", "artifacts"),
      logger: this.logger,
    });
    this.scheduler = new GeoScheduler({
      store: this.store,
      service: this.service,
      logger: this.logger,
      intervalMs: Math.max(30_000, Number(this.env.GEO_SCHEDULER_INTERVAL_MS ?? "60000")),
      onAudit: async (client, result) => {
        await this.deliverReport(client, result.audit, result.report);
      },
    });
  }

  start(): void {
    this.scheduler.start();
  }

  close(): void {
    this.scheduler.stop();
    this.store.close();
  }

  listClients(): GeoClient[] {
    return this.store.listClients();
  }

  getClient(id: string): GeoClient | null {
    return this.store.getClient(id);
  }

  createClient(input: GeoClientInput): GeoClient {
    return this.store.createClient(input);
  }

  updateClient(id: string, patch: GeoClientPatch): GeoClient | null {
    return this.store.updateClient(id, patch);
  }

  startAudit(clientId: string): GeoAuditStart {
    if (!this.store.getClient(clientId)) throw new Error("GEO client not found");
    let auditId = "";
    const run = this.service.runAudit(clientId, {
      onAuditCreated: (audit) => {
        auditId = audit.id;
      },
    });
    run.catch((error: unknown) => {
      this.logger(`[geo] audit failed: ${error instanceof Error ? error.message : String(error)}`);
    });
    if (!auditId) throw new Error("GEO audit did not start");
    return { auditId, status: "running" };
  }

  getAudit(id: string): GeoAudit | null {
    return this.store.getAudit(id);
  }

  listAudits(clientId: string): GeoAudit[] {
    return this.store.listAudits(clientId);
  }

  getRuns(auditId: string) {
    return this.store.getRuns(auditId);
  }

  getReport(auditId: string): { audit: GeoAudit; report: string | null; runs: ReturnType<GeoStore["getRuns"]> } | null {
    const audit = this.store.getAudit(auditId);
    if (!audit) return null;
    return { audit, report: this.store.reportMarkdown(auditId), runs: this.store.getRuns(auditId) };
  }

  scheduleClient(clientId: string): GeoJob {
    if (!this.store.getClient(clientId)) throw new Error("GEO client not found");
    return this.store.upsertWeeklyJob(clientId, nextWeeklyRun(new Date()));
  }

  private async deliverReport(client: GeoClient, audit: GeoAudit, report: string): Promise<void> {
    if (!client.reportEmail) return;
    if (!this.email) {
      this.logger(`[geo] report for ${client.businessName} not emailed: email is not configured`);
      return;
    }
    const subject = `${client.reportLanguage === "ms" ? "Laporan AI Visibility" : "AI Visibility Report"} — ${client.businessName} — ${Math.round((audit.overallScore ?? 0) * 100)}%`;
    const result = await sendEmail(this.email, {
      to: client.reportEmail,
      subject,
      text: report,
      html: `<pre style="white-space:pre-wrap;font-family:ui-monospace,monospace">${report
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")}</pre>`,
    });
    if (!result.sent) this.logger(`[geo] report email failed for ${client.businessName}: ${result.error ?? result.skipped ?? "unknown"}`);
  }

  whatsappLink(client: GeoClient, audit: GeoAudit): string | null {
    if (!client.whatsappNumber) return null;
    const phone = digitsOnly(client.whatsappNumber);
    if (!phone) return null;
    const text = `${client.reportLanguage === "ms" ? "Laporan AI Visibility" : "AI Visibility report"} untuk ${client.businessName}: ${Math.round((audit.overallScore ?? 0) * 100)}% — ${audit.id}`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }
}
