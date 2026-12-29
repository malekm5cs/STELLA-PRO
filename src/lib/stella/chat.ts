import type { ChatMessage } from "./settings";

export const CHAT_TEXT_SIZE_LABELS = ["Small", "Medium", "Large"] as const;
export const CHAT_TEXT_SIZE_PX = [14, 15, 17] as const;
export const CHAT_SPACINGS = ["Comfortable", "Compact"] as const;
export type ChatSpacing = (typeof CHAT_SPACINGS)[number];

export const CHAT_SUGGESTIONS = [
  "Help me plan my day",
  "Explain something simply",
  "Give me a fresh idea",
  "Make me a to-do list",
] as const;

/**
 * What the Enter key does in the chat message box. Shift+Enter always adds a line.
 * With "Enter to send" off, Enter adds a line and Ctrl/Cmd+Enter sends.
 */
export function enterKeyAction(
  enterToSend: boolean,
  keys: { shift: boolean; mod: boolean },
): "send" | "newline" {
  if (keys.shift) return "newline";
  if (enterToSend) return "send";
  return keys.mod ? "send" : "newline";
}

export function conversationToText(messages: ChatMessage[], userName: string): string {
  const name = userName.trim() || "You";
  return messages
    .map((m) => {
      const files = (m.attachments ?? []).map((a) => a.name).join(", ");
      const sources = (m.sources ?? []).map((s) => `- ${s.title}: ${s.url}`).join("\n");
      const body = [
        m.content,
        files ? `[Attached: ${files}]` : "",
        sources ? `Sources:\n${sources}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return `${m.role === "user" ? name : "Stella"}: ${body}`;
    })
    .join("\n\n");
}
