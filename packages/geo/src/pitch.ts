import type { EngineRun, GeoAudit, GeoClient, GeoPitch, GeoPitchMessage } from "./schema.js";

function trimExcerpt(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length > 420 ? `${cleaned.slice(0, 420)}…` : cleaned;
}

function displayCompetitors(competitors: string[]): string {
  return competitors.slice(0, 3).filter(Boolean).join(", ");
}

/**
 * Build pitch copy from an actual missing-business run. If no engine returned a
 * usable response, the pitch is still generated but explicitly says there is no
 * verified proof yet — it never invents a competitor or a quote.
 */
export function buildPitch(client: GeoClient, audit: GeoAudit, runs: EngineRun[]): GeoPitch {
  const missing = runs.find(
    (run) => run.status === "ok" && !run.mentioned && run.answerText.trim().length > 20,
  );
  const competitors = missing?.competitors ?? [];
  const names = displayCompetitors(competitors);
  const evidence = missing
    ? `Engine: ${missing.engine}. Prompt: “${missing.prompt}”. The business was not mentioned. Actual response excerpt: “${trimExcerpt(missing.answerText)}”`
    : "No engine returned a usable response yet. Run an audit with a configured engine before sending a pitch; do not claim a missing mention without proof.";

  const messages: GeoPitchMessage[] = [];
  const competitorLineMs = names
    ? `Dia recommend ${names}, bukan ${client.businessName}.`
    : `Dia tak sebut ${client.businessName} langsung.`;
  const competitorLineEn = names
    ? `It recommended ${names}, not ${client.businessName}.`
    : `It did not mention ${client.businessName} at all.`;
  const competitorLineManglish = names
    ? `Dia recommend ${names}, bukan ${client.businessName}.`
    : `Dia tak mention ${client.businessName} langsung.`;

  const ms = [
    `Boss, saya test tanya ${missing?.engine ?? "AI"} “${missing?.prompt ?? `${client.service} terbaik di ${client.area}`}”. ${competitorLineMs} Saya boleh tolong betulkan visibility ${client.businessName} dalam ChatGPT, Perplexity, Gemini dan Grok. Setup {PRICE_SETUP_RM}, bulanan {PRICE_MONTHLY_RM}. Nak saya tunjuk report dulu?`,
    `Hi bos, saya buat semakan AI untuk ${client.service} di ${client.area}. ${competitorLineMs} Bukan salah produk, cuma AI belum nampak bisnes bos. Saya ada plan — setup {PRICE_SETUP_RM}, retainer {PRICE_MONTHLY_RM} sebulan. Boleh saya share sample?`,
  ];
  const en = [
    `Hi boss, I tested ${missing?.engine ?? "AI"} with “${missing?.prompt ?? `best ${client.service} in ${client.area}`}”. ${competitorLineEn} I can help fix ${client.businessName}'s visibility across ChatGPT, Perplexity, Gemini and Grok. Setup {PRICE_SETUP_RM}, monthly {PRICE_MONTHLY_RM}. Want to see the report first?`,
    `Hi, I ran a quick AI visibility check for ${client.service} in ${client.area}. ${competitorLineEn} The issue is not your service — the engines just are not citing you yet. I have a fix plan: setup {PRICE_SETUP_RM}, retainer {PRICE_MONTHLY_RM}/month. Can I send a sample?`,
  ];
  const manglish = [
    `Boss, I test ask ${missing?.engine ?? "AI"} “${missing?.prompt ?? `best ${client.service} in ${client.area}`}”. ${competitorLineManglish} I can help make ${client.businessName} show up in ChatGPT, Perplexity, Gemini and Grok. Setup {PRICE_SETUP_RM}, monthly {PRICE_MONTHLY_RM}. Want see the report first?`,
    `Boss, quick check — ask AI about ${client.service} in ${client.area}, ${competitorLineManglish} Not your service problem, just AI never cite you yet. I got fix plan: {PRICE_SETUP_RM} setup, {PRICE_MONTHLY_RM} monthly. Nak sample?`,
  ];

  for (const text of ms) messages.push({ channel: "whatsapp", language: "ms", text });
  for (const text of en) messages.push({ channel: "whatsapp", language: "en", text });
  for (const text of manglish) messages.push({ channel: "whatsapp", language: "manglish", text });
  for (const text of ms.slice(0, 1)) messages.push({ channel: "instagram", language: "ms", text });
  for (const text of en.slice(0, 1)) messages.push({ channel: "instagram", language: "en", text });
  for (const text of manglish.slice(0, 1)) messages.push({ channel: "messenger", language: "manglish", text });

  return {
    evidence,
    evidenceRunId: missing?.id ?? null,
    competitors,
    messages,
    pricing: { setup: "{PRICE_SETUP_RM}", monthly: "{PRICE_MONTHLY_RM}" },
  };
}
