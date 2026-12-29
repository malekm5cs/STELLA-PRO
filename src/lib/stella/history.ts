import type { ThreadSummary } from "./history.types";

/** Longest snippet of a message kept with its conversation. */
export const PREVIEW_MAX_CHARS = 140;
export const TITLE_MAX_LENGTH = 60;

export type ThreadGroup = { label: string; threads: ThreadSummary[] };

const DAY_MS = 86_400_000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** One line of a message, short enough to sit under a conversation's heading. */
export function previewOf(content: string, fileName?: string): string {
  const text = content.replace(/\s+/g, " ").trim();
  if (text) return text.slice(0, PREVIEW_MAX_CHARS);
  return fileName ? `Sent ${fileName}`.slice(0, PREVIEW_MAX_CHARS) : "";
}

/** True when the search words all appear in the heading or the snippet. */
export function matchesSearch(thread: ThreadSummary, search: string): boolean {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${thread.title} ${thread.preview}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

function dayLabel(updatedAt: string, now: Date): string {
  const days = Math.round((startOfDay(now) - startOfDay(new Date(updatedAt))) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days <= 7) return "Last 7 days";
  if (days <= 30) return "Last 30 days";
  return "Older";
}

/**
 * Splits the history into sections: pinned conversations first, then by how
 * recently each was used. The order inside a section is the order given.
 */
export function groupThreads(threads: ThreadSummary[], search: string, now: Date): ThreadGroup[] {
  const groups: ThreadGroup[] = [];
  const add = (label: string, thread: ThreadSummary) => {
    const group = groups.find((g) => g.label === label);
    if (group) group.threads.push(thread);
    else groups.push({ label, threads: [thread] });
  };
  const shown = threads.filter((thread) => matchesSearch(thread, search));
  for (const thread of shown) if (thread.pinned) add("Pinned", thread);
  for (const thread of shown) if (!thread.pinned) add(dayLabel(thread.updatedAt, now), thread);
  return groups;
}

/** "Just now", "12 min ago", "3 hr ago", "Yesterday", then a short date. */
export function relativeTime(value: string, now: Date, locale?: string): string {
  const date = new Date(value);
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (days <= 0) return `${Math.floor(minutes / 60)} hr ago`;
  if (days === 1) return "Yesterday";
  if (days < 7) return new Intl.DateTimeFormat(locale, { weekday: "long" }).format(date);
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  }).format(date);
}

export function messageCountLabel(count: number): string {
  if (count <= 0) return "Empty";
  return count === 1 ? "1 message" : `${count} messages`;
}
