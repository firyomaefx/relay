import { coachPost } from "./coach.js";
import {
  LINKEDIN_PLANS,
  LinkedInCoachInputSchema,
  type LinkedInCoachInput,
  type LinkedInCoachResult,
  type LinkedInEntitlement,
  type LinkedInProfileAuditItem,
  type LinkedInSettings,
  type LinkedInSettingsPatch,
  type LinkedInWorkspace,
  type LinkedInWeeklyReport,
  type LinkedInMetric,
} from "./schema.js";
import type { LinkedInStore } from "./store.js";

export class LinkedInService {
  constructor(private readonly store: LinkedInStore) {}

  getSettings(): LinkedInSettings {
    return this.store.getSettings();
  }

  saveSettings(patch: LinkedInSettingsPatch): LinkedInSettings {
    return this.store.saveSettings(patch);
  }

  getEntitlement(): LinkedInEntitlement {
    return this.store.entitlement(this.store.postsThisMonth());
  }

  getMetrics(): LinkedInMetric[] {
    return this.store.listMetrics(200);
  }

  addMetric(input: unknown): LinkedInMetric {
    return this.store.addMetric(input);
  }

  coach(input: unknown): LinkedInCoachResult {
    return coachPost(LinkedInCoachInputSchema.parse(input));
  }

  workspace(): LinkedInWorkspace {
    const settings = this.getSettings();
    const metrics = this.getMetrics();
    return {
      settings,
      subscription: this.store.getSubscription(),
      entitlement: this.getEntitlement(),
      plans: LINKEDIN_PLANS,
      metrics,
      report: this.weeklyReport(metrics),
      profileAudit: this.profileAudit(settings),
    };
  }

  profileAudit(settings: LinkedInSettings): LinkedInProfileAuditItem[] {
    const headline = [settings.niche, settings.audience].filter(Boolean).join(" for ");
    return [
      {
        key: "headline",
        label: "Headline names the audience and outcome",
        status: headline.length >= 30 ? "done" : "todo",
        why: "A clear headline helps a profile visitor understand the offer before scrolling.",
        suggestion: headline
          ? `Draft: ${headline}. ${settings.offer}`.slice(0, 220)
          : "Add your niche, audience and offer in Studio settings to generate a headline draft.",
      },
      {
        key: "about",
        label: "About section has a proof-backed story",
        status: settings.offer.length >= 40 ? "done" : "todo",
        why: "The About section should explain who you help, how, and what proof exists.",
        suggestion: settings.offer
          ? `Draft: I help ${settings.audience} with ${settings.niche}. ${settings.offer}`
          : "Add the offer and a concrete result or proof point; do not invent client outcomes.",
      },
      {
        key: "featured",
        label: "Featured section points to a useful next step",
        status: "todo",
        why: "Featured content converts profile visits into a conversation or a lead.",
        suggestion: "Feature a post, case study, lead magnet or booking link that matches your current offer.",
      },
      {
        key: "banner",
        label: "Banner reinforces the niche",
        status: "todo",
        why: "The banner is prime visual real estate and is usually generic.",
        suggestion: "Use a banner with your niche, a simple value statement and a real contact path.",
      },
      {
        key: "cta",
        label: "Profile has one clear follow or contact CTA",
        status: settings.goals.length > 0 ? "done" : "todo",
        why: "Followers need to know what to do next.",
        suggestion: "Pick one primary CTA: follow, book a call, join a list or send a DM.",
      },
      {
        key: "consistency",
        label: "Posting cadence is realistic and repeatable",
        status: settings.cadencePerWeek >= 3 ? "done" : "todo",
        why: "Three to five useful posts a week is a practical test cadence; daily posting is not a requirement.",
        suggestion: `Current target is ${settings.cadencePerWeek}/week. Keep it sustainable for four weeks before increasing it.`,
      },
    ];
  }

  weeklyReport(metrics: LinkedInMetric[] = this.getMetrics()): LinkedInWeeklyReport {
    const latestByPost = new Map<string, LinkedInMetric>();
    for (const metric of metrics) {
      const existing = latestByPost.get(metric.postId);
      if (!existing || Date.parse(metric.capturedAt) > Date.parse(existing.capturedAt)) {
        latestByPost.set(metric.postId, metric);
      }
    }
    const latest = [...latestByPost.values()];
    const totals = latest.reduce(
      (sum, metric) => ({
        impressions: sum.impressions + metric.impressions,
        reactions: sum.reactions + metric.reactions,
        comments: sum.comments + metric.comments,
        shares: sum.shares + metric.shares,
        followers: Math.max(sum.followers, metric.followers),
      }),
      { impressions: 0, reactions: 0, comments: 0, shares: 0, followers: 0 },
    );
    const topPosts = [...latest]
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, 5)
      .map((metric) => ({
        postId: metric.postId,
        impressions: metric.impressions,
        reactions: metric.reactions,
        comments: metric.comments,
      }));
    const actions: string[] = [];
    if (latest.length === 0) {
      actions.push("Record metrics for your last 3 LinkedIn posts to establish a baseline.");
    } else {
      if (totals.comments === 0) actions.push("Ask one genuine question in the next post and reply to every comment in the first hour.");
      if (topPosts[0]?.impressions) actions.push(`Study the top post (${topPosts[0].postId}) and reuse its hook/format next week.`);
      actions.push("Test one document carousel and compare it with a text post using your own metrics.");
    }
    return {
      generatedAt: new Date().toISOString(),
      postsTracked: latest.length,
      totals,
      topPosts,
      actions,
      source: latest.some((metric) => metric.source === "linkedin_api") ? "mixed" : "manual",
    };
  }

  recordPost(postId: string, format: string, hook: string): void {
    this.store.recordPost(postId, format, hook);
  }
}
