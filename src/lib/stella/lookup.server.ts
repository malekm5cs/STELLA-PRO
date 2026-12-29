import {
  bestPassages,
  decodeEntities,
  htmlToText,
  markdownToText,
  parseSearchHtml,
  parseSearchMarkdown,
  type SearchHit,
} from "./page-text";
import { LANGUAGES } from "./settings";
import { MAX_SOURCES, sourceHost, type Source } from "./sources";

// Stella's free web lookup, with no key or billing: a web search, recent news
// and the encyclopedia are asked side by side, then the best pages are opened
// and the passages that match the question are handed to the model.
const NEWS_RESULTS = 4;
const WIKI_RESULTS = 2;
const WEB_RESULTS = 4;
/** How many of the found pages are opened and read. */
const PAGES_TO_READ = 4;
/** Room for the matching passages of one page; four pages stay a small request. */
const PASSAGE_CHARS = 5_000;
const SEARCH_MS = 3_000;
const READ_MS = 3_000;
/** Pages are cut off here so a huge one cannot fill the server's memory. */
const MAX_PAGE_BYTES = 900_000;
const NEWS_PAGE_BYTES = 2_500_000;
/** The free reader service allows few requests, so it only rescues this many pages. */
const READER_PAGES = 2;

const BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const BOT = "StellaAssistant/1.2 (web lookup)";
/** Sites that show nothing useful without running their scripts. */
const UNREADABLE =
  /(^|\.)(youtube\.com|youtu\.be|x\.com|twitter\.com|facebook\.com|instagram\.com|tiktok\.com|linkedin\.com)$/;

export type LookupResult = Source & {
  /** What the page says about the question, given to the model. */
  summary: string;
};

type Found = LookupResult & { kind: "web" | "news" | "wiki" };
type Headline = LookupResult & { /** When it was published, 0 if unknown. */ at: number };

/** The declaration Gemini is given so it can ask for a lookup. */
export const LOOKUP_TOOL = {
  functionDeclarations: [
    {
      name: "web_lookup",
      description:
        "Searches the web, recent news and the encyclopedia, opens the best pages and returns what they say. Use it for anything recent or changing (news, sports results, prices, releases, who holds a position, dates) and for facts you are not sure about.",
      parameters: {
        type: "OBJECT",
        properties: {
          query: {
            type: "STRING",
            description:
              "Specific search keywords without question words: full names, the event or product, and the year when it matters.",
          },
        },
        required: ["query"],
      },
    },
  ],
};

function tag(item: string, name: string): string {
  const match = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(item);
  return match?.[1] ? decodeEntities(match[1]) : "";
}

/** Reads a news feed's items without an XML parser (none exists on the server). */
export function parseNewsFeed(xml: string, limit = NEWS_RESULTS): Headline[] {
  const out: Headline[] = [];
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = match[1] ?? "";
    const publisher = tag(item, "source");
    const url = tag(item, "link");
    // Headlines arrive as "Headline - Publisher".
    let title = tag(item, "title");
    if (publisher && title.endsWith(` - ${publisher}`)) {
      title = title.slice(0, -publisher.length - 3);
    }
    if (!title || !/^https?:\/\//.test(url)) continue;
    const date = tag(item, "pubDate");
    out.push({
      title,
      url,
      summary: [publisher && `Published by ${publisher}`, date && `on ${date}`]
        .filter(Boolean)
        .join(" "),
      at: Date.parse(date) || 0,
    });
    if (out.length === limit) break;
  }
  return out;
}

function languageCode(language: string): string {
  const code = LANGUAGES.find((l) => l.name === language)?.code ?? "en-US";
  return code.split("-")[0] ?? "en";
}

/** The start of a response, read piece by piece and dropped once `maxBytes` is reached. */
async function readBody(
  response: Response,
  maxBytes: number,
  onChunk?: (text: string) => boolean,
): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (bytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      const piece = decoder.decode(value, { stream: true });
      if (onChunk) {
        if (onChunk(piece)) break;
      } else {
        text += piece;
      }
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  return text;
}

async function get(
  url: string,
  signal: AbortSignal,
  ms: number,
  init: RequestInit = {},
): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    headers: { "User-Agent": BOT, ...(init.headers as Record<string, string> | undefined) },
    signal: AbortSignal.any([AbortSignal.timeout(ms), signal]),
  });
  if (!response.ok || response.status === 202) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error(`${sourceHost(url)} returned ${response.status}`);
  }
  return response;
}

