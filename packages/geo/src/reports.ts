import type { GeoAudit, GeoClient, GeoPitch } from "./schema.js";

export interface AuditComparison {
  previousAuditId: string | null;
  overallDelta: number | null;
  engineDeltas: Array<{ engine: string; before: number; after: number; delta: number }>;
  newCitations: string[];
  lostCitations: string[];
  competitorChanges: Array<{ name: string; before: number; after: number }>;
  direction: "improved" | "dropped" | "flat" | "baseline";
}

function citationDomains(audit: GeoAudit): Set<string> {
  return new Set(audit.sourceRanking.map((source) => source.domain));
}

export function compareAudits(previous: GeoAudit | null, current: GeoAudit): AuditComparison {
  if (!previous) {
    return {
      previousAuditId: null,
      overallDelta: null,
      engineDeltas: [],
      newCitations: [],
      lostCitations: [],
      competitorChanges: [],
      direction: "baseline",
    };
  }
  const beforeDomains = citationDomains(previous);
  const afterDomains = citationDomains(current);
  const engineDeltas = current.engineScores.map((entry) => {
    const before = previous.engineScores.find((item) => item.engine === entry.engine)?.score ?? 0;
    return { engine: entry.engine, before, after: entry.score, delta: entry.score - before };
  });
  const overallBefore = previous.overallScore ?? 0;
  const overallAfter = current.overallScore ?? 0;
  const delta = overallAfter - overallBefore;
  return {
    previousAuditId: previous.id,
    overallDelta: delta,
    engineDeltas,
    newCitations: [...afterDomains].filter((domain) => !beforeDomains.has(domain)),
    lostCitations: [...beforeDomains].filter((domain) => !afterDomains.has(domain)),
    competitorChanges: [],
    direction: delta > 0.001 ? "improved" : delta < -0.001 ? "dropped" : "flat",
  };
}

function pct(value: number | null): string {
  return value === null ? "—" : `${Math.round(value * 100)}%`;
}

export function buildReport(client: GeoClient, audit: GeoAudit, comparison: AuditComparison | null, pitch: GeoPitch | null): string {
  const ms = client.reportLanguage === "ms";
  const lines: string[] = [];
  lines.push(ms ? `# Laporan AI Visibility — ${client.businessName}` : `# AI Visibility Report — ${client.businessName}`);
  lines.push("");
  lines.push(ms ? `Audit: ${audit.id}` : `Audit: ${audit.id}`);
  lines.push(ms ? `Kawasan: ${client.area}, ${client.state}` : `Area: ${client.area}, ${client.state}`);
  lines.push(ms ? `Tarikh: ${audit.startedAt}` : `Date: ${audit.startedAt}`);
  lines.push("");
  lines.push(ms ? "## Skor utama" : "## Headline score");
  lines.push("");
  lines.push(`${ms ? "Keseluruhan" : "Overall"}: **${pct(audit.overallScore)}**`);
  lines.push(
    `${ms ? "Liputan" : "Coverage"}: ${audit.coverage.enginesAvailable}/${audit.coverage.enginesTotal} ${ms ? "enjin tersedia" : "engines available"}; ` +
      `${audit.coverage.runsCompleted}/${audit.coverage.runsTotal} ${ms ? "larian selesai" : "runs completed"}`,
  );
  lines.push("");
  lines.push(ms ? "## Skor mengikut enjin" : "## Score by engine");
  lines.push("");
  for (const engine of audit.engineScores) {
    lines.push(`- ${engine.engine}: **${pct(engine.score)}** (${engine.mentioned}/${engine.completed}; ${engine.unavailable} ${ms ? "tidak tersedia" : "unavailable"})`);
  }
  lines.push("");
  lines.push(ms ? "## Sumber yang paling banyak disebut" : "## Most-cited sources");
  lines.push("");
  if (audit.sourceRanking.length === 0) {
    lines.push(ms ? "- Tiada sitasi direkodkan." : "- No citations captured.");
  } else {
    for (const source of audit.sourceRanking.slice(0, 10)) {
      lines.push(`- ${source.domain} — ${source.citations} ${ms ? "sitasi" : "citations"}${source.malaysian ? " · Malaysia" : ""} (${source.category})`);
    }
  }
  lines.push("");
  if (comparison) {
    lines.push(ms ? "## Perbandingan mingguan" : "## Weekly comparison");
    lines.push("");
    lines.push(`- ${ms ? "Arah" : "Direction"}: **${comparison.direction}**`);
    lines.push(`- ${ms ? "Perubahan skor" : "Score change"}: ${comparison.overallDelta === null ? "—" : `${comparison.overallDelta >= 0 ? "+" : ""}${Math.round(comparison.overallDelta * 100)} pp`}`);
    lines.push(`- ${ms ? "Sitasi baharu" : "New citations"}: ${comparison.newCitations.join(", ") || "—"}`);
    lines.push(`- ${ms ? "Sitasi hilang" : "Lost citations"}: ${comparison.lostCitations.join(", ") || "—"}`);
    lines.push("");
  }
  lines.push(ms ? "## Rancangan pembaikan" : "## Fix plan");
  lines.push("");
  for (const fix of audit.fixes) {
    lines.push(`### ${fix.title} — ${fix.priority.toUpperCase()}`);
    lines.push("");
    lines.push(fix.expectedImpact);
    if (fix.notes.length > 0) lines.push(`> ${fix.notes.join(" ")}`);
    lines.push("");
    lines.push("```", fix.content.slice(0, 6000), "```", "");
  }
  if (pitch) {
    lines.push(ms ? "## Bahan pitch" : "## Pitch material");
    lines.push("");
    lines.push(pitch.evidence);
    lines.push("");
    lines.push(`Pricing: \`${pitch.pricing.setup}\` setup / \`${pitch.pricing.monthly}\` monthly`);
    lines.push("");
  }
  lines.push("---");
  lines.push(
    ms
      ? "Laporan ini hanya menggunakan respons enjin dan fakta perniagaan yang diberikan. Enjin yang tiada kunci API ditanda tidak tersedia; tiada keputusan direka."
      : "This report uses only actual engine responses and supplied business facts. Engines without API keys are marked unavailable; no result is fabricated.",
  );
  return lines.join("\n");
}

/** Asia/Kuala_Lumpur is UTC+8 year-round; next Monday 09:00 local = Monday 01:00 UTC. */
export function nextWeeklyRun(now = new Date()): string {
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 1, 0, 0, 0));
  const day = utc.getUTCDay();
  const daysUntilMonday = day === 1 ? 7 : (8 - day) % 7;
  utc.setUTCDate(utc.getUTCDate() + (daysUntilMonday === 0 ? 7 : daysUntilMonday));
  return utc.toISOString();
}
