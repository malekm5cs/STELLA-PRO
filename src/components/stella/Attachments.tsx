import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { useRef } from "react";

import {
  ATTACHMENT_ACCEPT,
  MAX_ATTACHMENTS,
  attachmentPreviewUrl,
  formatBytes,
  type Attachment,
} from "@/lib/stella/attachments";
import { cn } from "@/lib/utils";

function kindLabel(item: Attachment) {
  if (item.mimeType.startsWith("image/")) return "Photo";
  if (item.mimeType === "application/pdf") return "PDF";
  return "Text";
}

function Thumb({ item, className }: { item: Attachment; className?: string }) {
  const preview = attachmentPreviewUrl(item);
  return (
    <span className={cn("stella-attach-thumb", className)} data-kind={kindLabel(item)}>
      {preview ? (
        <img src={preview} alt="" width={36} height={36} />
      ) : item.mimeType.startsWith("image/") ? (
        <ImageIcon className="size-4" aria-hidden />
      ) : item.mimeType === "application/pdf" ? (
        <span className="text-[9px] font-bold tracking-wide" aria-hidden>
          PDF
        </span>
      ) : (
        <FileText className="size-4" aria-hidden />
      )}
    </span>
  );
}

type AttachButtonProps = {
  onFiles: (files: File[]) => void;
  busy: boolean;
  count: number;
  className?: string;
};

/** The paperclip: opens the file picker and shows how many files are waiting. */
export function AttachButton({ onFiles, busy, count, className }: AttachButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const full = count >= MAX_ATTACHMENTS;
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        className="hidden"
        tabIndex={-1}
        aria-hidden
        data-testid="attach-input"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy || full}
        aria-busy={busy}
        aria-label={
          full
            ? `Attachment limit reached (${MAX_ATTACHMENTS} files)`
            : count > 0
              ? `Attach another file (${count} attached)`
              : "Attach a photo, PDF or text file"
        }
        title={full ? `Up to ${MAX_ATTACHMENTS} files per message` : "Attach a photo, PDF or text"}
        data-busy={busy}
        data-active={count > 0}
        className={cn("stella-attach", className)}
      >
        <Paperclip className="stella-attach-icon size-4" aria-hidden />
        {count > 0 ? (
          <span key={count} className="stella-attach-count" aria-hidden>
            {count}
          </span>
        ) : null}
      </button>
    </>
  );
}

type TrayProps = {
  items: Attachment[];
  onRemove: (index: number) => void;
  className?: string;
};

/** Files waiting to be sent, each removable. */
export function AttachmentTray({ items, onRemove, className }: TrayProps) {
  if (items.length === 0) return null;
  return (
    <ul className={cn("stella-attach-tray", className)} aria-label="Files to send">
      {items.map((item, index) => (
        <li
          key={`${item.name}-${item.size}-${index}`}
          className="stella-attach-chip"
          style={{ animationDelay: `${index * 50}ms` }}
        >
          <Thumb item={item} />
          <span className="min-w-0">
            <span className="block truncate text-xs font-medium text-foreground">{item.name}</span>
            <span className="block text-[10px] text-muted-foreground">
              {kindLabel(item)} · {formatBytes(item.size)}
            </span>
          </span>
          <button
            type="button"
            onClick={() => onRemove(index)}
            aria-label={`Remove ${item.name}`}
            className="stella-attach-remove"
          >
            <X className="size-3" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Files shown on a sent message. Photos still in memory show as pictures. */
export function MessageAttachments({ items, align }: { items: Attachment[]; align: "start" | "end" }) {
  if (items.length === 0) return null;
  return (
    <ul
      className={cn("stella-attach-sent", align === "end" && "justify-end")}
      aria-label="Attached files"
    >
      {items.map((item, index) => {
        const preview = attachmentPreviewUrl(item);
        return preview ? (
          <li key={index} className="stella-attach-photo" title={item.name}>
            <img src={preview} alt={item.name} />
          </li>
        ) : (
          <li key={index} className="stella-attach-chip" data-static>
            <Thumb item={item} />
            <span className="min-w-0">
              <span className="block truncate text-xs font-medium text-foreground">
                {item.name}
              </span>
              <span className="block text-[10px] text-muted-foreground">
                {kindLabel(item)}
                {item.size > 0 ? ` · ${formatBytes(item.size)}` : ""}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Shown while files are dragged over the window. */
export function DropOverlay({ active }: { active: boolean }) {
  return (
    <div className="stella-drop" data-active={active} aria-hidden={!active}>
      <div className="stella-drop-card">
        <span className="stella-drop-icon">
          <Paperclip className="size-6" aria-hidden />
        </span>
        <p className="text-base font-semibold tracking-[-0.01em] text-foreground">
          Drop to attach
        </p>
        <p className="text-xs text-muted-foreground">Photos, PDFs and text files</p>
      </div>
    </div>
  );
}
