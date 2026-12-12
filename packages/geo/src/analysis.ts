import type {
  EngineId,
  EngineRun,
  EngineScore,
  GeoAudit,
  GeoClient,
  GeoCitation,
  GeoLanguage,
  GeoPrompt,
  GeoSourceRank,
  LanguageScore,
} from "./schema.js";
import { ENGINE_IDS } from "./schema.js";

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff\u0b80-\u0bff]+/gi, " ").trim();
}

function domainOf(website: string): string {
  try {
    return new URL(website).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

const STOP_NAMES = new Set([
  "the",
  "and",
  "for",
  "with",
  "best",
  "top",
  "recommended",
  "recommendation",
  "service",
  "services",
  "area",
  "near",
  "you",
  "your",
  "here",
  "there",
  "this",
  "that",
  "from",
  "good",
  "great",
  "cheap",
  "trusted",
  "reliable",
  "open",
  "now",
  "today",
  "malaysia",
  "malaysian",
]);

function cleanCandidate(raw: string): string {
  return raw
    .replace(/^[\s>*\-\d.)#:]+/, "")
    .replace(/\s*[-–—:].*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extract names only from text the engine actually wrote; never invent one. */
export function extractCompetitors(answerText: string, client: GeoClient): string[] {
  const found = new Set<string>();
  const normalizedAnswer = normalize(answerText);
  const clientName = normalize(client.businessName);
  const clientDomain = domainOf(client.website);

  for (const competitor of client.competitors) {
    const normalized = normalize(competitor);
    if (normalized && normalized !== clientName && normalizedAnswer.includes(normalized)) {
      found.add(competitor.trim());
    }
  }

  for (const line of answerText.split(/\r?\n/)) {
    if (!/^\s*(?:[-*]|\d+[.)])\s+/.test(line)) continue;
    const candidate = cleanCandidate(line);
    if (!candidate || candidate.length < 3 || candidate.length > 90) continue;
    const words = candidate.split(/\s+/);
    if (words.length > 7) continue;
    if (words.every((word) => STOP_NAMES.has(word.toLowerCase()))) continue;
    const normalized = normalize(candidate);
    if (!normalized || normalized === clientName || normalized.includes(clientDomain)) continue;
    if (normalized.includes("http") || normalized.includes("www.")) continue;
    found.add(candidate);
    if (found.size >= 12) break;
  }
  return [...found].slice(0, 12);
}

export function mentionsBusiness(answerText: string, client: GeoClient): boolean {
  const haystack = normalize(answerText);
  if (!haystack) return false;
  const name = normalize(client.businessName);
  if (name && haystack.includes(name)) return true;
  const domain = domainOf(client.website);
  return Boolean(domain && haystack.includes(normalize(domain)));
}

export function rankBusiness(answerText: string, client: GeoClient, competitors: string[]): number | null {
  const haystack = normalize(answerText);
  if (!haystack) return null;
  const businessTerms = [normalize(client.businessName), normalize(domainOf(client.website))].filter(Boolean);
  const businessIndex = businessTerms.reduce((best, term) => {
    const index = term ? haystack.indexOf(term) : -1;
    return index >= 0 && (best < 0 || index < best) ? index : best;
  }, -1);
  if (businessIndex < 0) return null;
  let ahead = 0;
  for (const competitor of competitors) {
    const index = haystack.indexOf(normalize(competitor));
    if (index >= 0 && index < businessIndex) ahead += 1;
  }
  return ahead + 1;
}

export function scoreRuns(runs: EngineRun[]): {
  engineScores: EngineScore[];
  languageScores: LanguageScore[];
  overall: number | null;
  coverage: GeoAudit["coverage"];
  sourceRanking: GeoSourceRank[];
} {
  const engineScores: EngineScore[] = [];
  for (const engine of ENGINE_IDS) {
    const relevant = runs.filter((run) => run.engine === engine);
    const completed = relevant.filter((run) => run.status === "ok");
    const mentioned = completed.filter((run) => run.mentioned).length;
    engineScores.push({
      engine,
      completed: completed.length,
      unavailable: relevant.filter((run) => run.status === "unavailable").length,
      mentioned,
      score: completed.length > 0 ? mentioned / completed.length : 0,
    });
  }

  const languages = [...new Set(runs.map((run) => run.language))] as GeoLanguage[];
  const languageScores: LanguageScore[] = languages.map((language) => {
    const completed = runs.filter((run) => run.language === language && run.status === "ok");
    const mentioned = completed.filter((run) => run.mentioned).length;
    return {
      language,
      completed: completed.length,
      mentioned,
      score: completed.length > 0 ? mentioned / completed.length : 0,
    };
  });

  const completedRuns = runs.filter((run) => run.status === "ok");
  const mentionedRuns = completedRuns.filter((run) => run.mentioned);
  const overall = completedRuns.length > 0 ? mentionedRuns.length / completedRuns.length : null;

  const sourceCounts = new Map<string, { citations: number; citation: GeoCitation }>();
  for (const run of runs) {
    for (const citation of run.citations) {
      const current = sourceCounts.get(citation.domain);
      if (current) current.citations += 1;
      else sourceCounts.set(citation.domain, { citations: 1, citation });
    }
  }
  const sourceRanking: GeoSourceRank[] = [...sourceCounts.entries()]
    .map(([domain, entry]) => ({
      domain,
      citations: entry.citations,
      malaysian: entry.citation.malaysian,
      category: entry.citation.category,
    }))
    .sort((a, b) => b.citations - a.citations || a.domain.localeCompare(b.domain))
    .slice(0, 50);

  const enginesAvailable = engineScores.filter((entry) => entry.completed > 0).length;
  return {
    engineScores,
    languageScores,
    overall,
    coverage: {
      enginesTotal: ENGINE_IDS.length,
      enginesAvailable,
      runsCompleted: completedRuns.length,
      runsTotal: runs.length,
    },
    sourceRanking,
  };
}

export function engineRunFromResult(
  auditId: string,
  prompt: GeoPrompt,
  engine: EngineId,
  result: {
    status: EngineRun["status"];
    answerText: string;
    citations: GeoCitation[];
    error?: string;
  },
  startedAt: string,
  completedAt: string,
  artifactPath: string | null,
  client: GeoClient,
): EngineRun {
  const competitors = result.status === "ok" ? extractCompetitors(result.answerText, client) : [];
  return {
    id: `${auditId}_${engine}_${prompt.id}`,
    auditId,
    engine,
    promptId: prompt.id,
    prompt: prompt.text,
    language: prompt.language,
    style: prompt.style,
    intent: prompt.intent,
    status: result.status,
    mentioned: result.status === "ok" && mentionsBusiness(result.answerText, client),
    rank: result.status === "ok" ? rankBusiness(result.answerText, client, competitors) : null,
    competitors,
    citations: result.citations,
    answerText: result.answerText.slice(0, 20_000),
    artifactPath,
    error: result.error ?? null,
    startedAt,
    completedAt,
  };
}
