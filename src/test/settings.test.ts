import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS, LOOKS, lookIsActive, mergeSettings } from "@/lib/stella/settings";
import { watchIntervalMs } from "@/lib/stella/vision";

describe("appearance and motion settings", () => {
  it("keeps stars on, calmer screen off and message sounds off by default", () => {
    expect(DEFAULT_SETTINGS.stageStars).toBe(true);
    expect(DEFAULT_SETTINGS.reduceMotion).toBe(false);
    expect(DEFAULT_SETTINGS.uiSounds).toBe(false);
    expect(DEFAULT_SETTINGS.volume).toBe(1);
  });

  it("gives accounts saved before these options their defaults", () => {
    const restored = mergeSettings({ orbColor: "#a78bfa" });
    expect(restored.stageStars).toBe(true);
    expect(restored.visionInterval).toBe(6);
  });

  it("marks a quick look as active only when all of its options match", () => {
    const aurora = LOOKS.find((look) => look.name === "Aurora");
    expect(aurora).toBeDefined();
    if (!aurora) return;
    const applied = { ...DEFAULT_SETTINGS, ...aurora.patch };
    expect(lookIsActive(aurora.patch, applied)).toBe(true);
    expect(lookIsActive(aurora.patch, { ...applied, vignette: false })).toBe(false);
  });
});

describe("how often Stella looks while she keeps watching", () => {
  it("uses the chosen number of seconds", () => {
    expect(watchIntervalMs(4)).toBe(4000);
    expect(watchIntervalMs(15)).toBe(15000);
  });

  it("falls back to six seconds for a value that is not offered", () => {
    expect(watchIntervalMs(0)).toBe(6000);
    expect(watchIntervalMs(1)).toBe(6000);
  });
});
