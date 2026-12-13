import { z } from "zod";

export const LINKEDIN_TONES = ["direct", "warm", "authoritative", "story"] as const;
export type LinkedInTone = (typeof LINKEDIN_TONES)[number];

export const LINKEDIN_FORMATS = ["text", "image", "video", "document"] as const;
export type LinkedInFormat = (typeof LINKEDIN_FORMATS)[number];

export const LinkedInSettingsSchema = z.object({
  niche: z.string().trim().min(1).max(160),
  audience: z.string().trim().min(1).max(240),
  offer: z.string().trim().min(1).max(300),
  tone: z.enum(LINKEDIN_TONES).default("direct"),
  timezone: z.string().trim().min(1).max(80).default("Asia/Kuala_Lumpur"),
  cadencePerWeek: z.number().int().min(1).max(7).default(3),
  postingWindows: z.array(z.string().trim().min(1).max(80)).max(14).default(["08:30", "12:30"]),
  goals: z.array(z.string().trim().min(1).max(160)).max(10).default(["followers", "inbound leads"]),
  defaultFormat: z.enum(LINKEDIN_FORMATS).default("text"),
});
export type LinkedInSettings = z.infer<typeof LinkedInSettingsSchema>;

export const LinkedInSettingsPatchSchema = LinkedInSettingsSchema.partial();
export type LinkedInSettingsPatch = z.infer<typeof LinkedInSettingsPatchSchema>;

export const LinkedInCoachInputSchema = z.object({
  hook: z.string().trim().max(500).default(""),
  body: z.string().trim().max(3000).default(""),
  cta: z.string().trim().max(500).default(""),
  format: z.enum(LINKEDIN_FORMATS).default("text"),
  hasExternalLink: z.boolean().default(false),
  hashtags: z.array(z.string().trim().max(60)).max(20).default([]),
});
export type LinkedInCoachInput = z.infer<typeof LinkedInCoachInputSchema>;

export const LinkedInCoachIssueSchema = z.object({
  code: z.string(),
  severity: z.enum(["high", "med", "low"]),
  message: z.string(),
  suggestion: z.string(),
});
export type LinkedInCoachIssue = z.infer<typeof LinkedInCoachIssueSchema>;

export const LinkedInCoachResultSchema = z.object({
  score: z.number().int().min(0).max(100),
  issues: z.array(LinkedInCoachIssueSchema),
  suggestions: z.array(z.string()),
  recommendedFormat: z.enum(LINKEDIN_FORMATS),
  wordCount: z.number().int().nonnegative(),
  hookLength: z.number().int().nonnegative(),
});
export type LinkedInCoachResult = z.infer<typeof LinkedInCoachResultSchema>;

export const LinkedInMetricInputSchema = z.object({
  postId: z.string().trim().min(1).max(300),
  capturedAt: z.string().datetime().optional(),
  impressions: z.number().int().min(0).default(0),
  reactions: z.number().int().min(0).default(0),
  comments: z.number().int().min(0).default(0),
  shares: z.number().int().min(0).default(0),
  followers: z.number().int().min(0).default(0),
  source: z.enum(["manual", "linkedin_api"]).default("manual"),
});
export type LinkedInMetricInput = z.infer<typeof LinkedInMetricInputSchema>;

export interface LinkedInMetric extends LinkedInMetricInput {
  id: string;
  capturedAt: string;
  createdAt: string;
}

export const LINKEDIN_PLAN_CODES = ["creator", "pro", "agency"] as const;
export type LinkedInPlanCode = (typeof LINKEDIN_PLAN_CODES)[number];

export interface LinkedInPlan {
  code: LinkedInPlanCode;
  name: string;
  priceUsdCents: number;
  priceRmEstimate: number;
  includedPosts: number;
  maxProfiles: number;
  features: string[];
}

export const LINKEDIN_PLANS: readonly LinkedInPlan[] = [
  {
    code: "creator",
    name: "Creator",
    priceUsdCents: 1200,
    priceRmEstimate: 53,
    includedPosts: 20,
    maxProfiles: 1,
    features: ["LinkedIn post coach", "Calendar", "Manual analytics", "20 posts/month"],
  },
  {
    code: "pro",
    name: "Pro",
    priceUsdCents: 2900,
    priceRmEstimate: 128,
    includedPosts: 60,
    maxProfiles: 1,
    features: ["Everything in Creator", "Document carousel", "Best-time planner", "Weekly report", "60 posts/month"],
  },
  {
    code: "agency",
    name: "Agency",
    priceUsdCents: 7900,
    priceRmEstimate: 349,
    includedPosts: 200,
    maxProfiles: 5,
    features: ["Everything in Pro", "5 profiles", "Approval workflow", "White-label reports", "200 posts/month"],
  },
];

export function planByCode(code: string): LinkedInPlan | null {
  return LINKEDIN_PLANS.find((plan) => plan.code === code) ?? null;
}

export const LinkedInSubscriptionSchema = z.object({
  plan: z.enum(LINKEDIN_PLAN_CODES).nullable(),
  status: z.enum(["none", "active", "past_due", "canceled"]).default("none"),
  currentPeriodEnd: z.string().nullable().default(null),
  providerSubscriptionId: z.string().nullable().default(null),
});
export type LinkedInSubscription = z.infer<typeof LinkedInSubscriptionSchema>;

export interface LinkedInEntitlement {
  plan: LinkedInPlan | null;
  status: LinkedInSubscription["status"];
  active: boolean;
  postsUsed: number;
  postsLimit: number;
  canUseDocument: boolean;
  canUseReport: boolean;
  canUseCoach: boolean;
}

export interface LinkedInProfileAuditItem {
  key: string;
  label: string;
  status: "todo" | "done";
  why: string;
  suggestion: string;
}

export interface LinkedInWeeklyReport {
  generatedAt: string;
  postsTracked: number;
  totals: { impressions: number; reactions: number; comments: number; shares: number; followers: number };
  topPosts: Array<{ postId: string; impressions: number; reactions: number; comments: number }>;
  actions: string[];
  source: "manual" | "mixed";
}

export interface LinkedInWorkspace {
  settings: LinkedInSettings;
  subscription: LinkedInSubscription;
  entitlement: LinkedInEntitlement;
  plans: readonly LinkedInPlan[];
  metrics: LinkedInMetric[];
  report: LinkedInWeeklyReport;
  profileAudit: LinkedInProfileAuditItem[];
}

export const LinkedInSubscriptionUpdateSchema = z.object({
  plan: z.enum(LINKEDIN_PLAN_CODES).nullable(),
  status: z.enum(["none", "active", "past_due", "canceled"]),
  currentPeriodEnd: z.string().nullable().optional(),
  providerSubscriptionId: z.string().nullable().optional(),
});
export type LinkedInSubscriptionUpdate = z.infer<typeof LinkedInSubscriptionUpdateSchema>;
