import { describe, expect, it } from "vitest";

import {
  groupThreads,
  matchesSearch,
  messageCountLabel,
  previewOf,
  PREVIEW_MAX_CHARS,
  relativeTime,
} from "@/lib/stella/history";
import type { ThreadSummary } from "@/lib/stella/history.types";

const now = new Date(2026, 11, 16, 21, 30);
const at = (daysAgo: number, hour = 12) => new Date(2026, 11, 16 - daysAgo, hour).toISOString();

const thread = (id: string, patch: Partial<ThreadSummary> = {}): ThreadSummary => ({
  id,
  title: `Conversation ${id}`,
  createdAt: at(0),
  updatedAt: at(0),
  pinned: false,
  preview: "",
  messageCount: 2,
  ...patch,
});

describe("history sections", () => {
  it("puts pinned conversations first, then sorts the rest by how recent they are", () => {
    const groups = groupThreads(
      [
        thread("a"),
        thread("b", { updatedAt: at(1) }),
        thread("c", { updatedAt: at(3) }),
        thread("d", { updatedAt: at(20), pinned: true }),
        thread("e", { updatedAt: at(20) }),
        thread("f", { updatedAt: at(90) }),
      ],
      "",
      now,
    );
    expect(groups.map((g) => [g.label, g.threads.map((t) => t.id).join("")])).toEqual([
      ["Pinned", "d"],
      ["Today", "a"],
      ["Yesterday", "b"],
      ["Last 7 days", "c"],
      ["Last 30 days", "e"],
      ["Older", "f"],
    ]);
  });

  it("counts a conversation from late last night as yesterday, not today", () => {
    const groups = groupThreads([thread("a", { updatedAt: at(1, 23) })], "", now);
    expect(groups[0]?.label).toBe("Yesterday");
  });

  it("searches the heading and the latest message, ignoring capitals", () => {
    const trip = thread("a", { title: "Trip to Luxor", preview: "Book the night train" });
    expect(matchesSearch(trip, "luxor")).toBe(true);
    expect(matchesSearch(trip, "TRAIN trip")).toBe(true);
    expect(matchesSearch(trip, "flight")).toBe(false);
    expect(groupThreads([trip, thread("b")], "luxor", now)).toHaveLength(1);
  });
});

describe("history row details", () => {
  it("keeps one short line of the latest message", () => {
    expect(previewOf("  Hello\n\nthere  ")).toBe("Hello there");
    expect(previewOf("x".repeat(500))).toHaveLength(PREVIEW_MAX_CHARS);
    expect(previewOf("", "notes.pdf")).toBe("Sent notes.pdf");
  });

  it("describes when a conversation was last used", () => {
    expect(relativeTime(new Date(now.getTime() - 20_000).toISOString(), now)).toBe("Just now");
    expect(relativeTime(new Date(now.getTime() - 12 * 60_000).toISOString(), now)).toBe(
      "12 min ago",
    );
    expect(relativeTime(at(0, 18), now)).toBe("3 hr ago");
    expect(relativeTime(at(1), now)).toBe("Yesterday");
    expect(relativeTime(at(40), now, "en-US")).toBe("Nov 6");
  });

  it("labels the number of messages", () => {
    expect(messageCountLabel(0)).toBe("Empty");
    expect(messageCountLabel(1)).toBe("1 message");
    expect(messageCountLabel(14)).toBe("14 messages");
  });
});
