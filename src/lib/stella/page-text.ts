// Pure helpers that turn fetched web pages into short, relevant text for Stella.
// No parser library: none of them runs on the server, and the pages are only read.

export type SearchHit = { title: string; url: string; snippet: string };

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

const codePoint = (value: number) =>
  Number.isInteger(value) && value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : "";

export function decodeEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => codePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, code: string) => codePoint(Number(code)))
    .replace(/&([a-z]+);/gi, (match, name: string) => NAMED[name.toLowerCase()] ?? match)
    .trim();
}

// Attribute values may hold ">" themselves, so quoted parts are skipped as a whole.
const TAG = /<(?:"[^"]*"|'[^']*'|[^'">])*>/g;

const stripTags = (html: string) =>
  decodeEntities(html.replace(TAG, "")).replace(/\s+/g, " ").trim();

const NOISE =
  /<(script|style|noscript|svg|template|iframe|nav|footer|aside|form|button|select|figure|header)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

function region(html: string, name: string): string {
  const open = html.search(new RegExp(`<${name}\\b`, "i"));
  const close = html.toLowerCase().lastIndexOf(`</${name}`);
  return open !== -1 && close > open ? html.slice(open, close) : "";
}

function toLines(html: string): string[] {
  const text = decodeEntities(
    html
      .replace(/<\/t[dh]\s*>/gi, " | ")
      .replace(
        /<br\s*\/?>|<\/(p|div|li|tr|h[1-6]|section|table|ul|ol|blockquote|dd|dt)\s*>/gi,
        "\n",
      )
      .replace(TAG, " "),
  );
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw
      .replace(/\s+/g, " ")
      .replace(/(\| )+\|/g, "|")
      .replace(/^\s*\|\s*|\s*\|\s*$/g, "")
      .trim();
    // Menus, buttons and captions are short; table rows are short but hold the facts.
    const keep =
      line.length >= 40 ||
      (line.length >= 12 && line.includes("|")) ||
      (line.length >= 20 && /\d/.test(line));
    if (!keep || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines;
}

/** The readable text of a page, one paragraph or table row per line. */
export function htmlToText(html: string): string {
  const clean = html.replace(/<!--[\s\S]*?-->/g, "").replace(NOISE, " ");
  for (const name of ["article", "main"]) {
    const lines = toLines(region(clean, name));
    if (lines.join("\n").length >= 600) return lines.join("\n");
  }
  return toLines(region(clean, "body") || clean).join("\n");
}

/** The readable lines of a page that a reader service returned as Markdown. */
export function markdownToText(markdown: string): string {
  const body = markdown.split(/^Markdown Content:\s*$/m)[1] ?? markdown;
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const raw of body.split("\n")) {
    const line = raw
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*_`#>]+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^\s*\|\s*|\s*\|\s*$/g, "")
      .trim();
    const keep =
      line.length >= 40 ||
      (line.length >= 12 && line.includes("|") && /[\p{L}\p{N}]/u.test(line)) ||
      (line.length >= 20 && /\d/.test(line));
    if (!keep || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines.join("\n");
}

const STOP = new Set(
  "the and for with from that this what when who whom whose which where how why are was were has have had will did does about into than then them they you your our not but can its".split(
    " ",
  ),
);

/** The words of a query that are worth matching against a page. */
export function queryTerms(query: string): string[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(words)].filter((word) => !STOP.has(word));
}

const MAX_LINE = 500;

/**
 * The opening of a page, the lines that best match the query with the lines
 * around them, then as much of the rest as fits: in page order, within `maxChars`.
 */
export function bestPassages(text: string, query: string, maxChars: number): string {
  const lines = text
    .split("\n")
    .filter(Boolean)
    .map((line) => (line.length > MAX_LINE ? `${line.slice(0, MAX_LINE)}…` : line));
  const terms = queryTerms(query);
  const scores = lines.map((line) => {
    const low = line.toLowerCase();
    return terms.reduce((sum, term) => sum + (low.includes(term) ? 1 : 0), 0);
  });
  const order = lines
    .map((_line, index) => index)
    .sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0) || a - b);

  const picked = new Set<number>();
  let used = 0;
  const take = (index: number) => {
    const line = lines[index];
    if (line === undefined || picked.has(index) || used + line.length > maxChars) return;
    picked.add(index);
    used += line.length + 1;
  };
  // The opening lines say what the page is; then the best matches with their neighbours.
  for (let index = 0; index < lines.length && used < Math.min(600, maxChars / 4); index += 1) {
    take(index);
  }
  for (const index of order) {
    if ((scores[index] ?? 0) === 0 || used >= maxChars - 40) break;
    take(index - 1);
    take(index);
    take(index + 1);
  }
  // Whatever room is left goes to the rest of the page from the top, so a short
  // page or a results table is handed over whole.
  for (let index = 0; index < lines.length && used < maxChars - 40; index += 1) take(index);
  return [...picked]
    .sort((a, b) => a - b)
    .map((index) => lines[index])
    .join("\n");
}

function realUrl(href: string): string {
  const full = href.startsWith("//") ? `https:${href}` : href;
  try {
    const parsed = new URL(full);
    // Results link through a redirect that carries the real address.
    const target = parsed.hostname.endsWith("duckduckgo.com")
      ? parsed.searchParams.get("uddg")
      : full;
    if (!target || !/^https?:\/\//.test(target)) return "";
    return new URL(target).hostname.endsWith("duckduckgo.com") ? "" : target;
  } catch {
    return "";
  }
}

function addHit(out: SearchHit[], title: string, href: string, snippet: string) {
  const url = realUrl(href);
  if (!url || !title || out.some((hit) => hit.url === url)) return;
  out.push({ title, url, snippet });
}

/** Results from the search page's HTML. */
export function parseSearchHtml(html: string, limit: number): SearchHit[] {
  const out: SearchHit[] = [];
  const blocks = html.split(/<div[^>]*class="[^"]*\bresult\b[^"]*"/i).slice(1);
  for (const block of blocks) {
    const link = /<a\b([^>]*\bresult__a\b[^>]*)>([\s\S]*?)<\/a>/i.exec(block);
    const href = /href="([^"]+)"/i.exec(link?.[1] ?? "")?.[1];
    if (!link || !href) continue;
    const snippet = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(block)?.[1];
    addHit(out, stripTags(link[2] ?? ""), decodeEntities(href), stripTags(snippet ?? ""));
    if (out.length === limit) break;
  }
  return out;
}

const plain = (markdown: string) =>
  markdown
    .replace(/\*\*/g, "")
    .replace(/\\([[\]()*_])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

/** Results from the same search page after a reader service turned it into Markdown. */
export function parseSearchMarkdown(markdown: string, limit: number): SearchHit[] {
  const out: SearchHit[] = [];
  const sections = markdown.split(/^## /m).slice(1);
  for (const section of sections) {
    const head = /^\[(.+?)\]\((\S+?)\)/.exec(section);
    if (!head?.[1] || !head[2]) continue;
    // The snippet is the last linked line that is neither an image nor the address.
    let snippet = "";
    for (const match of section.matchAll(/^\[([^!\]][^\]]{30,})\]\(\S+\)\s*$/gm)) {
      const text = plain(match[1] ?? "");
      if (!/^(https?:\/\/|www\.)?\S+$/.test(text)) snippet = text;
    }
    addHit(out, plain(head[1]), head[2], snippet);
    if (out.length === limit) break;
  }
  return out;
}
