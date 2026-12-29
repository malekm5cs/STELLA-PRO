import type { Attachment } from "./attachments";

/** What a tap on "What do you see?" asks, and how it reads in the history. */
export const VISION_ASK = "What do you see?";
/** Name shown in the conversation for a camera frame. */
export const VISION_FRAME_NAME = "Camera view";
/** Choices, in seconds, for how often Stella looks while she keeps watching. */
export const VISION_INTERVALS = [4, 6, 10, 15] as const;
const VISION_INTERVAL_DEFAULT = 6;

/** How long Stella waits, while idle, between looks; unknown values fall back to 6s. */
export function watchIntervalMs(seconds: number): number {
  const allowed = (VISION_INTERVALS as readonly number[]).includes(seconds);
  return (allowed ? seconds : VISION_INTERVAL_DEFAULT) * 1000;
}
/** Keep watching switches itself off after this long, to limit AI usage. */
export const VISION_WATCH_LIMIT_MS = 5 * 60_000;
/** Frames are shrunk so the longest side is at most this many pixels. */
const FRAME_MAX_SIDE = 768;

/** The word Stella answers with when nothing new is worth saying. */
const SKIP = "SKIP";

/** Sent on her own while watching; never shown or saved as a user message. */
export const VISION_WATCH_PROMPT = `Keep watching. In one or two short sentences, tell me what is new or interesting in view right now. If nothing meaningful has changed since your last comment, reply with exactly: ${SKIP}`;

/** The first look after "Keep watching" is switched on always gets a comment. */
export const VISION_WATCH_FIRST_PROMPT =
  "Start watching. In one or two short sentences, tell me what you see right now.";

/** True when a keep-watching reply means "nothing new", so Stella stays quiet. */
export function isSkipReply(reply: string): boolean {
  return (
    reply
      .trim()
      .replace(/[.!"'`*]/g, "")
      .toUpperCase() === SKIP
  );
}

/** Added to Stella's instructions whenever a request comes from Vision mode. */
export const VISION_INSTRUCTION =
  "You are looking through the user's camera right now. The newest attached image is the live view at this moment; earlier views are gone, so rely on your earlier words for what you saw before. Speak naturally as someone seeing it live: say what is actually there, read visible text when it matters, and never mention images, photos, frames or attachments. If the view is too dark, blurry or blocked to make out, say so plainly.";

export function frameSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, FRAME_MAX_SIDE / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Browser only: the camera's current picture as an attachment, or null if it has none yet. */
export function captureFrame(video: HTMLVideoElement | null): Attachment | null {
  if (!video || video.readyState < 2 || video.videoWidth === 0) return null;
  const { width, height } = frameSize(video.videoWidth, video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, 0, 0, width, height);
  const url = canvas.toDataURL("image/jpeg", 0.72);
  const data = url.slice(url.indexOf(",") + 1);
  if (!data) return null;
  return {
    name: VISION_FRAME_NAME,
    mimeType: "image/jpeg",
    size: Math.round((data.length * 3) / 4),
    data,
  };
}