async function news(query: string, lang: string, signal: AbortSignal): Promise<Found[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${lang}`;
  const xml = await readBody(await get(url, signal, SEARCH_MS), MAX_PAGE_BYTES);
  // The feed lists the best matches first; among those the newest matter most.
  return parseNewsFeed(xml, NEWS_RESULTS * 2)
    .sort((a, b) => b.at - a.at)
    .slice(0, NEWS_RESULTS)
    .map(({ title, url, summary }) => ({ title, url, summary, kind: "news" as const }));
}

async function encyclopedia(query: string, lang: string, signal: AbortSignal): Promise<Found[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: query,
    gsrlimit: String(WIKI_RESULTS),
    prop: "extracts|info",
    exintro: "1",
    explaintext: "1",
    exchars: "900",
    exlimit: String(WIKI_RESULTS),
    inprop: "url",
  });
  const response = await get(
    `https://${lang}.wikipedia.org/w/api.php?${params.toString()}`,
    signal,
    SEARCH_MS,
  );
  const data = JSON.parse(await readBody(response, MAX_PAGE_BYTES)) as {
    query?: {
      pages?: Record<
        string,
        { title?: string; extract?: string; fullurl?: string; index?: number }
      >;
    };
  };
  return Object.values(data.query?.pages ?? {})
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap((page) =>
      page.title && page.fullurl
        ? [
            {
              title: `${page.title} (Wikipedia)`,
              url: page.fullurl,
              summary: page.extract ?? "",
              kind: "wiki" as const,
            },
          ]
        : [],
    );
}

/**
 * A keyless web search. The search page is asked directly first; when it turns
 * the server away, the same page is fetched through a free reader service.
 */
async function webSearch(query: string, signal: AbortSignal): Promise<Found[]> {
  const page = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const direct = async (): Promise<SearchHit[]> => {
    const response = await get(page, signal, SEARCH_MS, { headers: { "User-Agent": BROWSER } });
    return parseSearchHtml(await readBody(response, MAX_PAGE_BYTES), WEB_RESULTS);
  };
  const viaReader = async (): Promise<SearchHit[]> => {
    const response = await get(`https://r.jina.ai/${page}`, signal, SEARCH_MS + 1_000);
    return parseSearchMarkdown(await readBody(response, MAX_PAGE_BYTES), WEB_RESULTS);
  };
  let hits = await direct().catch(() => [] as SearchHit[]);
  if (hits.length === 0 && !signal.aborted) hits = await viaReader();
  return hits.map((hit) => ({
    title: hit.title,
    url: hit.url,
    summary: hit.snippet,
    kind: "web" as const,
  }));
}

/**
 * News headlines link to a redirect page, not the article. This asks the news
 * service for the article's own address; "" when it will not say.
 */
