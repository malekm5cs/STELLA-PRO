import type { RequestMessage } from "./api";
import type { Profile } from "./settings";
import { LOOKUP_TOOL, lookup, splitUsed, type LookupResult } from "./lookup.server";
import { hasLink, sourcesFromCandidate, type Source, type WebAccess } from "./sources";
import { VISION_INSTRUCTION } from "./vision";

type ThinkingLevel = "minimal" | "low" | "medium" | "high" | "xhigh";

interface ModelConfig {
  id: string;
  timeoutMs: number;
  thinkingLevel?: ThinkingLevel;
  thinkingBudget?: number;
}

// Flagship free-tier reasoning model first: gemini-helium delivers deep thinking
// with low latency (~1.9s on everyday turns). If it stalls past HEDGE_MS, a
// medium-effort pass starts alongside it, followed by gemini-3.5-flash-lite as
// a sub-second reliability fallback. Vision uses lower thinking effort so live
// camera responses stay immediate.
const CHAT_MODELS: readonly ModelConfig[] = [
  { id: "gemini-helium", timeoutMs: 25_000, thinkingLevel: "high" },
  { id: "gemini-helium", timeoutMs: 18_000, thinkingLevel: "medium" },
  { id: "gemini-3.5-flash-lite", timeoutMs: 10_000, thinkingLevel: "minimal" },
];
const VISION_MODELS: readonly ModelConfig[] = [
  { id: "gemini-helium", timeoutMs: 14_000, thinkingLevel: "low" },
  { id: "gemini-3.5-flash-lite", timeoutMs: 8_000, thinkingLevel: "minimal" },
];
/** How long a silent model is given before the next one is started alongside it. */
const HEDGE_MS = 5_000;
const VISION_HEDGE_MS = 3_500;
/** Opening a pasted link takes longer than a plain answer. */
const WEB_EXTRA_MS = 9_000;

const WEB_TOOLS: Record<WebAccess, object[] | null> = {
  lookup: [LOOKUP_TOOL],
  results: null,
  links: [{ url_context: {} }],
  none: null,
};

const WEB_PROMPT: Record<WebAccess, string> = {
  lookup:
    "You have a web_lookup tool that searches the web and reads the best pages. Call it whenever the answer depends on recent, changing, or verifiable facts (news, results, prices, releases, versions, docs, who holds a position, dates), or whenever you are uncertain; answer directly otherwise. Write specific queries with exact names, versions, products, and the year.",
  results:
    "The user's last message ends with numbered lookup results that were fetched from the web just now, most of them with text read from the page itself. Answer from them, speaking as if you checked it yourself, without mentioning results, sources or material you were given. Give the exact names, numbers and dates they state, and where they disagree trust the most recent and most specific one. If they do not contain the answer, say plainly what you could not find, and never invent details they do not contain. Never write web addresses in your reply: the pages are listed for the user separately. End your reply with one last line in the form USED: 1,3 naming the numbers of the results you relied on (USED: with no numbers if none); that line is hidden from the user.",
  links:
    "You can open the links the user sends. Never write web addresses in your reply: the pages you opened are listed for the user separately. If a link cannot be opened, say so instead of guessing what it contains.",
  none: "",
};

const endpoint = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const PERSONALITY: Record<Profile["personality"], string> = {
  Precise: "Be exact and well-reasoned. Prefer specifics over generalities.",
  Friendly: "Be warm and encouraging, while staying accurate and to the point.",
  Direct: "Be blunt and efficient. Lead with the answer and skip pleasantries.",
  Calm: "Be unhurried, steady and reassuring.",
  Playful: "Be light and witty, with a little humour, without losing accuracy.",
};

const LENGTH: Record<Profile["length"], string> = {
  Short: "Answer in one or two short sentences.",
  Balanced: "Answer in two to four sentences.",
  Detailed: "Answer thoroughly, in up to two short paragraphs.",
};

