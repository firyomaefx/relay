import { z } from "zod";

/** All Malaysian states plus the three Federal Territories. */
export const MALAYSIA_STATES = [
  "Johor",
  "Kedah",
  "Kelantan",
  "Melaka",
  "Negeri Sembilan",
  "Pahang",
  "Perak",
  "Perlis",
  "Penang",
  "Sabah",
  "Sarawak",
  "Selangor",
  "Terengganu",
  "Kuala Lumpur",
  "Labuan",
  "Putrajaya",
] as const;

export type MalaysianState = (typeof MALAYSIA_STATES)[number];

export const GEO_LANGUAGES = ["en", "ms", "zh", "ta"] as const;
export type GeoLanguage = (typeof GEO_LANGUAGES)[number];

export const PROMPT_INTENTS = [
  "discovery",
  "near_me",
  "cheap_good",
  "price",
  "trust",
  "halal",
  "comparison",
  "urgent",
] as const;
export type PromptIntent = (typeof PROMPT_INTENTS)[number];

export const ENGINE_IDS = ["chatgpt", "perplexity", "gemini", "grok"] as const;
export type EngineId = (typeof ENGINE_IDS)[number];

export const PROMPT_STYLES = ["standard", "manglish"] as const;
export type PromptStyle = (typeof PROMPT_STYLES)[number];

const URL_SCHEMA = z
  .string()
  .trim()
  .url()
  .refine((value) => /^https?:\/\//i.test(value), "URL must start with http:// or https://");

export const GeoClientInputSchema = z.object({
  businessName: z.string().trim().min(1).max(160),
  website: URL_SCHEMA,
  facebookUrl: URL_SCHEMA,
  instagramUrl: URL_SCHEMA,
  googleMapsUrl: URL_SCHEMA,
  service: z.string().trim().min(1).max(120),
  area: z.string().trim().min(1).max(120),
  state: z.enum(MALAYSIA_STATES),
  languages: z.array(z.enum(GEO_LANGUAGES)).min(1).max(4),
  competitors: z.array(z.string().trim().min(1).max(160)).max(12).default([]),
  halalCertified: z.boolean().optional(),
  addressLine: z.string().trim().max(240).optional(),
  postcode: z.string().trim().regex(/^\d{5}$/, "Use a 5-digit Malaysian postcode").optional(),
  phone: z.string().trim().max(40).optional(),
  openingHours: z.array(z.string().trim().max(120)).max(14).optional(),
  priceRangeRM: z.string().trim().max(40).optional(),
  wazeUrl: URL_SCHEMA.optional(),
  schemaType: z.string().trim().max(80).optional(),
  reportLanguage: z.enum(["en", "ms"]).default("en"),
  reportEmail: z.string().trim().email().optional(),
  whatsappNumber: z.string().trim().max(30).optional(),
  retentionDays: z.number().int().min(7).max(730).default(180),
});

export type GeoClientInput = z.infer<typeof GeoClientInputSchema>;

export interface GeoClient extends GeoClientInput {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export const GeoClientPatchSchema = GeoClientInputSchema.omit({
  reportLanguage: true,
  retentionDays: true,
})
  .partial()
  .extend({
    reportLanguage: z.enum(["en", "ms"]).optional(),
    retentionDays: z.number().int().min(7).max(730).optional(),
  });
export type GeoClientPatch = z.infer<typeof GeoClientPatchSchema>;

export const GeoPromptSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  language: z.enum(GEO_LANGUAGES),
  style: z.enum(PROMPT_STYLES),
  intent: z.enum(PROMPT_INTENTS),
});
export type GeoPrompt = z.infer<typeof GeoPromptSchema>;

export const EngineStatusSchema = z.enum(["ok", "unavailable", "error"]);
export type EngineStatus = z.infer<typeof EngineStatusSchema>;

export const GeoCitationSchema = z.object({
  url: z.string(),
  title: z.string().optional(),
  domain: z.string(),
  malaysian: z.boolean(),
  category: z.string(),
});
export type GeoCitation = z.infer<typeof GeoCitationSchema>;

export const EngineQueryResultSchema = z.object({
  engine: z.enum(ENGINE_IDS),
  status: EngineStatusSchema,
  answerText: z.string(),
  citations: z.array(GeoCitationSchema),
  raw: z.unknown(),
  error: z.string().optional(),
  durationMs: z.number().nonnegative(),
});
export type EngineQueryResult = z.infer<typeof EngineQueryResultSchema>;

