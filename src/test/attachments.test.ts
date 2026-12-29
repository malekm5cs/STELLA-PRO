import { describe, expect, it } from "vitest";

import { buildRequest } from "@/lib/stella/api";
import {
  MAX_ATTACHMENTS,
  REQUEST_DATA_BUDGET,
  attachmentKind,
  attachmentProblem,
  parseAttachmentInfo,
  toAttachmentInfo,
} from "@/lib/stella/attachments";
import { conversationToText } from "@/lib/stella/chat";
import { DEFAULT_SETTINGS, toProfile, type ChatMessage } from "@/lib/stella/settings";

const MB = 1024 * 1024;
const profile = toProfile(DEFAULT_SETTINGS);

describe("attachments", () => {
  it("accepts photos, PDFs and text files only", () => {
    expect(attachmentKind({ name: "a.png", type: "image/png" })).toBe("image");
    expect(attachmentKind({ name: "a.pdf", type: "application/pdf" })).toBe("pdf");
    expect(attachmentKind({ name: "notes.md", type: "" })).toBe("text");
    expect(attachmentKind({ name: "song.mp3", type: "audio/mpeg" })).toBeNull();
    expect(attachmentProblem({ name: "song.mp3", type: "audio/mpeg", size: 10 }, 0)).toContain(
      "isn't a photo, PDF or text file",
    );
  });

  it("allows at most four files per message", () => {
    const file = { name: "a.png", type: "image/png", size: 10 };
    expect(MAX_ATTACHMENTS).toBe(4);
    expect(attachmentProblem(file, 3)).toBeNull();
    expect(attachmentProblem(file, 4)).toContain("up to 4 files");
  });

  it("rejects files over the size limit for their kind", () => {
    expect(
      attachmentProblem({ name: "a.pdf", type: "application/pdf", size: 8 * MB }, 0),
    ).toBeNull();
    expect(
      attachmentProblem({ name: "a.pdf", type: "application/pdf", size: 8 * MB + 1 }, 0),
    ).toContain("too large");
    expect(attachmentProblem({ name: "a.txt", type: "text/plain", size: 0 }, 0)).toContain("empty");
  });

  it("saves only the name, type and size, never the file contents", () => {
    const info = toAttachmentInfo([
      { name: "a.png", mimeType: "image/jpeg", size: 12, data: "QUJD" },
    ]);
    expect(info).toEqual([{ name: "a.png", mimeType: "image/jpeg", size: 12 }]);
    expect(
      parseAttachmentInfo([{ name: "a.png", mimeType: "image/jpeg", size: 12 }, 5, null]),
    ).toEqual(info);
    expect(parseAttachmentInfo("nope")).toEqual([]);
  });

  it("sends file contents with their message and leaves saved-only files out", () => {
    const messages: ChatMessage[] = [
      {
        role: "user",
        content: "From history",
        attachments: [{ name: "old.pdf", mimeType: "application/pdf", size: 5 }],
      },
      { role: "assistant", content: "Ok" },
      {
        role: "user",
        content: "",
        attachments: [{ name: "a.png", mimeType: "image/jpeg", size: 3, data: "QUJD" }],
      },
    ];
    const body = buildRequest(messages, profile);
    expect(body.messages[0]).toEqual({ role: "user", content: "From history" });
    expect(body.messages[2]).toEqual({
      role: "user",
      content: "",
      attachments: [{ name: "a.png", mimeType: "image/jpeg", data: "QUJD" }],
    });
  });

  it("drops the oldest file contents once a request would be too large", () => {
    const big = "A".repeat(REQUEST_DATA_BUDGET - 10);
    const messages: ChatMessage[] = [
      {
        role: "user",
        content: "first",
        attachments: [{ name: "old.pdf", mimeType: "application/pdf", size: 1, data: big }],
      },
      { role: "assistant", content: "Ok" },
      {
        role: "user",
        content: "second",
        attachments: [{ name: "new.pdf", mimeType: "application/pdf", size: 1, data: big }],
      },
    ];
    const body = buildRequest(messages, profile);
    expect(body.messages[0]?.attachments).toBeUndefined();
    expect(body.messages[2]?.attachments).toHaveLength(1);
  });

  it("lists attached file names in copied and exported conversations", () => {
    const text = conversationToText(
      [
        {
          role: "user",
          content: "Summarise this",
          attachments: [{ name: "report.pdf", mimeType: "application/pdf", size: 1 }],
        },
      ],
      "Malek",
    );
    expect(text).toBe("Malek: Summarise this\n[Attached: report.pdf]");
  });
});
