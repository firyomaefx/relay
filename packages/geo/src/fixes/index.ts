import type { GeoAudit, GeoClient, GeoFix, GeoPrompt } from "../schema.js";

const TYPE_BY_SERVICE: Array<{ pattern: RegExp; type: string }> = [
  { pattern: /dental|dentist|gigi/i, type: "Dentist" },
  { pattern: /clinic|klinik|doctor|medical|doktor/i, type: "MedicalClinic" },
  { pattern: /aircon|aircond|hvac|penghawa/i, type: "HVACBusiness" },
  { pattern: /electric|elektrik|wiring/i, type: "Electrician" },
  { pattern: /plumb|paip|sink|pipe/i, type: "Plumber" },
  { pattern: /renovation|renovate|kontraktor|contractor|interior/i, type: "HomeAndConstructionBusiness" },
  { pattern: /bengkel|workshop|car repair|auto|kereta/i, type: "AutoRepair" },
  { pattern: /tuition|tuisyen|tutor|education|sekolah/i, type: "EducationalOrganization" },
  { pattern: /restaurant|makan|food|cafe|kafe|kedai makan/i, type: "Restaurant" },
  { pattern: /salon|barber|hair|rambut|beauty/i, type: "HairSalon" },
  { pattern: /property|hartanah|real estate|agent|ejen/i, type: "RealEstateAgent" },
];

function schemaType(client: GeoClient): string {
  if (client.schemaType) return client.schemaType;
  return TYPE_BY_SERVICE.find((entry) => entry.pattern.test(client.service))?.type ?? "LocalBusiness";
}

function scope(client: GeoClient): string {
  return client.businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "business";
}

function faqAnswer(prompt: GeoPrompt, client: GeoClient): string {
  const contact = client.phone ? ` WhatsApp ${client.phone}.` : " Contact us through the website or Facebook Page.";
  switch (prompt.language) {
    case "ms":
      return `Untuk ${prompt.text.replace(/\?$/, "")}, ${client.businessName} di ${client.area}, ${client.state} menyediakan ${client.service}. Harga bergantung pada skop kerja; sila tanya harga terkini sebelum tempah.${contact}${client.halalCertified === true ? " Pensijilan halal hanya dinyatakan jika bukti disediakan oleh perniagaan." : ""}`;
    case "zh":
      return `关于“${prompt.text}”，${client.businessName} 位于 ${client.area}, ${client.state}，提供 ${client.service}。价格视工作范围而定，请先询问最新报价。${client.phone ? `WhatsApp ${client.phone}。` : "请通过网站或 Facebook 专页联系。"} `;
    case "ta":
      return `“${prompt.text}” பற்றி, ${client.area}, ${client.state} இல் உள்ள ${client.businessName} ${client.service} வழங்குகிறது. விலை வேலையின் அளவைப் பொறுத்தது; முன்பதிவுக்கு முன் தற்போதைய விலையைக் கேளுங்கள்.${client.phone ? ` WhatsApp ${client.phone}.` : ""}`;
    default:
      return `For “${prompt.text}”, ${client.businessName} in ${client.area}, ${client.state} provides ${client.service}. Pricing depends on the scope of work; ask for a current quote before booking.${contact}`;
  }
}

