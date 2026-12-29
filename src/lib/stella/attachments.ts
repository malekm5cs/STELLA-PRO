/** What is remembered about a file after the conversation is saved. */
export type AttachmentInfo = { name: string; mimeType: string; size: number };

/**
 * A file on a message. `data` (base64) lives only in memory for the current
 * session so Stella can keep reading the file in follow-up questions; it is
 * never written to the account or to browser storage.
 */
export type Attachment = AttachmentInfo & { data?: string };

export type AttachmentKind = "image" | "pdf" | "text";

export const MAX_ATTACHMENTS = 4;
const MB = 1024 * 1024;
/** Largest file accepted per kind, before any shrinking. */
export const MAX_BYTES: Record<AttachmentKind, number> = {
  image: 20 * MB,
  pdf: 8 * MB,
  text: 1 * MB,
};
/** Base64 characters of file data sent with one request, newest files first. */
export const REQUEST_DATA_BUDGET = 14_000_000;
/** Images are shrunk so their longest side is at most this many pixels. */
const IMAGE_MAX_SIDE = 1568;

/** The only types the AI service is sent. */
export const SENT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "text/plain",
] as const;

export const ATTACHMENT_ACCEPT =
  "image/*,application/pdf,text/plain,text/markdown,text/csv,application/json,.txt,.md,.csv,.json";

const TEXT_EXTENSIONS = ["txt", "md", "markdown", "csv", "json", "log"];

export function attachmentKind(file: { name: string; type: string }): AttachmentKind | null {
  const type = file.type.toLowerCase();
  const extension = file.name.toLowerCase().split(".").pop() ?? "";
  if (type.startsWith("image/")) return "image";
  if (type === "application/pdf" || extension === "pdf") return "pdf";
  if (type.startsWith("text/") || type === "application/json") return "text";
  if (TEXT_EXTENSIONS.includes(extension)) return "text";
  return null;
}

/** Why a file can't be attached, in words for the user, or null when it can. */
export function attachmentProblem(
  file: { name: string; type: string; size: number },
  alreadyAttached: number,
): string | null {
  if (alreadyAttached >= MAX_ATTACHMENTS) {
    return `You can attach up to ${MAX_ATTACHMENTS} files per message.`;
  }
  const kind = attachmentKind(file);
  if (!kind) return `${file.name} isn't a photo, PDF or text file.`;
  if (file.size === 0) return `${file.name} is empty.`;
  if (file.size > MAX_BYTES[kind]) {
    return `${file.name} is too large. The limit is ${formatBytes(MAX_BYTES[kind])}.`;
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / MB;
  return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`;
}

/** Name, type and size only: what is safe to save. */
export function toAttachmentInfo(items: readonly Attachment[] | undefined): AttachmentInfo[] {
  return (items ?? []).map(({ name, mimeType, size }) => ({ name, mimeType, size }));
}

/** Reads saved attachment details back, ignoring anything malformed. */
export function parseAttachmentInfo(value: unknown): AttachmentInfo[] {
  if (!Array.isArray(value)) return [];
  const out: AttachmentInfo[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const { name, mimeType, size } = item as Record<string, unknown>;
    if (typeof name !== "string" || typeof mimeType !== "string") continue;
    out.push({ name, mimeType, size: typeof size === "number" ? size : 0 });
  }
  return out.slice(0, MAX_ATTACHMENTS);
}

export function attachmentPreviewUrl(item: Attachment): string | null {
  return item.data && item.mimeType.startsWith("image/")
    ? `data:${item.mimeType};base64,${item.data}`
    : null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("unreadable"));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
}

async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  // JPEG has no transparency, so see-through areas become white, not black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("no blob"))),
      "image/jpeg",
      0.85,
    );
  });
}

/** Browser only: turns a chosen file into an attachment ready to send. */
export async function readAttachment(file: File): Promise<Attachment> {
  const kind = attachmentKind(file);
  if (kind === "image") {
    const blob = await shrinkImage(file);
    return {
      name: file.name,
      mimeType: "image/jpeg",
      size: blob.size,
      data: await blobToBase64(blob),
    };
  }
  return {
    name: file.name,
    mimeType: kind === "pdf" ? "application/pdf" : "text/plain",
    size: file.size,
    data: await blobToBase64(file),
  };
}
