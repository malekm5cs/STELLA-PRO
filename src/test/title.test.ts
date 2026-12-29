import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanTitle, needsTitle, titleTranscript } from "@/lib/stella/title";
import { generateThreadTitle } from "@/lib/stella/title.server";

afterEach(() => vi.unstubAllGlobals());

describe("conversation headings", () => {
  it("waits for Stella's first reply before writing a heading", () => {
    expect(needsTitle(0, 0)).toBe(false);
    expect(needsTitle(0, 1)).toBe(false);
    expect(needsTitle(0, 2)).toBe(true);
  });

  it("rewrites the heading once when the conversation has grown, then leaves it", () => {
    expect(needsTitle(2, 4)).toBe(false);
    expect(needsTitle(2, 6)).toBe(true);
    expect(needsTitle(6, 40)).toBe(false);
    expect(needsTitle(8, 8)).toBe(false);
  });

  it("tidies what the AI service returns into one short line", () => {
    expect(cleanTitle('"Planning a trip to Rome."\nExtra')).toBe("Planning a trip to Rome");
    expect(cleanTitle("**Title:** Sourdough starter tips")).toBe("Sourdough starter tips");
    expect(cleanTitle("   ")).toBeNull();
    const long = cleanTitle(
      "A very long heading that keeps going well past the limit for headings",
    );
    expect(long?.length).toBeLessThanOrEqual(48);
    expect(long?.endsWith(" ")).toBe(false);
  });

  it("describes attached files by name only", () => {
    expect(titleTranscript([{ role: "user", content: "", files: ["invoice.pdf"] }])).toBe(
      "User:  [attached: invoice.pdf]",
    );
  });

  it("falls back to the backup model and returns the cleaned heading", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      urls.push(url);
      return Promise.resolve(
        urls.length === 1
          ? new Response("busy", { status: 503 })
          : new Response(
              JSON.stringify({
                candidates: [{ content: { parts: [{ text: '"Rome trip plan."' }] } }],
              }),
              { status: 200 },
            ),
      );
    });
    const title = await generateThreadTitle(
      [{ role: "user", content: "Help me plan Rome" }],
      "key",
    );
    expect(title).toBe("Rome trip plan");
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("gemini-flash-lite-latest");
  });

  it("writes nothing without a key", async () => {
    expect(await generateThreadTitle([{ role: "user", content: "Hi" }], undefined)).toBeNull();
  });
});
