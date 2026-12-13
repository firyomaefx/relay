import type { LinkedInCoachInput, LinkedInCoachIssue, LinkedInCoachResult, LinkedInFormat } from "./schema.js";

const AI_PHRASES = [
  "in today's fast-paced world",
  "in the ever-evolving landscape",
  "game changer",
  "unlock the power",
  "dive into",
  "leverage",
  "synergy",
  "revolutionize",
  "elevate your",
  "it is important to note",
];

const BAIT_PHRASES = [
  "comment yes",
  "comment below if",
  "like if you agree",
  "tag someone",
  "share this with",
  "agree?",
];

function words(text: string): string[] {
  return text.trim() ? text.trim().split(/\s+/) : [];
}

function countHashtags(text: string): number {
  return [...text.matchAll(/(^|\s)#[\p{L}\p{N}_]+/gu)].length;
}

/** Deterministic, explainable pre-publish coach. No generated claims. */
export function coachPost(input: LinkedInCoachInput): LinkedInCoachResult {
  const issues: LinkedInCoachIssue[] = [];
  const suggestions: string[] = [];
  const hook = input.hook.trim();
  const body = input.body.trim();
  const cta = input.cta.trim();
  const content = [hook, body, cta].filter(Boolean).join("\n\n");
  const wordCount = words(content).length;
  const hookLength = hook.length;
  const hashtags = input.hashtags.length || countHashtags(content);

  if (!hook) {
    issues.push({
      code: "hook_missing",
      severity: "high",
      message: "There is no opening hook.",
      suggestion: "Write one specific sentence that names the audience, the problem or the outcome.",
    });
  } else if (hookLength < 35) {
    issues.push({
      code: "hook_short",
      severity: "med",
      message: "The hook is very short.",
      suggestion: "Add a concrete detail: who this is for and what changes for them.",
    });
  } else if (hookLength > 220) {
    issues.push({
      code: "hook_long",
      severity: "med",
      message: "The hook is longer than a feed preview.",
      suggestion: "Move the setup into the body and keep the first two lines to one idea.",
    });
  }

  if (wordCount < 60) {
    issues.push({
      code: "body_short",
      severity: "med",
      message: "The post is short for a LinkedIn native post.",
      suggestion: "Add one concrete example, number or lesson before the CTA.",
    });
  }
  if (wordCount > 420) {
    issues.push({
      code: "body_long",
      severity: "low",
      message: "The post is long and may lose readers.",
      suggestion: "Cut repeated context and keep one core idea. A document carousel can carry the detail.",
    });
  }

  const paragraphs = body.split(/\n\s*\n/).filter((paragraph) => paragraph.trim().length > 0);
  if (paragraphs.length === 1 && wordCount > 80) {
    issues.push({
      code: "wall_of_text",
      severity: "high",
      message: "The body is one large block.",
      suggestion: "Break it into 2–5 short paragraphs with one idea per paragraph.",
    });
  }

  if (!cta) {
    issues.push({
      code: "cta_missing",
      severity: "high",
      message: "There is no clear next step.",
      suggestion: "End with one specific invitation: comment, follow, save or book.",
    });
  }

  if (input.hasExternalLink) {
    issues.push({
      code: "external_link",
      severity: "med",
      message: "The post contains an external link.",
      suggestion: "Test a native version and put the link in the first comment where appropriate. Measure both; do not assume a fixed penalty.",
    });
  }

  if (hashtags > 5) {
    issues.push({
      code: "too_many_hashtags",
      severity: "low",
      message: "More than five hashtags.",
      suggestion: "Use 1–3 relevant hashtags; irrelevant tags add noise.",
    });
  }

  const lower = content.toLowerCase();
  const aiHits = AI_PHRASES.filter((phrase) => lower.includes(phrase));
  if (aiHits.length > 0) {
    issues.push({
      code: "generic_ai_phrases",
      severity: "med",
      message: `Generic phrasing found: ${aiHits.join(", ")}.`,
      suggestion: "Replace generic phrasing with a concrete example from your own work.",
    });
  }
  const baitHits = BAIT_PHRASES.filter((phrase) => lower.includes(phrase));
  if (baitHits.length > 0) {
    issues.push({
      code: "engagement_bait",
      severity: "high",
      message: "This reads like engagement bait.",
      suggestion: "Remove forced engagement asks. Invite a genuine opinion or question instead.",
    });
  }

  const recommendedFormat: LinkedInFormat =
    input.format === "video"
      ? "video"
      : wordCount > 300
        ? "document"
        : "text";

  let score = 100;
  for (const issue of issues) score -= issue.severity === "high" ? 18 : issue.severity === "med" ? 10 : 5;
  if (hook && hookLength >= 35 && hookLength <= 220) score += 4;
  if (paragraphs.length >= 2 && paragraphs.length <= 8) score += 4;
  score = Math.max(0, Math.min(100, score));

  if (issues.length === 0) suggestions.push("Strong draft. Publish or schedule it, then reply to comments in the first hour.");
  if (recommendedFormat === "document") suggestions.push("Consider a PDF document carousel for the detailed version; keep the post itself focused.");
  if (!cta) suggestions.push("Add a specific CTA before scheduling.");

  return {
    score,
    issues,
    suggestions: [...new Set(suggestions)],
    recommendedFormat,
    wordCount,
    hookLength,
  };
}
