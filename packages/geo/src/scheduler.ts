import type { GeoClient } from "./schema.js";
import { nextWeeklyRun } from "./reports.js";
import type { GeoService } from "./service.js";
import type { GeoStore } from "./store.js";

export interface GeoSchedulerOptions {
  store: GeoStore;
  service: GeoService;
  intervalMs?: number;
  logger?: (message: string) => void;
  onAudit?: (client: GeoClient, result: Awaited<ReturnType<GeoService["runAudit"]>>) => Promise<void>;
}

export class GeoScheduler {
  private timer: NodeJS.Timeout | undefined;
  private ticking = false;
  private readonly logger: (message: string) => void;

  constructor(private readonly options: GeoSchedulerOptions) {
    this.logger = options.logger ?? (() => undefined);
  }

  start(): void {
    if (this.timer) return;
    const interval = Math.max(10_000, this.options.intervalMs ?? 60_000);
    this.timer = setInterval(() => void this.tick(), interval);
    this.timer.unref?.();
    void this.tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async tick(now = new Date()): Promise<number> {
    if (this.ticking) return 0;
    this.ticking = true;
    let processed = 0;
    try {
      const due = this.options.store.dueJobs(now.toISOString(), 5);
      for (const job of due) {
        if (!this.options.store.claimJob(job.id)) continue;
        const client = this.options.store.getClient(job.clientId);
        if (!client) {
          this.options.store.finishJob(job.id, "failed", "Client no longer exists", null);
          continue;
        }
        try {
          const result = await this.options.service.runAudit(client.id);
          this.options.store.finishJob(job.id, "done", null, result.audit.id);
          if (this.options.onAudit) {
            await this.options.onAudit(client, result).catch((error: unknown) => {
              this.logger(`[geo] report delivery failed: ${error instanceof Error ? error.message : String(error)}`);
            });
          }
          this.options.store.upsertWeeklyJob(client.id, nextWeeklyRun(new Date()));
          processed += 1;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.options.store.finishJob(job.id, "failed", message, null);
          this.logger(`[geo] audit job ${job.id} failed: ${message}`);
          this.options.store.upsertWeeklyJob(client.id, nextWeeklyRun(new Date()));
        }
      }
    } finally {
      this.ticking = false;
    }
    return processed;
  }
}
