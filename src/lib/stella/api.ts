import { REQUEST_DATA_BUDGET } from "./attachments";
import { generateReply } from "./reply.functions";
import type { ChatMessage, Profile } from "./settings";
import { cleanSources, type Source } from "./sources";

/** How many recent messages are sent as context with each request. */
export const MAX_CONTEXT_MESSAGES = 20;

export type RequestFile = { name: string; mimeType: string; data: string };
export type RequestMessage = {
  role: ChatMessage["role"];
  content: string;
  attachments?: RequestFile[] | undefined;
};
export type StellaRequest = {
  messages: RequestMessage[];
  profile: Profile;
  /** Present only for Vision mode, where the newest image is the live camera view. */
  vision?: true;
  /** Ephemeral live context fetched from connected Google Workspace apps for this turn only. */
  workspaceContext?: string;
};

/** What Stella answered, with the web pages she used (often none). */
export type StellaReply = { reply: string; sources: Source[] };

/** An error whose message is safe and friendly enough to show under the orb. */
export class StellaError extends Error {}

/**
 * The recent messages plus the files still held in memory. Files are added
 * newest first until REQUEST_DATA_BUDGET is used up, so an old large file
 * drops out of context instead of making the request too big to send.
 */
export function buildRequest(
  messages: ChatMessage[],
  profile: Profile,
  vision = false,
  workspaceContext = "",
): StellaRequest {
  const recent = messages.slice(-MAX_CONTEXT_MESSAGES);
  let budget = REQUEST_DATA_BUDGET;
  const files = new Map<number, RequestFile[]>();
  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const kept: RequestFile[] = [];
    for (const item of recent[i]?.attachments ?? []) {
      if (!item.data || item.data.length > budget) continue;
      budget -= item.data.length;
      kept.push({ name: item.name.slice(0, 200), mimeType: item.mimeType, data: item.data });
    }
    if (kept.length > 0) files.set(i, kept);
  }
  const trimmedContext = workspaceContext.trim().slice(0, 12_000);
  return {
    messages: recent.map(({ role, content }, i) => {
      const attachments = files.get(i);
      return attachments ? { role, content, attachments } : { role, content };
    }),
    profile,
    ...(vision ? { vision: true as const } : {}),
    ...(trimmedContext ? { workspaceContext: trimmedContext } : {}),
  };
}

export function getApiUrl(): string {
  const url: unknown = import.meta.env["VITE_STELLA_API_URL"];
  return typeof url === "string" ? url.trim() : "";
}

/**
 * Sends { messages, profile } and resolves with the reply text and its sources.
 * By default this goes to Stella's built-in server function, which holds the
 * Gemini key. Setting VITE_STELLA_API_URL sends the same JSON to an external
 * endpoint (for example a Cloudflare Worker) that returns { reply, sources? } instead.
 * No API key ever lives in the browser.
 */
export async function askStella(
  messages: ChatMessage[],
  profile: Profile,
  signal?: AbortSignal,
  vision = false,
  workspaceContext = "",
): Promise<StellaReply> {
  const url = getApiUrl();
  if (!url) {
    let result: Awaited<ReturnType<typeof generateReply>>;
    try {
      result = await generateReply({
        data: buildRequest(messages, profile, vision, workspaceContext),
        ...(signal ? { signal } : {}),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new StellaError("I couldn't reach my AI service. Check your connection and try again.");
    }
    if (result.reply === null) throw new StellaError(result.error);
    return { reply: result.reply, sources: result.sources };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildRequest(messages, profile, vision, workspaceContext)),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new StellaError("I couldn't reach my AI service. Check your connection and try again.");
  }

  if (!response.ok) {
    throw new StellaError("I couldn't get a reply just now. Please try again in a moment.");
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  const reply = data && typeof data === "object" ? (data as { reply?: unknown }).reply : null;
  if (typeof reply !== "string" || !reply.trim()) {
    throw new StellaError("That reply came back empty. Please try again.");
  }
  return {
    reply: reply.trim(),
    sources: cleanSources((data as { sources?: unknown }).sources),
  };
}
