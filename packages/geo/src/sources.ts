import type { GeoCitation } from "./schema.js";

const KNOWN: Array<{ pattern: RegExp; category: string }> = [
  { pattern: /(^|\.)google\.[a-z.]+$/i, category: "Google Business Profile" },
  { pattern: /(^|\.)facebook\.com$/i, category: "Facebook" },
  { pattern: /(^|\.)instagram\.com$/i, category: "Instagram" },
  { pattern: /(^|\.)lowyat\.net$/i, category: "Lowyat forum" },
  { pattern: /(^|\.)carousell\.[a-z.]+$/i, category: "Carousell" },
  { pattern: /(^|\.)mudah\.my$/i, category: "Mudah" },
  { pattern: /(^|\.)hungrygowhere\.[a-z.]+$/i, category: "Hungry GoWhere" },
  { pattern: /(^|\.)tripadvisor\.[a-z.]+$/i, category: "TripAdvisor" },
  { pattern: /(^|\.)yellowpages\.my$/i, category: "Yellow Pages Malaysia" },
  { pattern: /(^|\.)foursquare\.com$/i, category: "Foursquare" },
  { pattern: /(^|\.)thestar\.com\.my$/i, category: "Malaysian news" },
  { pattern: /(^|\.)malaymail\.com$/i, category: "Malaysian news" },
  { pattern: /(^|\.)bernama\.com$/i, category: "Malaysian news" },
  { pattern: /(^|\.)nst\.com\.my$/i, category: "Malaysian news" },
  { pattern: /(^|\.)freemalaysiatoday\.com$/i, category: "Malaysian news" },
  { pattern: /(^|\.)sinarharian\.com\.my$/i, category: "Malaysian news" },
  { pattern: /(^|\.)orientaldaily\.com\.my$/i, category: "Malaysian news" },
  { pattern: /(^|\.)theedgemalaysia\.com$/i, category: "Malaysian news" },
  { pattern: /(^|\.)propertyguru\.com\.my$/i, category: "Property portal" },
  { pattern: /(^|\.)iproperty\.com\.my$/i, category: "Property portal" },
];

function domainOf(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function classifyDomain(domain: string): { malaysian: boolean; category: string } {
  const known = KNOWN.find((entry) => entry.pattern.test(domain));
  const malaysian = domain.endsWith(".my") || domain.endsWith(".com.my") || known?.category.startsWith("Malaysian") === true;
  return { malaysian, category: known?.category ?? (malaysian ? "Malaysian source" : "Other source") };
}

export function citationFromUrl(raw: string, title?: string): GeoCitation | null {
  const domain = domainOf(raw);
  if (!domain) return null;
  const classified = classifyDomain(domain);
  return {
    url: raw,
    ...(title ? { title } : {}),
    domain,
    malaysian: classified.malaysian,
    category: classified.category,
  };
}

export function citationsFromUrls(urls: Iterable<string>): GeoCitation[] {
  const seen = new Set<string>();
  const result: GeoCitation[] = [];
  for (const raw of urls) {
    const citation = citationFromUrl(raw);
    if (!citation || seen.has(citation.domain + citation.url)) continue;
    seen.add(citation.domain + citation.url);
    result.push(citation);
  }
  return result;
}
