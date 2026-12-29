/** A web page Stella used for a reply, shown under it and saved with it. */
export type Source = { title: string; url: string };

export const MAX_SOURCES = 6;
const MAX_TITLE = 120;
const MAX_URL = 2000;

/** How Stella may use the web for one reply. */
export type WebAccess = "lookup" | "results" | "links" | "none";

/** "www.example.com/page" -> "example.com"; "" when the address is not a web link. */
export function sourceHost(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Keeps only real web links, once each, with a readable title. */
export function cleanSources(value: unknown): Source[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const { title, url } = item as Record<string, unknown>;
    if (typeof url !== "string" || url.length > MAX_URL) continue;
    const host = sourceHost(url);
    if (!host || seen.has(url)) continue;
    seen.add(url);
    const name = typeof title === "string" ? title.trim().slice(0, MAX_TITLE) : "";
    out.push({ title: name || host, url });
    if (out.length === MAX_SOURCES) break;
  }
  return out;
}

/** The pages Gemini opened for one answer. */
export function sourcesFromCandidate(candidate: unknown): Source[] {
  if (!candidate || typeof candidate !== "object") return [];
  const { groundingMetadata, urlContextMetadata } = candidate as {
    groundingMetadata?: { groundingChunks?: { web?: { uri?: unknown; title?: unknown } }[] };
    urlContextMetadata?: {
      urlMetadata?: { retrievedUrl?: unknown; urlRetrievalStatus?: unknown }[];
    };
  };
  const found: { title: unknown; url: unknown }[] = [];
  for (const chunk of groundingMetadata?.groundingChunks ?? []) {
    if (chunk?.web) found.push({ title: chunk.web.title, url: chunk.web.uri });
  }
  for (const page of urlContextMetadata?.urlMetadata ?? []) {
    if (page?.urlRetrievalStatus === "URL_RETRIEVAL_STATUS_SUCCESS") {
      found.push({ title: "", url: page.retrievedUrl });
    }
  }
  return cleanSources(found);
}

/** True when a message holds a web address Stella could open. */
export function hasLink(text: string): boolean {
  return /https?:\/\/[^\s]+\.[^\s]+/i.test(text);
}