export function buildJsonLd(client: GeoClient, prompts: GeoPrompt[], audit: GeoAudit): GeoFix {
  const type = schemaType(client);
  const sameAs = [client.facebookUrl, client.instagramUrl, client.googleMapsUrl, client.wazeUrl].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  const notes: string[] = [];
  const address: Record<string, string> = { "@type": "PostalAddress", addressCountry: "MY", addressRegion: client.state };
  if (client.addressLine) address.streetAddress = client.addressLine;
  else notes.push("Add the street address before publishing; it was not supplied.");
  if (client.postcode) address.postalCode = client.postcode;
  else notes.push("Add the 5-digit postcode before publishing; it was not supplied.");
  if (!client.phone) notes.push("Add a business phone number before publishing; it was not supplied.");
  if (!client.priceRangeRM) notes.push("Add a priceRange in RM only after confirming the client's pricing; no price was invented.");

  const localBusiness: Record<string, unknown> = {
    "@type": type,
    "@id": `${client.website.replace(/\/+$/, "")}#business`,
    name: client.businessName,
    url: client.website,
    description: `${client.service} in ${client.area}, ${client.state}.`,
    address,
    areaServed: [
      { "@type": "AdministrativeArea", name: client.area },
      { "@type": "AdministrativeArea", name: client.state },
    ],
    sameAs,
    inLanguage: client.languages,
    ...(client.phone ? { telephone: client.phone } : {}),
    ...(client.priceRangeRM ? { priceRange: client.priceRangeRM } : {}),
    ...(client.openingHours && client.openingHours.length > 0 ? { openingHours: client.openingHours } : {}),
  };

  const faqPage: Record<string, unknown> = {
    "@type": "FAQPage",
    "@id": `${client.website.replace(/\/+$/, "")}#faq`,
    inLanguage: client.languages,
    mainEntity: prompts.slice(0, 20).map((prompt) => ({
      "@type": "Question",
      name: prompt.text,
      acceptedAnswer: { "@type": "Answer", text: faqAnswer(prompt, client) },
    })),
  };

  return {
    id: `fix_jsonld_${audit.id}`,
    kind: "jsonld",
    title: "LocalBusiness + FAQPage JSON-LD",
    priority: "high",
    expectedImpact: "Makes business facts machine-readable for search and AI crawlers.",
    content: JSON.stringify({ "@context": "https://schema.org", "@graph": [localBusiness, faqPage] }, null, 2),
    notes,
  };
}

export function buildFaqPage(client: GeoClient, prompts: GeoPrompt[], audit: GeoAudit): GeoFix {
  const lang = client.languages.includes("ms") ? "ms" : "en";
  const heading = lang === "ms" ? "Soalan Lazim" : "Frequently Asked Questions";
  const lines = [`# ${heading} — ${client.businessName}`, "", `Kawasan: ${client.area}, ${client.state}`, ""];
  for (const prompt of prompts) {
    lines.push(`## ${prompt.text}`, "", faqAnswer(prompt, client), "");
  }
  lines.push(
    "## Nota",
    "",
    "Semua jawapan di atas hanya menggunakan fakta yang diberikan oleh perniagaan. Tiada harga, pensijilan halal, atau dakwaan kesihatan direka.",
  );
  return {
    id: `fix_faq_${audit.id}`,
    kind: "faq",
    title: "FAQ page content (BM/EN/Chinese)",
    priority: "high",
    expectedImpact: "Gives engines direct answers to the 20 buyer-intent questions.",
    content: lines.join("\n"),
    notes: [
      "Set hreflang en-MY, ms-MY and zh-MY only for the languages the business actually serves.",
      "Replace the contact instruction with the real booking link when available.",
    ],
  };
}

export function buildLlms(client: GeoClient, audit: GeoAudit): GeoFix {
  const lines = [
    `# ${client.businessName}`,
    "",
    `> ${client.service} in ${client.area}, ${client.state}, Malaysia.`,
    "",
    "## About",
    `${client.businessName} provides ${client.service} for customers in ${client.area} and nearby areas in ${client.state}.`,
    "",
    "## Contact",
    `- Website: ${client.website}`,
    `- Facebook: ${client.facebookUrl}`,
    `- Instagram: ${client.instagramUrl}`,
    `- Google Maps: ${client.googleMapsUrl}`,
    ...(client.phone ? [`- Phone: ${client.phone}`] : []),
    "",
    "## Areas served",
    `- ${client.area}, ${client.state}`,
    "",
    "## Languages",
    `- ${client.languages.join(", ")}`,
    "",
    "## Important",
    "Prices, opening hours, halal certification and health claims are only stated on the website when the business has supplied and verified them.",
  ];
  return {
    id: `fix_llms_${audit.id}`,
    kind: "llms",
    title: "llms.txt (English + Bahasa Malaysia)",
    priority: "med",
    expectedImpact: "Gives AI systems a concise, accurate business summary.",
    content: lines.join("\n"),
    notes: ["Create a Bahasa Malaysia version for businesses that serve BM-first customers."],
  };
}