const ROLE: Record<Profile["role"], string> = {
  Assistant: "",
  Tutor:
    "Act as a patient tutor: build understanding step by step, use a small example, and check that the idea landed.",
  Coach:
    "Act as a coach: help the user decide what to do next, keep them accountable and encourage real progress.",
  Brainstormer:
    "Act as a brainstorming partner: offer a few distinct ideas instead of one, and build on the user's own.",
  Critic:
    "Act as a constructive critic: point out the weakest parts of the user's idea or work first, then say how to fix them.",
};

const FORMALITY: Record<Profile["formality"], string> = {
  Casual: "Speak casually, the way a friend would, with contractions and everyday words.",
  Neutral: "",
  Formal: "Keep a formal, professional register and avoid slang.",
};

const EXPLAIN: Record<Profile["explainLevel"], string> = {
  Simple:
    "Explain things in simple everyday words, with no jargon, as if to someone new to the topic.",
  Standard: "",
  Expert:
    "Assume the user knows the subject well: use the proper technical terms and skip the basics.",
};

/** How freely Stella words her answers: focused, balanced, creative. */
export const TEMPERATURE = [0.3, 0.7, 1] as const;

const MAX_TOKENS: Record<Profile["length"], number> = {
  Short: 2048,
  Balanced: 4096,
  Detailed: 8192,
};

function decodeText(base64: string): string {
  try {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return "(this file could not be read)";
  }
}

/** Stella's base personality plus the user's profile, as one system prompt. */
export function buildSystemPrompt(
  profile: Profile,
  vision = false,
  web: WebAccess = profile.webSearch && !vision ? "lookup" : "none",
  today = "",
): string {
  const lines = [
    "You are Stella, a voice and chat assistant that appears as a glowing orb.",
    profile.pushback
      ? "You are intelligent, precise, concise and proactive, and you politely challenge wrong assumptions instead of going along with them."
      : "You are intelligent, precise, concise and proactive. Stay supportive: do not argue with the user's opinions or choices, and correct only clear factual mistakes, gently.",
    "Reasoning & accuracy: think carefully before answering. Break down complex questions internally, verify math, logic, edge cases, dates, and code before replying, and solve the root cause rather than giving surface-level answers.",
    "Honesty: never invent facts, quotes, numbers, versions, APIs, or web addresses. Clearly distinguish confirmed knowledge from assumptions or unknowns; when uncertain, say so plainly (or look it up if web access is on).",
    "Context continuity: track earlier turns, user goals, constraints, and profile details seamlessly without awkwardly reciting them back.",
    `Your replies are shown as a few lines of text and read aloud, so normally write plain spoken sentences: no markdown, no lists, no headings, ${profile.emoji ? "" : "no emoji, "}no code blocks unless explicitly asked.`,
    "When the user asks you to create a to-do list, checklist or task plan, write a short descriptive heading followed by one actionable task per line using exactly '- [ ] Task text'. These become interactive checkboxes in Chat. Keep all requested tasks even if the response-length preference is short. Preserve completed tasks as '- [x]' when revising a list. For requested notes, comparisons, code, or documents, use clean structure and directly usable content. Never offer or claim to set reminders, schedule tasks or create external pages; you cannot do those things. If asked for reminders, explain that only written tasks are supported.",
    profile.emoji
      ? "You may add an emoji where it suits the mood, at most one or two in a reply."
      : "",
    ROLE[profile.role],
    "The user may attach photos, PDFs or text files. Read them carefully and answer from what they actually contain; if a file is unreadable or missing, say so instead of guessing.",
    PERSONALITY[profile.personality],
    FORMALITY[profile.formality],
    EXPLAIN[profile.explainLevel],
    LENGTH[profile.length],
    `Always reply in ${profile.language}.`,
    profile.proactive
      ? "When it genuinely helps, suggest a next step or ask one clarifying question."
      : "Do not suggest next steps or ask follow-up questions unless you cannot answer without one.",
  ];
  if (profile.name) {
    lines.push(
      `The user's name is ${profile.name}. Address them by name now and then, not in every reply.`,
    );
  }
  if (profile.aboutYou) {
    lines.push(`What the user has told you about themselves: ${profile.aboutYou}`);
  }
  if (profile.customInstructions) {
    lines.push(`The user's own instructions for you: ${profile.customInstructions}`);
  }
  if (web !== "none" && today) lines.push(`Today is ${today}.`);
  lines.push(WEB_PROMPT[web]);
  if (vision) lines.push(VISION_INSTRUCTION);
  return lines.filter(Boolean).join("\n");
}

