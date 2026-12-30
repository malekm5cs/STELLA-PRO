import { cleanTitle, titleTranscript, type TitleMessage } from "./title";

// Smart and fast: gemini-helium at minimal effort produces sharper, more
// specific headings in under a second, with gemini-3.5-flash-lite as fallback.
const MODELS: readonly {
  id: string;
  timeoutMs: number;
  thinkingLevel: "minimal" | "low";
}[] = [
  { id: "gemini-helium", timeoutMs: 8_000, thinkingLevel: "minimal" },
  { id: "gemini-3.5-flash-lite", timeoutMs: 6_000, thinkingLevel: "minimal" },
];

const INSTRUCTION = [
  "You write headings for saved conversations between a user and an assistant called Stella.",
  "Reply with one heading of two to five words that names what the conversation is about, specific enough to tell it apart from other conversations.",
  "Write it in the language the user writes in, in sentence case.",
  "Name the topic, not the act of asking: no 'Question about', 'Help with', 'Chat', 'Conversation' or 'User asks'.",
  "If the conversation is only a greeting or small talk, describe it plainly, for example 'Quick hello'.",
  "No quotation marks, no emoji, no ending punctuation, and nothing but the heading.",
].join("\n");

/** Asks the AI service for a short heading; null when it could not write one. */
export async function generateThreadTitle(
  messages: TitleMessage[],
  apiKey: string | undefined,
): Promise<string | null> {
  if (!apiKey || messages.length === 0) return null;
  const transcript = titleTranscript(messages);

  for (const model of MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: INSTRUCTION }] },
            contents: [{ role: "user", parts: [{ text: `Conversation:\n${transcript}` }] }],
            generationConfig: {
              maxOutputTokens: 120,
              thinkingConfig: { thinkingLevel: model.thinkingLevel },
            },
          }),
          signal: AbortSignal.timeout(model.timeoutMs),
        },
      );
      if (!response.ok) {
        console.error(`Stella heading: ${model.id} returned`, response.status);
        if (response.status === 401 || response.status === 403) return null;
        continue;
      }
      const data = (await response.json().catch(() => null)) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
      } | null;
      const title = cleanTitle(
        (data?.candidates?.[0]?.content?.parts ?? [])
          .filter((p) => !p.thought && typeof p.text === "string")
          .map((p) => p.text)
          .join(""),
      );
      if (title) return title;
    } catch (error) {
      console.error(
        `Stella heading: ${model.id} did not answer`,
        error instanceof Error ? error.name : "unknown error",
      );
    }
  }
  return null;
}
