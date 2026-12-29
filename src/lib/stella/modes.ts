export type InteractionMode = "chat" | "voice" | "text-to-voice" | "vision";

/** Chat is intentionally silent, regardless of the saved speech preference. */
export function shouldSpeakReplies(
  mode: InteractionMode,
  voiceEnabled: boolean,
  speechSupported: boolean,
): boolean {
  return mode !== "chat" && voiceEnabled && speechSupported;
}

/** Voice and Vision are spoken; the other modes keep the message composer. */
export function allowsTyping(mode: InteractionMode): boolean {
  return mode === "chat" || mode === "text-to-voice";
}
