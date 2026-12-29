import { describe, expect, it } from "vitest";

import { voiceGreeting } from "@/lib/stella/greeting";
import { DEFAULT_SETTINGS, mergeSettings } from "@/lib/stella/settings";

describe("voice greeting", () => {
  it("follows the time of day", () => {
    expect(voiceGreeting(8, "", "en-US")).toBe("Good morning. I'm listening.");
    expect(voiceGreeting(14, "", "en-US")).toBe("Good afternoon. I'm listening.");
    expect(voiceGreeting(22, "", "en-US")).toBe("Good evening. I'm listening.");
    expect(voiceGreeting(2, "", "en-US")).toBe("Good evening. I'm listening.");
  });

  it("uses the name when there is one", () => {
    expect(voiceGreeting(9, " Malek ", "en-US")).toBe("Good morning, Malek. I'm listening.");
  });

  it("greets in the language Stella speaks, and in English for an unknown one", () => {
    expect(voiceGreeting(9, "Malek", "ar-SA")).toBe("صباح الخير، Malek. أنا أسمعك.");
    expect(voiceGreeting(20, "", "fr-FR")).toBe("Bonsoir. Je vous écoute.");
    expect(voiceGreeting(20, "", "xx-XX")).toBe("Good evening. I'm listening.");
  });

  it("is on by default and stays on for accounts saved before it existed", () => {
    expect(DEFAULT_SETTINGS.voiceGreeting).toBe(true);
    expect(mergeSettings({ voiceMode: false }).voiceGreeting).toBe(true);
    expect(mergeSettings({ voiceGreeting: false }).voiceGreeting).toBe(false);
  });
});
