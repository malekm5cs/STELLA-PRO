import { afterEach, describe, expect, it, vi } from "vitest";

import { generateStellaReply } from "@/lib/stella/reply.server";
import type { Profile } from "@/lib/stella/settings";

const profile: Profile = {
  name: "",
  personality: "Friendly",
  length: "Balanced",
  language: "English",
  customInstructions: "",
  proactive: true,
  aboutYou: "",
  role: "Assistant",
  formality: "Neutral",
  explainLevel: "Standard",
  creativity: 1,
  emoji: false,
  pushback: true,
  webSearch: false,
};

const ok = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    status: 200,
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("generateStellaReply speed", () => {
  it("asks the smartest free-tier model with high thinking first", async () => {
    const urls: string[] = [];
    const bodies: { generationConfig?: Record<string, unknown> }[] = [];
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      urls.push(url);
      bodies.push(JSON.parse(String(init.body)) as { generationConfig?: Record<string, unknown> });
      return Promise.resolve(ok("Hello"));
    });
    const result = await generateStellaReply([{ role: "user", content: "Hi" }], profile, "key");
    expect(result).toEqual({ reply: "Hello", sources: [] });
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("gemini-helium");
    expect(bodies[0]?.generationConfig?.["thinkingConfig"]).toEqual({ thinkingLevel: "high" });
    expect(bodies[0]?.generationConfig?.["temperature"]).toBeUndefined();
    expect(bodies[0]?.generationConfig?.["maxOutputTokens"]).toBe(4096);
  });

  it("uses lower thinking effort for instant vision replies", async () => {
    const bodies: { generationConfig?: Record<string, unknown> }[] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as { generationConfig?: Record<string, unknown> });
      return Promise.resolve(ok("I see a desk."));
    });
    const result = await generateStellaReply(
      [{ role: "user", content: "What do you see?" }],
      profile,
      "key",
      true,
    );
    expect(result).toEqual({ reply: "I see a desk.", sources: [] });
    expect(bodies[0]?.generationConfig?.["thinkingConfig"]).toEqual({ thinkingLevel: "low" });
  });

  it("starts a backup model after five seconds instead of waiting for a silent one", async () => {
    vi.useFakeTimers();
    let calls = 0;
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      calls += 1;
      if (calls === 1) {
        // Never answers; only settles when aborted.
        return new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        });
      }
      return Promise.resolve(ok("From the backup"));
    });
    const pending = generateStellaReply([{ role: "user", content: "Hi" }], profile, "key");
    await vi.advanceTimersByTimeAsync(4_900);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    await expect(pending).resolves.toEqual({ reply: "From the backup", sources: [] });
    expect(calls).toBe(2);
  });
});

