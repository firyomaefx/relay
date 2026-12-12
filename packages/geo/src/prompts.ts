import type { GeoClientInput, GeoLanguage, GeoPrompt, PromptIntent, PromptStyle } from "./schema.js";

interface Template {
  text: string;
  intent: PromptIntent;
}

const STANDARD: Record<Exclude<GeoLanguage, never>, Template[]> = {
  en: [
    { text: "best {service} in {area}", intent: "discovery" },
    { text: "{service} near me in {area}", intent: "near_me" },
    { text: "cheap but good {service} in {area}", intent: "cheap_good" },
    { text: "how much does {service} cost in {area}", intent: "price" },
    { text: "trusted {service} in {area} with good reviews", intent: "trust" },
    { text: "recommended {service} in {area} for a family", intent: "discovery" },
    { text: "same day {service} in {area}", intent: "urgent" },
    { text: "which {service} in {area} is worth the price", intent: "price" },
    { text: "best {service} in {area} for a small business", intent: "discovery" },
    { text: "is there a reliable {service} in {area}", intent: "trust" },
  ],
  ms: [
    { text: "{service} terbaik di {area}", intent: "discovery" },
    { text: "{service} berhampiran saya di {area}", intent: "near_me" },
    { text: "kedai {service} murah di {area}", intent: "cheap_good" },
    { text: "berapa harga {service} di {area}", intent: "price" },
    { text: "{service} yang boleh dipercayai di {area}", intent: "trust" },
    { text: "mana nak cari {service} di {area}", intent: "discovery" },
    { text: "{service} area {area} yang power", intent: "cheap_good" },
    { text: "{service} untuk rumah di {area}", intent: "discovery" },
    { text: "{service} segera di {area}", intent: "urgent" },
    { text: "servis {service} di {area} ada warranty", intent: "trust" },
  ],
  zh: [
    { text: "{area} 最好的 {service} 推荐", intent: "discovery" },
    { text: "{area} 附近 {service} 哪家好", intent: "near_me" },
    { text: "{area} {service} 价格多少", intent: "price" },
    { text: "{area} 靠谱的 {service} 推荐", intent: "trust" },
    { text: "{area} 便宜的 {service} 哪家好", intent: "cheap_good" },
    { text: "{area} 今天可以上的 {service}", intent: "urgent" },
    { text: "{area} 家庭用的 {service} 推荐", intent: "discovery" },
    { text: "{area} {service} 有保家的吗", intent: "trust" },
  ],
  ta: [
    { text: "{area} சிறந்த {service} பரிந்துரை", intent: "discovery" },
    { text: "{area} அருகில் {service} எங்கே", intent: "near_me" },
    { text: "{area} {service} விலை எவ்வளவு", intent: "price" },
    { text: "{area} நம்பகமான {service} பரிந்துரை", intent: "trust" },
    { text: "{area} மலிவான {service} எங்கே", intent: "cheap_good" },
    { text: "{area} இன்றே {service} கிடைக்குமா", intent: "urgent" },
    { text: "{area} குடும்பத்திற்கான {service}", intent: "discovery" },
    { text: "{area} {service} உத்தரவாதம் உண்டா", intent: "trust" },
  ],
};

const MANGLISH: Template[] = [
  { text: "any recommendation {service} in {area}?", intent: "discovery" },
  { text: "{service} area {area} yang power?", intent: "cheap_good" },
  { text: "best {service} in {area} ah?", intent: "discovery" },
  { text: "cheap cheap {service} in {area}?", intent: "cheap_good" },
  { text: "{service} in {area} can trust or not?", intent: "trust" },
  { text: "how much {service} in {area} now?", intent: "price" },
];

const QUALIFIERS: Record<GeoLanguage, string[]> = {
  en: ["", " with good reviews", " open on weekends", " for urgent jobs", " with a warranty"],
  ms: ["", " yang ada review bagus", " buka hujung minggu", " untuk kerja segera", " yang ada warranty"],
  zh: ["", " 评价好的", " 周末有开", " 急单也可以", " 有保家的"],
  ta: ["", " நல்ல விமர்சனங்களுடன்", " வார இறுதியில் திறந்திருக்கும்", " அவசர வேலைக்கு", " உத்தரவாதத்துடன்"],
};

const HALAL: Record<"en" | "ms", Template> = {
  en: { text: "halal certified {service} in {area}", intent: "halal" },
  ms: { text: "{service} halal di {area}", intent: "halal" },
};

function fill(template: string, input: GeoClientInput): string {
  return template
    .replaceAll("{service}", input.service)
    .replaceAll("{area}", input.area)
    .replaceAll("{state}", input.state)
    .trim();
}

function key(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff\u0b80-\u0bff]+/gi, " ").trim();
}

/**
 * Deterministic 20-prompt builder. It never invents a price, halal claim or
 * location fact; it asks the engine a question in the client's language mix.
 */
export function buildPrompts(input: GeoClientInput): GeoPrompt[] {
  const selected: Array<{ template: Template; language: GeoLanguage; style: PromptStyle }> = [];
  const languages = [...new Set(input.languages)];
  const add = (template: Template, language: GeoLanguage, style: PromptStyle): void => {
    selected.push({ template, language, style });
  };

  for (const language of languages) {
    for (const template of STANDARD[language]) {
      add(template, language, "standard");
    }
  }

  if ((languages.includes("en") || languages.includes("ms")) && selected.length < 20) {
    for (const template of MANGLISH) add(template, languages.includes("ms") ? "ms" : "en", "manglish");
  }

  if (input.halalCertified === true) {
    if (languages.includes("en")) add(HALAL.en, "en", "standard");
    if (languages.includes("ms")) add(HALAL.ms, "ms", "standard");
  }

  const unique: Array<{ template: Template; language: GeoLanguage; style: PromptStyle }> = [];
  const seen = new Set<string>();
  const pushUnique = (entry: { template: Template; language: GeoLanguage; style: PromptStyle }): void => {
    if (unique.length >= 20) return;
    const text = fill(entry.template.text, input);
    const normalized = key(text);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    unique.push(entry);
  };

  for (const entry of selected) pushUnique(entry);

  // Fill to exactly 20 with natural qualifier variants from active languages.
  if (unique.length < 20) {
    outer: for (const qualifier of [0, 1, 2, 3, 4]) {
      for (const language of languages) {
        for (const template of STANDARD[language]) {
          const suffix = QUALIFIERS[language][qualifier] ?? "";
          if (!suffix) continue;
          const qualified = { ...template, text: `${template.text}${suffix}` };
          pushUnique({ template: qualified, language, style: "standard" });
          if (unique.length >= 20) break outer;
        }
      }
    }
  }

  // A client with only zh/ta can still need more; add trust/price qualifiers
  // repeatedly from the same language until 20 unique prompts exist.
  let variant = 0;
  while (unique.length < 20 && variant < 100) {
    const language = languages[variant % languages.length]!;
    const templates = STANDARD[language];
    const template = templates[variant % templates.length]!;
    const qualifier = QUALIFIERS[language][variant % QUALIFIERS[language].length] ?? "";
    const text = `${fill(template.text, input)}${qualifier}${variant >= 20 ? ` (${variant + 1})` : ""}`;
    const normalized = key(text);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      unique.push({ template: { ...template, text }, language, style: "standard" });
    }
    variant += 1;
  }

  return unique.slice(0, 20).map((entry, index) => ({
    id: `prompt_${index + 1}`,
    text: fill(entry.template.text, input),
    language: entry.language,
    style: entry.style,
    intent: entry.template.intent,
  }));
}
