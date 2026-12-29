import { describe, expect, it } from "vitest";

import { interleave } from "@/lib/stella/lookup.server";
import {
  bestPassages,
  htmlToText,
  parseSearchHtml,
  parseSearchMarkdown,
} from "@/lib/stella/page-text";

describe("reading a web page", () => {
  it("keeps the article and table rows, and drops menus, scripts and markup", () => {
    const text = htmlToText(
      `<html><head><style>p{color:red}</style></head><body>
        <nav><a href="/">Home</a><a href="/sport">Sport and other sections of this site</a></nav>
        <main>
          <p data-x='{"a":">"}'>The season ended on Sunday with a race that was decided on the last lap.</p>
          <table><tr><td>Abu Dhabi</td><td>Dec 06</td><td>Max Verstappen</td></tr></table>
          <script>var tracking = "this must never reach the model at all, whatever it says";</script>
        </main>
        <footer>Copyright and a long list of legal links that nobody asked about</footer>
      </body></html>`,
    );
    expect(text).toBe(
      "The season ended on Sunday with a race that was decided on the last lap.\nAbu Dhabi | Dec 06 | Max Verstappen",
    );
  });

  it("picks the lines that match the question when the page is too long", () => {
    const filler = Array.from(
      { length: 40 },
      (_, i) => `Paragraph ${i} talks about something else entirely, at some length.`,
    );
    const page = [
      "Opening line that says what this page is about in general terms.",
      ...filler.slice(0, 20),
      "Verstappen won the Abu Dhabi Grand Prix after passing Piastri late on.",
      ...filler.slice(20),
    ].join("\n");
    const passage = bestPassages(page, "Abu Dhabi Grand Prix winner", 700);
    expect(passage.length).toBeLessThanOrEqual(700);
    expect(passage).toContain("Opening line");
    expect(passage).toContain("Verstappen won the Abu Dhabi Grand Prix");
  });

  it("hands over a short page whole", () => {
    const page = "Australia | Mar 08 | George Russell\nAbu Dhabi | Dec 06 | Max Verstappen";
    expect(bestPassages(page, "latest winner", 5_000)).toBe(page);
  });
});

describe("reading search results", () => {
  it("finds the real address behind each result", () => {
    const html = `
      <div class="result results_links web-result">
        <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Frace&amp;rut=abc">Race <b>report</b></a>
        <a class="result__snippet" href="//duckduckgo.com/l/?uddg=x">Verstappen <b>won</b> the race.</a>
      </div>
      <div class="result result--ad"><a class="result__a" href="https://duckduckgo.com/y.js?ad=1">An advert</a></div>`;
    expect(parseSearchHtml(html, 5)).toEqual([
      {
        title: "Race report",
        url: "https://example.com/race",
        snippet: "Verstappen won the race.",
      },
    ]);
  });

  it("reads the same results from the reader service's Markdown", () => {
    const link = "https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fresults&rut=abc";
    const markdown = [
      "Markdown Content:",
      `## [2026 RACE RESULTS - Example](${link})`,
      "",
      `[![Image 1](https://external-content.duckduckgo.com/ip3/example.com.ico)](${link})[example.com/results](${link})`,
      "",
      `[Your source for the latest **race** results, with every winner of the season.](${link})`,
    ].join("\n");
    expect(parseSearchMarkdown(markdown, 5)).toEqual([
      {
        title: "2026 RACE RESULTS - Example",
        url: "https://example.com/results",
        snippet: "Your source for the latest race results, with every winner of the season.",
      },
    ]);
  });

  it("mixes the kinds of result and lists each page once", () => {
    const page = (url: string) => ({ url });
    expect(
      interleave(
        [
          [page("https://a.example/1"), page("https://a.example/2")],
          [page("https://www.a.example/1/?ref=news"), page("https://b.example/1")],
          [page("https://c.example/1")],
        ],
        4,
      ).map((item) => item.url),
    ).toEqual([
      "https://a.example/1",
      "https://c.example/1",
      "https://a.example/2",
      "https://b.example/1",
    ]);
  });
});