describe("generateStellaReply on the web", () => {
  const online: Profile = { ...profile, webSearch: true };
  const toolsOf = (init: RequestInit) =>
    ((JSON.parse(String(init.body)) as { tools?: object[] }).tools ?? []).flatMap((t) =>
      Object.keys(t),
    );

  it("stays offline when the user has turned the web off", async () => {
    const tools: string[][] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      tools.push(toolsOf(init));
      return Promise.resolve(ok("Hello"));
    });
    await generateStellaReply([{ role: "user", content: "Hi" }], profile, "key");
    expect(tools).toEqual([[]]);
  });

  it("returns the pages Stella opened as sources", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: "It is about racing." }] },
                groundingMetadata: {
                  groundingChunks: [
                    {
                      web: {
                        uri: "https://en.wikipedia.org/wiki/Formula_One",
                        title: "Formula One",
                      },
                    },
                  ],
                },
                urlContextMetadata: {
                  urlMetadata: [
                    {
                      retrievedUrl: "https://en.wikipedia.org/wiki/Formula_One",
                      urlRetrievalStatus: "URL_RETRIEVAL_STATUS_SUCCESS",
                    },
                    {
                      retrievedUrl: "https://example.com/broken",
                      urlRetrievalStatus: "URL_RETRIEVAL_STATUS_ERROR",
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    const result = await generateStellaReply(
      [{ role: "user", content: "Read https://en.wikipedia.org/wiki/Formula_One" }],
      online,
      "key",
    );
    expect(result).toEqual({
      reply: "It is about racing.",
      sources: [{ title: "Formula One", url: "https://en.wikipedia.org/wiki/Formula_One" }],
    });
  });

  it("looks a fresh fact up, answers from the results and lists only the ones used", async () => {
    const asked: string[] = [];
    let modelCalls = 0;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      if (url.includes("news.google.com")) {
        asked.push(url);
        return Promise.resolve(
          new Response(
            "<rss><channel>" +
              '<item><title>Ada wins the cup - The Daily</title><link>https://news.example/a</link><pubDate>Wed, 16 Dec 2026 10:00:00 GMT</pubDate><source url="https://daily.example">The Daily</source></item>' +
              "<item><title>Other story - The Post</title><link>https://news.example/b</link><source>The Post</source></item>" +
              "</channel></rss>",
          ),
        );
      }
      if (/wikipedia\.org|duckduckgo\.com|r\.jina\.ai/.test(url))
        return Promise.resolve(new Response("{}", { status: 500 }));
      // The pages behind the headlines are opened and read.
      if (url === "https://news.example/a")
        return Promise.resolve(
          new Response(
            `<html><body><nav>Home Sport</nav><article><p>${"Ada lifted the cup after a 3-1 win in the final on Tuesday night. ".repeat(4)}</p></article></body></html>`,
            { headers: { "content-type": "text/html" } },
          ),
        );
      if (url === "https://news.example/b")
        return Promise.resolve(new Response("", { status: 404 }));
      modelCalls += 1;
      const body = JSON.parse(String(init.body)) as { contents: object[] };
      if (modelCalls === 1) {
        expect(toolsOf(init)).toEqual(["functionDeclarations"]);
        return Promise.resolve(
          new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    role: "model",
                    parts: [
                      { functionCall: { name: "web_lookup", args: { query: "cup winner" } } },
                    ],
                  },
                },
              ],
            }),
          ),
        );
      }
      // The second request carries the results as text and offers no tool.
      expect(toolsOf(init)).toEqual([]);
      expect(JSON.stringify(body.contents)).toContain("1. Ada wins the cup");
      expect(JSON.stringify(body.contents)).toContain("Ada lifted the cup after a 3-1 win");
      expect(JSON.stringify(body.contents)).not.toContain("Home Sport");
      return Promise.resolve(ok("Ada won the cup.\nUSED: 1"));
    });

    const result = await generateStellaReply(
      [{ role: "user", content: "Who won the cup?" }],
      online,
      "key",
    );
    expect(asked[0]).toContain("q=cup%20winner");
    expect(result).toEqual({
      reply: "Ada won the cup.",
      sources: [{ title: "Ada wins the cup", url: "https://news.example/a" }],
    });
  });

  it("opens a pasted link instead of looking it up", async () => {
    const tools: string[][] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      tools.push(toolsOf(init));
      return Promise.resolve(ok("Hello"));
    });
    await generateStellaReply(
      [{ role: "user", content: "Summarise https://example.com/page" }],
      online,
      "key",
    );
    expect(tools).toEqual([["url_context"]]);
  });

  it("still answers when a model rejects the web tool", async () => {
    const tools: string[][] = [];
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      const used = toolsOf(init);
      tools.push(used);
      return Promise.resolve(used.length > 0 ? new Response("{}", { status: 400 }) : ok("Hello"));
    });
    const result = await generateStellaReply([{ role: "user", content: "Hi" }], online, "key");
    expect(result).toEqual({ reply: "Hello", sources: [] });
    expect(tools).toEqual([["functionDeclarations"], []]);
  });
});
