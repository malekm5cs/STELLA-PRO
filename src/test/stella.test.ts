import { describe, expect, it } from "vitest";

import { buildRequest } from "@/lib/stella/api";
import { enterKeyAction } from "@/lib/stella/chat";
import { allowsTyping, shouldSpeakReplies } from "@/lib/stella/modes";
import { chunkReply } from "@/lib/stella/speech";
import { DEFAULT_SETTINGS, toProfile, type ChatMessage } from "@/lib/stella/settings";

describe("Stella request", () => {
  it("sends only the last 20 messages as context", () => {
    const messages: ChatMessage[] = Array.from({ length: 27 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      content: `m${i}`,
    }));

    const body = buildRequest(messages, toProfile(DEFAULT_SETTINGS));

    expect(body.messages).toHaveLength(20);
    expect(body.messages[0]?.content).toBe("m7");
    expect(body.messages[19]?.content).toBe("m26");
  });

  it("sends the profile with exactly the agreed fields", () => {
    const profile = toProfile({ ...DEFAULT_SETTINGS, name: " Ada ", language: "fr-FR" });

    expect(Object.keys(profile).sort()).toEqual(
      [
        "aboutYou",
        "creativity",
        "customInstructions",
        "emoji",
        "explainLevel",
        "formality",
        "language",
        "length",
        "name",
        "personality",
        "proactive",
        "pushback",
        "role",
        "webSearch",
      ].sort(),
    );
    expect(profile.name).toBe("Ada");
    expect(profile.personality).toBe("Precise");
    expect(profile.language).toBe("French");
  });
});

describe("interaction modes", () => {
  it("opens in Chat by default", () => {
    expect(DEFAULT_SETTINGS.interactionMode).toBe("chat");
  });

  it("keeps Chat written only even when spoken replies are enabled", () => {
    expect(shouldSpeakReplies("chat", true, true)).toBe(false);
  });

  it("speaks replies in Text to voice when speech is enabled", () => {
    expect(shouldSpeakReplies("text-to-voice", true, true)).toBe(true);
  });

  it("speaks replies in Voice when speech is enabled", () => {
    expect(shouldSpeakReplies("voice", true, true)).toBe(true);
  });

  it("removes typing only from the spoken Voice conversation", () => {
    expect(allowsTyping("voice")).toBe(false);
    expect(allowsTyping("chat")).toBe(true);
    expect(allowsTyping("text-to-voice")).toBe(true);
  });
});

describe("reply passages", () => {
  it("keeps every word and never exceeds the passage size", () => {
    const text =
      "First sentence here. Second one is a little longer than the first! And a third? " +
      "Averyveryverylongsentencewithoutanybreaks that keeps going on and on and on for a while.";
    const chunks = chunkReply(text, 60);

    expect(chunks.join(" ")).toBe(text);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(60);
  });
});

describe("Stella's instructions to the model", () => {
  it("applies the base personality and the user's profile", async () => {
    const { buildSystemPrompt } = await import("@/lib/stella/reply.server");
    const prompt = buildSystemPrompt(
      toProfile({
        ...DEFAULT_SETTINGS,
        name: "Ada",
        language: "fr-FR",
        length: "Short",
        customInstructions: "I am a pilot.",
      }),
    );

    expect(prompt).toContain("politely challenge wrong assumptions");
    expect(prompt).toContain("Ada");
    expect(prompt).toContain("Always reply in French.");
    expect(prompt).toContain("one or two short sentences");
    expect(prompt).toContain("I am a pilot.");
  });
});

describe("chat message box", () => {
  it("shows the star dots background by default", () => {
    expect(DEFAULT_SETTINGS.chatStars).toBe(true);
  });

  it("sends on Enter by default and keeps Shift+Enter for a new line", () => {
    expect(enterKeyAction(true, { shift: false, mod: false })).toBe("send");
    expect(enterKeyAction(true, { shift: true, mod: false })).toBe("newline");
  });

  it("adds a line on Enter and sends on Ctrl/Cmd+Enter when Enter to send is off", () => {
    expect(enterKeyAction(false, { shift: false, mod: false })).toBe("newline");
    expect(enterKeyAction(false, { shift: false, mod: true })).toBe("send");
  });
});

describe("Stella's character options", () => {
  it("follows the chosen role, way of speaking, explanations and background", async () => {
    const { buildSystemPrompt } = await import("@/lib/stella/reply.server");
    const prompt = buildSystemPrompt(
      toProfile({
        ...DEFAULT_SETTINGS,
        role: "Tutor",
        formality: "Casual",
        explainLevel: "Simple",
        aboutYou: "I study design.",
      }),
    );
    expect(prompt).toContain("patient tutor");
    expect(prompt).toContain("Speak casually");
    expect(prompt).toContain("no jargon");
    expect(prompt).toContain("I study design.");
  });

  it("stays agreeable when honest pushback is off", async () => {
    const { buildSystemPrompt } = await import("@/lib/stella/reply.server");
    const prompt = buildSystemPrompt(toProfile({ ...DEFAULT_SETTINGS, pushback: false }));
    expect(prompt).not.toContain("politely challenge wrong assumptions");
    expect(prompt).toContain("correct only clear factual mistakes");
  });

  it("uses emoji only when the option is on", async () => {
    const { buildSystemPrompt } = await import("@/lib/stella/reply.server");
    expect(buildSystemPrompt(toProfile(DEFAULT_SETTINGS))).toContain("no emoji");
    const withEmoji = buildSystemPrompt(toProfile({ ...DEFAULT_SETTINGS, emoji: true }));
    expect(withEmoji).not.toContain("no emoji");
    expect(withEmoji).toContain("You may add an emoji");
  });

  it("does not use the name when the user turned that off", () => {
    const profile = toProfile({ ...DEFAULT_SETTINGS, name: "Ada", useName: false });
    expect(profile.name).toBe("");
  });

  it("never reads emoji aloud", () => {
    expect(chunkReply("Nice work 🎉 Keep going.", 80).join(" ")).toBe("Nice work Keep going.");
  });

  it("words answers more freely as creativity goes up", async () => {
    const { TEMPERATURE } = await import("@/lib/stella/reply.server");
    expect(TEMPERATURE).toEqual([0.3, 0.7, 1]);
  });
});
