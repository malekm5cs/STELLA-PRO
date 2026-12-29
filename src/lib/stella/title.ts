// Rules for the headings Stella writes for conversations. The call to her AI
// service lives in title.server.ts; this file is safe to import anywhere.

/** A heading is written once a conversation has this many messages. */
export const TITLE_MIN_MESSAGES = 2;
/** It is rewritten once, when the conversation has grown to this many. */
export const TITLE_REFRESH_AT = 6;
/** How many opening messages the heading is written from. */
export const TITLE_SAMPLE = 8;
export const TITLE_MAX_CHARS = 48;

/**
 * `basis` is how many messages the current heading was written from
 * (0 = Stella has not written one yet).
 */
export function needsTitle(basis: number, messageCount: number): boolean {
  if (messageCount < TITLE_MIN_MESSAGES) return false;
  if (basis <= 0) return true;
  return basis < TITLE_REFRESH_AT && messageCount >= TITLE_REFRESH_AT;
}

/** Turns the model's raw answer into a tidy one-line heading, or null. */
export function cleanTitle(raw: string): string | null {
  let title = (raw.split("\n").find((line) => line.trim()) ?? "")
    .replace(/[*_#`]+/g, "")
    .replace(/^\s*(title|heading)\s*[:\-–]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, "")
    .replace(/[.!,;:\s]+$/, "")
    .trim();
  if (title.length > TITLE_MAX_CHARS) {
    const cut = title.slice(0, TITLE_MAX_CHARS + 1);
    const space = cut.lastIndexOf(" ");
    title = (space > 16 ? cut.slice(0, space) : cut.slice(0, TITLE_MAX_CHARS)).replace(
      /[.!,;:\s]+$/,
      "",
    );
  }
  return title.length >= 2 ? title : null;
}

export type TitleMessage = { role: "user" | "assistant"; content: string; files?: string[] };

/** The opening of the conversation as plain text for the heading request. */
export function titleTranscript(messages: TitleMessage[]): string {
  return messages
    .slice(0, TITLE_SAMPLE)
    .map((m) => {
      const files = m.files?.length ? ` [attached: ${m.files.join(", ")}]` : "";
      const text = m.content.replace(/\s+/g, " ").trim().slice(0, 400);
      return `${m.role === "user" ? "User" : "Stella"}: ${text}${files}`;
    })
    .join("\n");
}