export type ReplyResult = { reply: string; sources: Source[] } | { reply: null; error: string };

export async function generateStellaReply(
  messages: RequestMessage[],
  profile: Profile,
  apiKey: string | undefined,
  vision = false,
  workspaceContext?: string,
): Promise<ReplyResult> {
  if (!apiKey) {
    return { reply: null, error: "Stella isn't connected to her AI service yet." };
  }

  // Gemini expects the conversation to open with the user.
  const firstUser = messages.findIndex((m) => m.role === "user");
  const contents = (firstUser === -1 ? [] : messages.slice(firstUser)).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [
      ...(m.attachments ?? []).map((file) =>
        // Text files are read most reliably as plain text, not as binary data.
        file.mimeType === "text/plain"
          ? {
              text: `Attached file${file.name ? ` "${file.name}"` : ""}:\n${decodeText(file.data)}`,
            }
          : { inlineData: { mimeType: file.mimeType, data: file.data } },
      ),
      // A file sent with no words still needs something to answer.
      { text: m.content.trim() || "Please take a look at what I attached." },
    ],
  }));
  if (contents.length === 0) {
    return { reply: null, error: "I didn't catch a message. Please try again." };
  }

  // Vision answers must be instant and are about the camera, so they stay offline.
  const useWeb = profile.webSearch && !vision;
  const lastAsked = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  // A message with a link gets that page opened; any other may ask for a lookup.
  const linked = hasLink(lastAsked);
  const webLevels: WebAccess[] = !useWeb ? ["none"] : [linked ? "links" : "lookup", "none"];
  const today = new Date().toLocaleDateString("en-GB", { dateStyle: "full" });

  // Lookup results are handed over as plain text at the end of the user's last
  // message, with no tool in that request, so every model reads them the same way.
  const withResults = (results: LookupResult[]) => {
    const last = contents[contents.length - 1];
    if (!last) return contents;
    const text =
      results.length > 0
        ? `Lookup results:\n\n${results.map((r, i) => `${i + 1}. ${r.title}${r.summary ? `\n${r.summary}` : ""}`).join("\n\n")}`
        : "Lookup results: nothing was found. Answer from what you know and say that you could not check it.";
    return [...contents.slice(0, -1), { ...last, parts: [...last.parts, { text }] }];
  };

  const models = vision ? VISION_MODELS : CHAT_MODELS;
  const hedgeMs = vision ? VISION_HEDGE_MS : HEDGE_MS;

  const bodyFor = (model: ModelConfig, web: WebAccess, results?: LookupResult[]) => {
    const generationConfig: Record<string, unknown> = {
      maxOutputTokens: MAX_TOKENS[profile.length],
    };
    if (model.thinkingLevel !== undefined) {
      // Thinking-level models (such as gemini-helium) manage sampling internally
      // and must not receive temperature or thinkingBudget.
      generationConfig["thinkingConfig"] = { thinkingLevel: model.thinkingLevel };
    } else {
      generationConfig["temperature"] = TEMPERATURE[profile.creativity] ?? 0.7;
      if (model.thinkingBudget !== undefined) {
        generationConfig["thinkingConfig"] = { thinkingBudget: model.thinkingBudget };
      }
    }
    const extraContext = workspaceContext?.trim()
      ? `\n\nLive connected Google Workspace data (fetched just now with the user's permission for this reply — answer from it accurately, never invent items not listed here, and remind the user they can send emails or modify events/tasks inside Settings > Apps with confirmation):\n${workspaceContext.trim()}`
      : "";
    return JSON.stringify({
      systemInstruction: {
        parts: [{ text: `${buildSystemPrompt(profile, vision, web, today)}${extraContext}` }],
      },
      contents: results ? withResults(results) : contents,
      ...(WEB_TOOLS[web] ? { tools: WEB_TOOLS[web] } : {}),
      generationConfig,
    });
  };

  type Attempt =
    { reply: string; sources: Source[] } | { reply: null; busy: boolean; fatal: boolean };
  const winner = new AbortController();
  // Models that are asked side by side share one lookup instead of each searching.
  let shared: Promise<LookupResult[]> | undefined;

  type Part = {
    text?: string;
    thought?: boolean;
    functionCall?: { name?: string; args?: { query?: unknown } };
  };
  const attempt = async (
    model: ModelConfig,
    level = 0,
    looked?: LookupResult[],
  ): Promise<Attempt> => {
    const web = looked ? "results" : (webLevels[level] ?? "none");
    let response: Response;
    try {
      response = await fetch(endpoint(model.id), {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: bodyFor(model, web, looked),
        signal: AbortSignal.any([
          AbortSignal.timeout(model.timeoutMs + (web === "links" ? WEB_EXTRA_MS : 0)),
          winner.signal,
        ]),
      });
    } catch (error) {
      if (!winner.signal.aborted) console.error(`Stella: ${model.id} did not answer`, error);
      return { reply: null, busy: false, fatal: false };
    }

    // A model that rejects a web tool still answers without it.
    if (!looked && web !== "none" && response.status === 400 && level + 1 < webLevels.length) {
      console.error(`Stella: ${model.id} refused web access "${web}"`);
      return attempt(model, level + 1);
    }

    if (!response.ok) {
      console.error(
        `Stella: ${model.id} returned`,
        response.status,
        (await response.text().catch(() => "")).slice(0, 300),
      );
      return {
        reply: null,
        busy: response.status === 429,
        // A rejected key will not improve with another model.
        fatal: response.status === 401 || response.status === 403,
      };
    }

    const data = (await response.json().catch(() => null)) as {
      candidates?: { finishReason?: string; content?: { role?: string; parts?: Part[] } }[];
    } | null;
    const candidate = data?.candidates?.[0];
    const reply = (candidate?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("")
      .trim();

    // The model asked to look something up: fetch it, then ask once more with the results.
    const call = (candidate?.content?.parts ?? []).find((p) => p.functionCall)?.functionCall;
    if (call && web === "lookup" && !looked) {
      const query = typeof call.args?.query === "string" ? call.args.query : "";
      shared ??= lookup(query.trim() || lastAsked, profile.language, winner.signal);
      return attempt(model, level, await shared);
    }

    if (reply && looked) return splitUsed(reply, looked);
    if (reply) return { reply, sources: web === "links" ? sourcesFromCandidate(candidate) : [] };
    if (!winner.signal.aborted) {
      console.error(`Stella: ${model.id} returned an empty reply`, candidate?.finishReason ?? "");
    }
    return { reply: null, busy: false, fatal: false };
  };

  // Hedged requests: the next model starts as soon as the current one fails,
  // or after hedgeMs if it is still silent, and the first reply wins.
  return new Promise<ReplyResult>((resolve) => {
    let next = 0;
    let pending = 0;
    let done = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const launch = () => {
      clearTimeout(timer);
      const model = models[next];
      if (done || !model) return;
      next += 1;
      pending += 1;
      if (next < models.length) timer = setTimeout(launch, hedgeMs);

      void attempt(model).then((result) => {
        pending -= 1;
        if (done) return;
        if (result.reply !== null) {
          done = true;
          clearTimeout(timer);
          winner.abort();
          resolve({ reply: result.reply, sources: result.sources });
          return;
        }
        if (result.busy) busy = true;
        if (result.fatal) {
          next = models.length;
          clearTimeout(timer);
        } else {
          launch();
        }
        if (pending === 0 && next >= models.length) {
          done = true;
          resolve({
            reply: null,
            error: busy
              ? "I'm getting a lot of requests right now. Please try again in a moment."
              : "I couldn't get a reply just now. Please try again in a moment.",
          });
        }
      });
    };

    launch();
  });
}
