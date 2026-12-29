import { describe, expect, it } from "vitest";

import { conversationToText } from "@/lib/stella/chat";
import { MAX_SOURCES, cleanSources, hasLink, sourceHost } from "@/lib/stella/sources";

describe("sources", () => {
  it("keeps only real web links, once each", () => {
    expect(
      cleanSources([
        { title: "A", url: "https://a.example/page" },
        { title: "A again", url: "https://a.example/page" },
        { title: "Script", url: "javascript:alert(1)" },
        { title: "No address" },
        "nonsense",
      ]),
    ).toEqual([{ title: "A", url: "https://a.example/page" }]);
  });

  it("names an untitled page by its site and caps the list", () => {
    expect(cleanSources([{ url: "https://www.example.com/x" }])).toEqual([
      { title: "example.com", url: "https://www.example.com/x" },
    ]);
    const many = Array.from({ length: 20 }, (_, i) => ({ url: `https://site${i}.example/` }));
    expect(cleanSources(many)).toHaveLength(MAX_SOURCES);
  });

  it("recognises a link in a message", () => {
    expect(hasLink("look at https://example.com/a please")).toBe(true);
    expect(hasLink("no link here.")).toBe(false);
    expect(sourceHost("not a url")).toBe("");
  });

  it("lists sources in a copied conversation", () => {
    const text = conversationToText(
      [
        {
          role: "assistant",
          content: "Done.",
          sources: [{ title: "Example", url: "https://example.com/" }],
        },
      ],
      "",
    );
    expect(text).toBe("Stella: Done.\nSources:\n- Example: https://example.com/");
  });
});