async function articleUrl(link: string, signal: AbortSignal): Promise<string> {
  const id = /news\.google\.com\/(?:rss\/)?articles\/([^?/]+)/.exec(link)?.[1];
  if (!id) return link;
  let window = "";
  let stamp = "";
  let signature = "";
  const page = await get(`https://news.google.com/articles/${id}`, signal, READ_MS, {
    headers: { "User-Agent": BROWSER },
  });
  // The two values sit near the end of a very large page, so only a sliding
  // window of it is kept.
  await readBody(page, NEWS_PAGE_BYTES, (piece) => {
    window = (window.slice(-400) + piece).slice(-200_000);
    stamp ||= /data-n-a-ts="(\d+)"/.exec(window)?.[1] ?? "";
    signature ||= /data-n-a-sg="([^"]+)"/.exec(window)?.[1] ?? "";
    return Boolean(stamp && signature);
  });
  if (!stamp || !signature) return "";
  const request = [
    "garturlreq",
    [
      [
        "X",
        "X",
        ["X", "X"],
        null,
        null,
        1,
        1,
        "US:en",
        null,
        1,
        null,
        null,
        null,
        null,
        null,
        0,
        1,
      ],
      "X",
      "X",
      1,
      [1, 1, 1],
      1,
      1,
      null,
      0,
      0,
      null,
      0,
    ],
    id,
    Number(stamp),
    signature,
  ];
  const body = `f.req=${encodeURIComponent(
    JSON.stringify([[["Fbv4je", JSON.stringify(request), null, "generic"]]]),
  )}`;
  const answer = await get(
    "https://news.google.com/_/DotsSplashUi/data/batchexecute",
    signal,
    READ_MS,
    {
      method: "POST",
      body,
      headers: {
        "User-Agent": BROWSER,
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
      },
    },
  );
  const found = /\[\\"garturlres\\",\\"(.*?)\\"/.exec(await readBody(answer, 100_000))?.[1];
  if (!found) return "";
  const url = found.replace(/\\\\u([0-9a-f]{4})/gi, (_m, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
  return canRead(url) ? url : "";
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Only ordinary public web pages are opened. */
function canRead(url: string): boolean {
  const host = sourceHost(url);
  return (
    host.includes(".") &&
    !/^[\d.]+$/.test(host) &&
    !/\.(local|internal|localhost)$/.test(host) &&
    !UNREADABLE.test(host) &&
    !/\.(pdf|zip|mp4|mp3|jpe?g|png)(\?|$)/i.test(url)
  );
}

class Refused extends Error {}

async function pageText(url: string, query: string, signal: AbortSignal): Promise<string> {
  // The encyclopedia turns anonymous browsers away and asks tools to name themselves.
  const agent = /(^|\.)wikipedia\.org$/.test(sourceHost(url)) ? BOT : BROWSER;
  let response: Response;
  try {
    response = await get(url, signal, READ_MS, {
      headers: { "User-Agent": agent, Accept: "text/html,application/xhtml+xml" },
    });
  } catch (error) {
    throw / returned (202|401|403|429)$/.test(reason(error)) ? new Refused(reason(error)) : error;
  }
  if (!/html|text\/plain/i.test(response.headers.get("content-type") ?? "text/html")) {
    void response.body?.cancel().catch(() => undefined);
    return "";
  }
  return bestPassages(htmlToText(await readBody(response, MAX_PAGE_BYTES)), query, PASSAGE_CHARS);
}

/** A page that turns the server away is fetched through the free reader service instead. */
async function readerText(url: string, query: string, signal: AbortSignal): Promise<string> {
  const response = await get(`https://r.jina.ai/${url}`, signal, READ_MS + 1_000);
  const markdown = await readBody(response, MAX_PAGE_BYTES);
  return bestPassages(markdownToText(markdown), query, PASSAGE_CHARS);
}

/** Opens one found page; on any failure the result keeps its short summary. */
async function read(
  item: Found,
  query: string,
  signal: AbortSignal,
  reader: { left: number },
): Promise<Found> {
  try {
    const url = item.kind === "news" ? await articleUrl(item.url, signal) : item.url;
    if (!url || !canRead(url)) return item;
    const text = await pageText(url, query, signal).catch((error: unknown) => {
      if (!(error instanceof Refused) || reader.left <= 0) throw error;
      reader.left -= 1;
      return readerText(url, query, signal);
    });
    if (text.length < 200) return { ...item, url };
    // A headline keeps its publisher and date above the article's text.
    const lead = item.kind === "news" ? item.summary : "";
    return { ...item, url, summary: [lead, text].filter(Boolean).join("\n") };
  } catch (error) {
    if (!signal.aborted) {
      console.error(`Stella could not read ${sourceHost(item.url)}:`, reason(error));
    }
    return item;
  }
}

const samePage = (a: string, b: string) => {
  const key = (url: string) =>
    `${sourceHost(url)}${url
      .replace(/^[^/]*\/\/[^/]*/, "")
      .replace(/[?#].*$/, "")
      .replace(/\/$/, "")}`;
  return key(a) === key(b);
};

/** One from each kind in turn, so no single kind crowds out the others. */
export function interleave<T extends { url: string }>(lists: T[][], limit: number): T[] {
  const out: T[] = [];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let row = 0; row < longest && out.length < limit; row += 1) {
    for (const list of lists) {
      const item = list[row];
      if (!item || out.some((kept) => samePage(kept.url, item.url))) continue;
      out.push(item);
      if (out.length === limit) break;
    }
  }
  return out;
}

/** Searches, then reads the best pages; a source that fails is simply left out. */
export async function lookup(
  query: string,
  language: string,
  signal: AbortSignal,
): Promise<LookupResult[]> {
  const q = query.trim().slice(0, 200);
  if (!q) return [];
  const lang = languageCode(language);
  const quiet = (name: string, work: Promise<Found[]>) =>
    work.catch((error: unknown) => {
      if (!signal.aborted) console.error(`Stella lookup: ${name} failed:`, reason(error));
      return [] as Found[];
    });
  const [web, headlines, pages] = await Promise.all([
    quiet("web search", webSearch(q, signal)),
    quiet("news", news(q, lang, signal)),
    quiet("encyclopedia", encyclopedia(q, lang, signal)),
  ]);
  // Web results answer most questions best, so two of them lead each round.
  const found = interleave(
    [web.filter((_hit, i) => i % 2 === 0), web.filter((_hit, i) => i % 2 === 1), headlines, pages],
    MAX_SOURCES,
  );
  const reader = { left: READER_PAGES };
  const results = await Promise.all(
    found.map((item, index) => (index < PAGES_TO_READ ? read(item, q, signal, reader) : item)),
  );
  return results.map(({ title, url, summary }) => ({ title, url, summary }));
}

const USED_LINE = /\n?\s*USED:\s*([\d,\s]*)\s*$/i;

/**
 * Splits the model's hidden last line ("USED: 1,3") from the reply and keeps
 * only the results it names; with no such line every result counts as used.
 */
export function splitUsed(
  text: string,
  results: LookupResult[],
): { reply: string; sources: Source[] } {
  const all = results.map(({ title, url }) => ({ title, url }));
  const match = USED_LINE.exec(text);
  if (!match) return { reply: text.trim(), sources: all };
  const picked = new Set(
    (match[1] ?? "")
      .split(",")
      .map((n) => Number(n.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1),
  );
  return {
    reply: text.slice(0, match.index).trim(),
    sources: all.filter((_source, index) => picked.has(index + 1)),
  };
}
