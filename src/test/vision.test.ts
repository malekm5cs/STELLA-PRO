import { describe, expect, it } from "vitest";

import { buildRequest } from "@/lib/stella/api";
import { allowsTyping, shouldSpeakReplies } from "@/lib/stella/modes";
import { buildSystemPrompt } from "@/lib/stella/reply.server";
import { DEFAULT_SETTINGS, toProfile } from "@/lib/stella/settings";
import { VISION_INSTRUCTION, frameSize, isSkipReply } from "@/lib/stella/vision";

const profile = toProfile(DEFAULT_SETTINGS);

describe("vision mode", () => {
  it("is spoken and has no message box", () => {
    expect(shouldSpeakReplies("vision", true, true)).toBe(true);
    expect(allowsTyping("vision")).toBe(false);
  });

  it("stays quiet when a keep-watching look finds nothing new", () => {
    expect(isSkipReply("SKIP")).toBe(true);
    expect(isSkipReply(" skip. ")).toBe(true);
    expect(isSkipReply("A person just walked in.")).toBe(false);
    expect(isSkipReply("I will skip that.")).toBe(false);
  });

  it("tells Stella she is seeing a live camera only in Vision requests", () => {
    expect(buildRequest([{ role: "user", content: "Hi" }], profile, true).vision).toBe(true);
    expect("vision" in buildRequest([{ role: "user", content: "Hi" }], profile)).toBe(false);
    expect(buildSystemPrompt(profile, true)).toContain(VISION_INSTRUCTION);
    expect(buildSystemPrompt(profile)).not.toContain(VISION_INSTRUCTION);
  });

  it("shrinks camera frames to at most 768px on the long side", () => {
    expect(frameSize(1280, 720)).toEqual({ width: 768, height: 432 });
    expect(frameSize(480, 640)).toEqual({ width: 480, height: 640 });
  });
});
