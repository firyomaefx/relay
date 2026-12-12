import type { EngineId } from "../schema.js";

export interface EngineSettings {
  openaiKey: string;
  openaiModel: string;
  perplexityKey: string;
  perplexityModel: string;
  geminiKey: string;
  geminiModel: string;
  grokKey: string;
  grokModel: string;
  timeoutMs: number;
  retries: number;
}

export function engineSettings(env: NodeJS.ProcessEnv): EngineSettings {
  return {
    openaiKey: env.OPENAI_API_KEY?.trim() ?? "",
    openaiModel: env.GEO_OPENAI_MODEL?.trim() || "gpt-4.1-mini",
    perplexityKey: env.PERPLEXITY_API_KEY?.trim() ?? "",
    perplexityModel: env.GEO_PERPLEXITY_MODEL?.trim() || "sonar",
    geminiKey: (env.GEMINI_API_KEY ?? env.GOOGLE_API_KEY)?.trim() ?? "",
    geminiModel: env.GEO_GEMINI_MODEL?.trim() || "gemini-2.0-flash",
    grokKey: env.XAI_API_KEY?.trim() ?? "",
    grokModel: env.GEO_GROK_MODEL?.trim() || "grok-3-mini",
    timeoutMs: Math.max(10_000, Number(env.GEO_ENGINE_TIMEOUT_MS ?? "90000")),
    retries: Math.max(0, Math.min(4, Number(env.GEO_ENGINE_RETRIES ?? "2"))),
  };
}

export function engineKey(settings: EngineSettings, engine: EngineId): string {
  switch (engine) {
    case "chatgpt":
      return settings.openaiKey;
    case "perplexity":
      return settings.perplexityKey;
    case "gemini":
      return settings.geminiKey;
    case "grok":
      return settings.grokKey;
  }
}

export function engineModel(settings: EngineSettings, engine: EngineId): string {
  switch (engine) {
    case "chatgpt":
      return settings.openaiModel;
    case "perplexity":
      return settings.perplexityModel;
    case "gemini":
      return settings.geminiModel;
    case "grok":
      return settings.grokModel;
  }
}
