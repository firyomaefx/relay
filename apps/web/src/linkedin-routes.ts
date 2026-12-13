import type { IncomingMessage, ServerResponse } from "node:http";
import { planByCode, LinkedInSettingsPatchSchema, type LinkedInMetric } from "@relay/linkedin";
import { RelayError, type RelayService } from "@relay/core";
import { createSubscriptionCheckout, type StripeBillingConfig } from "./billing.js";

const MAX_BODY = 128 * 1024;

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(body);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY) throw new RelayError("Request body is too large.", "linkedin_body_too_large", undefined, 413);
    chunks.push(buffer);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new RelayError("Invalid JSON body.", "linkedin_json_invalid", undefined, 400);
  }
}

function invalid(error: { issues: Array<{ path: Array<string | number>; message: string }> }): never {
  const message = error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
    .join("; ");
  throw new RelayError(`Invalid LinkedIn input: ${message}`, "linkedin_input_invalid", undefined, 400);
}

export interface LinkedInRouteContext {
  relay: RelayService;
  session: { kind: "operator" } | { kind: "customer"; customer: { id: string } };
  billing?: StripeBillingConfig;
  customerId: string;
  publicBase: string;
  linkedin: { forDataDir: (dataDir: string) => import("@relay/linkedin").LinkedInService };
}

export async function handleLinkedInApi(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  segments: string[],
  context: LinkedInRouteContext,
): Promise<void> {
  const resource = segments[2] ?? "";
  const action = segments[3] ?? "";
  const service = context.linkedin.forDataDir(context.relay.dataDir);

  if (method === "GET" && resource === "workspace") {
    const accounts = await context.relay.accounts();
    const linkedinAccount = accounts.find((account) => account.platform === "linkedin") ?? null;
    const queue = await context.relay.listQueue();
    const history = await context.relay.history(200);
    sendJson(res, 200, {
      ...service.workspace(),
      account: linkedinAccount,
      scheduled: queue
        .filter((job) => job.draft.platforms.includes("linkedin"))
        .map((job) => ({ id: job.id, scheduleAt: job.scheduleAt, status: job.status, text: job.draft.text ?? "" })),
      published: history
        .filter((record) => record.draft.platforms.includes("linkedin"))
        .slice(0, 30)
        .map((record) => ({
          id: record.id,
          createdAt: record.createdAt,
          text: record.draft.text ?? "",
          results: record.results.filter((result) => result.platform === "linkedin"),
        })),
    });
    return;
  }

  if (method === "PUT" && resource === "settings") {
    const parsed = LinkedInSettingsPatchSchema.safeParse(await readBody(req));
    if (!parsed.success) invalid(parsed.error);
    sendJson(res, 200, { settings: service.saveSettings(parsed.data) });
    return;
  }

  if (method === "POST" && resource === "coach") {
    const result = service.coach(asRecord(await readBody(req)) ?? {});
    sendJson(res, 200, { result });
    return;
  }

  if (resource === "metrics") {
    if (method === "GET") {
      sendJson(res, 200, { metrics: service.getMetrics(), report: service.weeklyReport() });
      return;
    }
    if (method === "POST") {
      const metric = service.addMetric(await readBody(req));
      sendJson(res, 201, { metric });
      return;
    }
  }

  if (method === "GET" && resource === "report") {
    sendJson(res, 200, { report: service.weeklyReport() });
    return;
  }

  if (method === "GET" && resource === "profile-audit") {
    sendJson(res, 200, { items: service.profileAudit(service.getSettings()) });
    return;
  }

  if (method === "GET" && resource === "plan") {
    const workspace = service.workspace();
    sendJson(res, 200, { entitlement: workspace.entitlement, subscription: workspace.subscription, plans: workspace.plans });
    return;
  }

  if (method === "POST" && resource === "plan" && action === "checkout") {
    if (!context.billing) throw new RelayError("Subscriptions are not configured yet.", "linkedin_billing_unavailable", undefined, 503);
    const body = asRecord(await readBody(req)) ?? {};
    const plan = planByCode(String(body.plan ?? ""));
    if (!plan) throw new RelayError("Choose a valid LinkedIn plan.", "linkedin_plan_invalid", undefined, 400);
    const session = await createSubscriptionCheckout(context.billing, {
      customerId: context.customerId,
      plan: plan.code,
      amountCents: plan.priceUsdCents,
      productName: `Relay LinkedIn ${plan.name}`,
      baseUrl: context.publicBase,
    });
    sendJson(res, 200, { id: session.id, url: session.url });
    return;
  }

  throw new RelayError(`Unknown LinkedIn endpoint: ${segments.join("/")}`, "linkedin_route_unknown", undefined, 404);
}