export const EngineRunSchema = z.object({
  id: z.string(),
  auditId: z.string(),
  engine: z.enum(ENGINE_IDS),
  promptId: z.string(),
  prompt: z.string(),
  language: z.enum(GEO_LANGUAGES),
  style: z.enum(PROMPT_STYLES),
  intent: z.enum(PROMPT_INTENTS),
  status: EngineStatusSchema,
  mentioned: z.boolean(),
  rank: z.number().int().positive().nullable(),
  competitors: z.array(z.string()),
  citations: z.array(GeoCitationSchema),
  answerText: z.string(),
  artifactPath: z.string().nullable(),
  error: z.string().nullable(),
  startedAt: z.string(),
  completedAt: z.string(),
});
export type EngineRun = z.infer<typeof EngineRunSchema>;

export const EngineScoreSchema = z.object({
  engine: z.enum(ENGINE_IDS),
  completed: z.number().int().nonnegative(),
  unavailable: z.number().int().nonnegative(),
  mentioned: z.number().int().nonnegative(),
  score: z.number().min(0).max(1),
});
export type EngineScore = z.infer<typeof EngineScoreSchema>;

export const LanguageScoreSchema = z.object({
  language: z.enum(GEO_LANGUAGES),
  completed: z.number().int().nonnegative(),
  mentioned: z.number().int().nonnegative(),
  score: z.number().min(0).max(1),
});
export type LanguageScore = z.infer<typeof LanguageScoreSchema>;

export const GeoSourceRankSchema = z.object({
  domain: z.string(),
  citations: z.number().int().nonnegative(),
  malaysian: z.boolean(),
  category: z.string(),
});
export type GeoSourceRank = z.infer<typeof GeoSourceRankSchema>;

export const GeoFixSchema = z.object({
  id: z.string(),
  kind: z.enum(["jsonld", "llms", "faq", "robots", "gbp", "listing"]),
  title: z.string(),
  priority: z.enum(["high", "med", "low"]),
  expectedImpact: z.string(),
  content: z.string(),
  notes: z.array(z.string()),
});
export type GeoFix = z.infer<typeof GeoFixSchema>;

export const GeoPitchMessageSchema = z.object({
  channel: z.enum(["whatsapp", "instagram", "messenger"]),
  language: z.enum(["ms", "en", "manglish"]),
  text: z.string(),
});
export type GeoPitchMessage = z.infer<typeof GeoPitchMessageSchema>;

export const GeoPitchSchema = z.object({
  evidence: z.string(),
  evidenceRunId: z.string().nullable(),
  competitors: z.array(z.string()),
  messages: z.array(GeoPitchMessageSchema),
  pricing: z.object({
    setup: z.literal("{PRICE_SETUP_RM}"),
    monthly: z.literal("{PRICE_MONTHLY_RM}"),
  }),
});
export type GeoPitch = z.infer<typeof GeoPitchSchema>;

export const GeoAuditStatusSchema = z.enum(["running", "complete", "partial", "failed"]);
export type GeoAuditStatus = z.infer<typeof GeoAuditStatusSchema>;

export const GeoAuditSchema = z.object({
  id: z.string(),
  clientId: z.string(),
  status: GeoAuditStatusSchema,
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  overallScore: z.number().min(0).max(1).nullable(),
  coverage: z.object({
    enginesTotal: z.number().int().nonnegative(),
    enginesAvailable: z.number().int().nonnegative(),
    runsCompleted: z.number().int().nonnegative(),
    runsTotal: z.number().int().nonnegative(),
  }),
  engineScores: z.array(EngineScoreSchema),
  languageScores: z.array(LanguageScoreSchema),
  sourceRanking: z.array(GeoSourceRankSchema),
  prompts: z.array(GeoPromptSchema),
  fixes: z.array(GeoFixSchema),
  pitch: GeoPitchSchema.nullable(),
  comparison: z.unknown().nullable(),
  error: z.string().nullable(),
});
export type GeoAudit = z.infer<typeof GeoAuditSchema>;

export const GeoJobSchema = z.object({
  id: z.string(),
  clientId: z.string(),
  dueAt: z.string(),
  status: z.enum(["pending", "running", "done", "failed"]),
  attempts: z.number().int().nonnegative(),
  lastError: z.string().nullable(),
  lastAuditId: z.string().nullable(),
});
export type GeoJob = z.infer<typeof GeoJobSchema>;

export interface GeoAuditSummary extends GeoAudit {
  runs: EngineRun[];
}