export function buildRobots(audit: GeoAudit): GeoFix {
  const agents = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Google-Extended", "CCBot"];
  const content = [
    "# Allow AI crawlers to read public business pages.",
    ...agents.flatMap((agent) => [`User-agent: ${agent}`, "Allow: /", ""]),
    "User-agent: *",
    "Allow: /",
  ].join("\n");
  return {
    id: `fix_robots_${audit.id}`,
    kind: "robots",
    title: "robots.txt AI crawler rules",
    priority: "med",
    expectedImpact: "Removes accidental blocks on legitimate AI crawlers.",
    content,
    notes: ["robots.txt only controls compliant crawlers; it is not an access-control mechanism."],
  };
}

export function buildGbp(client: GeoClient): GeoFix {
  const checklist = [
    `[ ] Set primary category for ${client.service}`,
    "[ ] Add all relevant secondary categories",
    "[ ] Add services and descriptions",
    "[ ] Upload real photos of the business, team and work",
    "[ ] Add opening hours and holiday hours",
    "[ ] Add the website, Facebook, Instagram and Google Maps links",
    "[ ] Seed Q&A with real questions already supplied by the business",
    "[ ] Reply to reviews in BM and English without inventing facts",
    "[ ] Confirm name, address and phone match the website and directories",
    client.halalCertified === true
      ? "[ ] Upload the halal certificate only if the client supplied a valid certificate"
      : "[ ] Do not claim halal certification unless the client supplies proof",
  ];
  return {
    id: `fix_gbp_${client.businessName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
    kind: "gbp",
    title: "Google Business Profile checklist",
    priority: "high",
    expectedImpact: "Improves local entity confidence and citation consistency.",
    content: checklist.join("\n"),
    notes: ["Complete only with verified business facts; never add fake reviews or testimonials."],
  };
}

export function buildListings(client: GeoClient, audit: GeoAudit): GeoFix {
  const cited = new Set(audit.sourceRanking.filter((source) => source.malaysian).map((source) => source.domain));
  const suggestions = [
    { domain: "google.com", action: "Google Business Profile — complete categories, services and NAP" },
    { domain: "facebook.com", action: "Facebook Page — complete about, services and location" },
    { domain: "instagram.com", action: "Instagram business profile — link and location consistency" },
    { domain: "mudah.my", action: cached(cited, "mudah.my") ? "Mudah — create or update a listing" : "Mudah — consider a listing if the service is transactional" },
    { domain: "carousell.com", action: "Carousell — list the service or products where appropriate" },
    { domain: "yellowpages.my", action: "Yellow Pages Malaysia — claim and complete the listing" },
    { domain: "tripadvisor.com", action: "TripAdvisor — only for eligible F&B/hospitality businesses" },
  ];
  const lines = [
    `# Listing plan — ${client.businessName}`,
    "",
    "Sources already cited by an engine are marked [cited].",
    "",
    ...suggestions.map((entry) => `- [${cited.has(entry.domain) ? "cited" : "gap"}] ${entry.action}`),
    "",
    "## Cited Malaysian domains",
    ...(audit.sourceRanking.length > 0
      ? audit.sourceRanking.filter((source) => source.malaysian).map((source) => `- ${source.domain} (${source.citations} citations)`)
      : ["- None captured; do not invent listings."]),
  ];
  return {
    id: `fix_listings_${audit.id}`,
    kind: "listing",
    title: "Malaysian listing plan",
    priority: "med",
    expectedImpact: "Builds the third-party mentions engines already trust.",
    content: lines.join("\n"),
    notes: ["Only create listings where the client can maintain accurate NAP data."],
  };
}

function cached(cited: Set<string>, domain: string): boolean {
  return cited.has(domain);
}

export function buildFixes(client: GeoClient, prompts: GeoPrompt[], audit: GeoAudit): GeoFix[] {
  return [
    buildJsonLd(client, prompts, audit),
    buildFaqPage(client, prompts, audit),
    buildLlms(client, audit),
    buildRobots(audit),
    buildGbp(client),
    buildListings(client, audit),
  ];
}
