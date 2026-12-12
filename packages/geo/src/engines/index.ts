import type { EngineId, EngineQueryResult } from "../schema.js";
import { citationFromUrl, citationsFromUrls } from "../sources.js";
import { engineKey, engineModel, engineSettings, type EngineSettings } from "./config.js";

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export class EngineRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "EngineRequestError";
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringField(record: Record<string, unknown> | null, key: string): string {
  const value = record?.[key];
  return typeof value === "string" ? value : "";
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function requestJson(url: string, init: RequestInit, settings: EngineSettings, fetchImpl: FetchLike): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= settings.retries; attempt += 1) {
    try {
      const response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(settings.timeoutMs) });
      const text = await response.text();
      const body = tryParseJson(text);
      if (!response.ok) {
        const message = stringField(asRecord(body), "error") || stringField(asRecord(asRecord(body)?.error), "message") || text.slice(0, 300);
        const retryable = response.status === 429 || response.status >= 500;
        if (retryable && attempt < settings.retries) {
          const retryAfter = Number(response.headers.get("retry-after") ?? "0");
          await new Promise((resolve) => setTimeout(resolve, Math.max(500, retryAfter * 1000, 600 * (attempt + 1))));
          continue;
        }
        throw new EngineRequestError(message || `Engine returned ${response.status}`, response.status, retryable);
      }
      return body;
    } catch (error) {
      lastError = error;
      if (error instanceof EngineRequestError && !error.retryable) throw error;
      if (attempt >= settings.retries) break;
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Engine request failed");
}

function extractUrls(value: unknown, output: Set<string>, depth = 0): void {
  if (depth > 8 || output.size >= 40) return;
  if (typeof value === "string") {
    if (/^https?:\/\//i.test(value)) output.add(value);
    for (const match of value.matchAll(/https?:\/\/[^\s)\]"'<>]+/gi)) output.add(match[0]);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) extractUrls(item, output, depth + 1);
    return;
  }
  const record = asRecord(value);
  if (!record) return;
  for (const [key, child] of Object.entries(record)) {
    if (/^(url|uri|link|source|source_url|citation)$/i.test(key) && typeof child === "string") {
      output.add(child);
    }
    extractUrls(child, output, depth + 1);
  }
}

function textFromOpenAI(payload: unknown): string {
  const record = asRecord(payload);
  const direct = stringField(record, "output_text");
  if (direct) return direct;
  const parts: string[] = [];
  for (const item of asArray(record?.output)) {
    const row = asRecord(item);
    for (const content of asArray(row?.content)) {
      const block = asRecord(content);
      const text = stringField(block, "text");
      if (text) parts.push(text);
    }
  }
  return parts.join("\n").trim();
}

function textFromChatCompletions(payload: unknown): string {
  const record = asRecord(payload);
  return stringField(asRecord(asArray(record?.choices)[0]), "message") || "";
}

function textFromPerplexity(payload: unknown): string {
  const record = asRecord(payload);
  const message = asRecord(asRecord(asArray(record?.choices)[0])?.message);
  return stringField(message, "content");
}

function textFromGrok(payload: unknown): string {
  const record = asRecord(payload);
  const choice = asRecord(asArray(record?.choices)[0]);
  return stringField(asRecord(choice?.message), "content") || stringField(choice, "text");
}

function textFromGemini(payload: unknown): string {
  const candidates = asArray(asRecord(payload)?.candidates);
  const parts = asArray(asRecord(asRecord(asArray(candidates)[0])?.content)?.parts);
  return parts
    .map((part) => stringField(asRecord(part), "text"))
    .filter(Boolean)
    .join("\n")
    .trim();
}

function answerFor(engine: EngineId, payload: unknown): string {
  switch (engine) {
    case "chatgpt":
      return textFromOpenAI(payload);
    case "perplexity":
      return textFromPerplexity(payload) || textFromChatCompletions(payload);
    case "gemini":
      return textFromGemini(payload);
    case "grok":
      return textFromGrok(payload);
  }
}

async function runOpenAI(prompt: string, settings: EngineSettings, fetchImpl: FetchLike): Promise<unknown> {
  return requestJson(
    "https://api.openai.com/v1/responses",
    {
      method: "POST",
      headers: { authorization: `Bearer ${settings.openaiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: settings.openaiModel,
        input: prompt,
        tools: [{ type: "web_search_preview" }],
        tool_choice: "auto",
        max_output_tokens: 1200,
      }),
    },
    settings,
    fetchImpl,
  );
}

async function runPerplexity(prompt: string, settings: EngineSettings, fetchImpl: FetchLike): Promise<unknown> {
  return requestJson(
    "https://api.perplexity.ai/chat/completions",
    {
      method: "POST",
      headers: { authorization: `Bearer ${settings.perplexityKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: settings.perplexityModel,
        messages: [{ role: "user", content: prompt }],
        max_tokens: 1200,
      }),
    },
    settings,
    fetchImpl,
  );
}

async function runGemini(prompt: string, settings: EngineSettings, fetchImpl: FetchLike): Promise<unknown> {
  const url = new URL(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.geminiModel)}:generateContent`);
  url.searchParams.set("key", settings.geminiKey);
  return requestJson(
    url.toString(),
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: { maxOutputTokens: 1200 },
      }),
    },
    settings,
    fetchImpl,
  );
}

async function runGrok(prompt: string, settings: EngineSettings, fetchImpl: FetchLike): Promise<unknown> {
  return requestJson(
    "https://api.x.ai/v1/chat/completions",
    {
      method: "POST",
      headers: { authorization: `Bearer ${settings.grokKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: settings.grokModel,
        messages: [{ role: "user", content: prompt }],
        max_tokens: 1200,
      }),
    },
    settings,
    fetchImpl,
  );
}

