import type { IncomingMessage, ServerResponse } from "node:http";
import { GeoClientInputSchema, GeoClientPatchSchema } from "@relay/geo";
import { RelayError } from "@relay/core";
import type { GeoRuntime } from "./geo-runtime.js";

const MAX_BODY = 512 * 1024;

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
    if (size > MAX_BODY) throw new RelayError("Request body is too large.", "geo_body_too_large", undefined, 413);
    chunks.push(buffer);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new RelayError("Invalid JSON body.", "geo_json_invalid", undefined, 400);
  }
}

function invalid(error: { issues: Array<{ path: Array<string | number>; message: string }> }): never {
  const message = error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
    .join("; ");
  throw new RelayError(`Invalid GEO input: ${message}`, "geo_input_invalid", undefined, 400);
}

export async function handleGeoApi(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  segments: string[],
  url: URL,
  runtime: GeoRuntime,
): Promise<void> {
  const resource = segments[2] ?? "";
  const id = segments[3] ?? "";
  const action = segments[4] ?? "";

  if (method === "GET" && resource === "status") {
    sendJson(res, 200, {
      ok: true,
      scheduler: "running",
      engines: {
        chatgpt: Boolean(process.env.OPENAI_API_KEY?.trim()),
        perplexity: Boolean(process.env.PERPLEXITY_API_KEY?.trim()),
        gemini: Boolean((process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY)?.trim()),
        grok: Boolean(process.env.XAI_API_KEY?.trim()),
      },
      emailConfigured: Boolean(process.env.RELAY_EMAIL_FROM?.trim()),
    });
    return;
  }

  if (method === "GET" && resource === "clients" && !id) {
    sendJson(res, 200, { clients: runtime.listClients() });
    return;
  }

  if (method === "POST" && resource === "clients" && !id) {
    const body = asRecord(await readBody(req));
    const raw = asRecord(body?.client) ?? body;
    const parsed = GeoClientInputSchema.safeParse(raw);
    if (!parsed.success) invalid(parsed.error);
    sendJson(res, 201, { client: runtime.createClient(parsed.data) });
    return;
  }

  if (resource === "clients" && id) {
    if (method === "GET" && !action) {
      const client = runtime.getClient(id);
      if (!client) throw new RelayError("GEO client not found.", "geo_client_not_found", undefined, 404);
      sendJson(res, 200, { client });
      return;
    }
    if (method === "PATCH" && !action) {
      const parsed = GeoClientPatchSchema.safeParse(await readBody(req));
      if (!parsed.success) invalid(parsed.error);
      const client = runtime.updateClient(id, parsed.data);
      if (!client) throw new RelayError("GEO client not found.", "geo_client_not_found", undefined, 404);
      sendJson(res, 200, { client });
      return;
    }
    if (method === "POST" && action === "audits") {
      const result = runtime.startAudit(id);
      sendJson(res, 202, result);
      return;
    }
    if (method === "GET" && action === "history") {
      sendJson(res, 200, { audits: runtime.listAudits(id) });
      return;
    }
    if (method === "POST" && action === "schedule") {
      const job = runtime.scheduleClient(id);
      sendJson(res, 200, { job });
      return;
    }
  }

  if (resource === "audits" && id) {
    if (method === "GET" && !action) {
      const data = runtime.getReport(id);
      if (!data) throw new RelayError("GEO audit not found.", "geo_audit_not_found", undefined, 404);
      sendJson(res, 200, {
        audit: data.audit,
        runs: data.runs,
        report: data.report,
        whatsappUrl: runtime.getClient(data.audit.clientId)
          ? runtime.whatsappLink(runtime.getClient(data.audit.clientId)!, data.audit)
          : null,
      });
      return;
    }
    if (method === "GET" && action === "report") {
      const data = runtime.getReport(id);
      if (!data) throw new RelayError("GEO audit not found.", "geo_audit_not_found", undefined, 404);
      sendJson(res, 200, { report: data.report, audit: data.audit });
      return;
    }
  }

  throw new RelayError(`Unknown GEO endpoint: ${url.pathname}`, "geo_route_unknown", undefined, 404);
}