export async function queryEngine(
  engine: EngineId,
  prompt: string,
  env: NodeJS.ProcessEnv,
  fetchImpl: FetchLike = fetch,
): Promise<EngineQueryResult> {
  const started = Date.now();
  const settings = engineSettings(env);
  const key = engineKey(settings, engine);
  if (!key) {
    return {
      engine,
      status: "unavailable",
      answerText: "",
      citations: [],
      raw: null,
      error: `${engine} is not configured (missing API key)`,
      durationMs: Date.now() - started,
    };
  }

  try {
    const raw =
      engine === "chatgpt"
        ? await runOpenAI(prompt, settings, fetchImpl)
        : engine === "perplexity"
          ? await runPerplexity(prompt, settings, fetchImpl)
          : engine === "gemini"
            ? await runGemini(prompt, settings, fetchImpl)
            : await runGrok(prompt, settings, fetchImpl);
    const answerText = answerFor(engine, raw);
    const urls = new Set<string>();
    extractUrls(raw, urls);
    for (const match of answerText.matchAll(/https?:\/\/[^\s)\]"'<>]+/gi)) urls.add(match[0]);
    const citations = citationsFromUrls(urls);
    if (!answerText.trim()) {
      return {
        engine,
        status: "error",
        answerText: "",
        citations,
        raw,
        error: "Engine returned no text",
        durationMs: Date.now() - started,
      };
    }
    return { engine, status: "ok", answerText, citations, raw, durationMs: Date.now() - started };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Engine request failed";
    return {
      engine,
      status: "error",
      answerText: "",
      citations: [],
      raw: null,
      error: message.slice(0, 500),
      durationMs: Date.now() - started,
    };
  }
}

export async function queryAllEngines(
  prompt: string,
  env: NodeJS.ProcessEnv,
  options: { concurrency?: number; fetchImpl?: FetchLike } = {},
): Promise<EngineQueryResult[]> {
  const engines: EngineId[] = ["chatgpt", "perplexity", "gemini", "grok"];
  const concurrency = Math.max(1, Math.min(4, options.concurrency ?? 2));
  const results: EngineQueryResult[] = [];
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (cursor < engines.length) {
      const engine = engines[cursor];
      cursor += 1;
      if (!engine) return;
      results.push(await queryEngine(engine, prompt, env, options.fetchImpl));
    }
  };
  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results;
}
