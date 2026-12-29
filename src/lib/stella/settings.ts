import type { ChatSpacing } from "./chat";
import type { InteractionMode } from "./modes";
import { toAttachmentInfo, type Attachment } from "./attachments";
import type { Source } from "./sources";

export type Personality = "Precise" | "Friendly" | "Direct" | "Calm" | "Playful";
export type ResponseLength = "Short" | "Balanced" | "Detailed";
export type Role = "Assistant" | "Tutor" | "Coach" | "Brainstormer" | "Critic";
export type ExplainLevel = "Simple" | "Standard" | "Expert";
export type Formality = "Casual" | "Neutral" | "Formal";
export type MicMode = "toggle" | "push";

export type Settings = {
  interactionMode: InteractionMode;
  orbColor: string;
  colorReactsToState: boolean;
  orbSize: number; // 0 small, 1 medium, 2 large
  intensity: number; // 0 calm, 1 normal, 2 energetic
  starfield: boolean;
  /** Small star dots behind the written conversation. */
  chatStars: boolean;
  chatTextSize: number; // 0 small, 1 medium, 2 large
  chatSpacing: ChatSpacing;
  enterToSend: boolean;
  chatSuggestions: boolean;
  vignette: boolean;
  /** The light scatter of small stars behind Stella. */
  stageStars: boolean;
  /** Calmer screen: turns off decorative movement everywhere. */
  reduceMotion: boolean;
  /** Soft tones when a typed message is sent and when a written reply arrives. */
  uiSounds: boolean;
  name: string;
  /** Whether Stella addresses the user by their name. */
  useName: boolean;
  /** Things the user wants Stella to keep in mind about them. */
  aboutYou: string;
  role: Role;
  personality: Personality;
  formality: Formality;
  length: ResponseLength;
  explainLevel: ExplainLevel;
  creativity: number; // 0 focused, 1 balanced, 2 creative
  emoji: boolean;
  /** Stella disagrees when she thinks the user is wrong. */
  pushback: boolean;
  /** Stella may look things up on the web and open links. */
  webSearch: boolean;
  customInstructions: string;
  language: string; // BCP-47 code
  proactive: boolean;
  voiceEnabled: boolean;
  /** Hands-free conversation: listen again after each spoken exchange. */
  voiceMode: boolean;
  /** Stella says hello when Voice mode opens. */
  voiceGreeting: boolean;
  voiceURI: string; // "" = best available
  rate: number;
  pitch: number;
  volume: number; // 0.2 to 1
  /** Vision: seconds between looks while Stella keeps watching. */
  visionInterval: number;
  micMode: MicMode;
  silenceMs: number;
  rememberConversation: boolean;
  tutorialCompleted: boolean;
};

export type Profile = {
  name: string;
  personality: Personality;
  length: ResponseLength;
  language: string;
  customInstructions: string;
  proactive: boolean;
  aboutYou: string;
  role: Role;
  formality: Formality;
  explainLevel: ExplainLevel;
  creativity: number;
  emoji: boolean;
  pushback: boolean;
  webSearch: boolean;
};

export type ChatMessage = {
  id?: string;
  role: "user" | "assistant";
  content: string;
  attachments?: Attachment[];
  /** Web pages Stella used for this reply. */
  sources?: Source[];
};

export const COLOR_PRESETS = [
  { name: "Silver", value: "#e9edf3" },
  { name: "Ice Blue", value: "#8fd3ff" },
  { name: "Violet", value: "#a78bfa" },
  { name: "Emerald", value: "#34d399" },
  { name: "Amber", value: "#fbbf24" },
  { name: "Crimson", value: "#e5334b" },
  { name: "Rose", value: "#fb7185" },
  { name: "Teal", value: "#2dd4bf" },
  { name: "Orange", value: "#fb923c" },
] as const;

/** One-tap looks: each sets several appearance options at once. */
export const LOOKS: readonly { name: string; hint: string; patch: Partial<Settings> }[] = [
  {
    name: "Classic",
    hint: "Silver and still",
    patch: {
      orbColor: "#e9edf3",
      colorReactsToState: false,
      intensity: 1,
      starfield: false,
      vignette: false,
      stageStars: true,
    },
  },
  {
    name: "Aurora",
    hint: "Violet, shifting colour",
    patch: {
      orbColor: "#a78bfa",
      colorReactsToState: true,
      intensity: 1,
      starfield: true,
      vignette: true,
      stageStars: true,
    },
  },
  {
    name: "Deep sea",
    hint: "Blue and calm",
    patch: {
      orbColor: "#8fd3ff",
      colorReactsToState: false,
      intensity: 0,
      starfield: false,
      vignette: true,
      stageStars: true,
    },
  },
  {
    name: "Ember",
    hint: "Warm and lively",
    patch: {
      orbColor: "#fb923c",
      colorReactsToState: false,
      intensity: 2,
      starfield: false,
      vignette: true,
      stageStars: false,
    },
  },
];

/** True when every option a look sets matches the current settings. */
export function lookIsActive(patch: Partial<Settings>, s: Settings): boolean {
  return (Object.keys(patch) as (keyof Settings)[]).every((key) => patch[key] === s[key]);
}

export const STATE_TINTS = {
  idle: null,
  listening: "#7fd4ff",
  thinking: "#b79cff",
  speaking: "#ffd9a0",
} as const;

export const PERSONALITIES: Personality[] = ["Precise", "Friendly", "Direct", "Calm", "Playful"];
export const LENGTHS: ResponseLength[] = ["Short", "Balanced", "Detailed"];
export const ROLES: readonly { value: Role; hint: string }[] = [
  { value: "Assistant", hint: "Answers questions and helps you get things done." },
  { value: "Tutor", hint: "Teaches step by step and checks that it made sense." },
  { value: "Coach", hint: "Keeps you moving towards your goals." },
  { value: "Brainstormer", hint: "Offers several ideas and builds on yours." },
  { value: "Critic", hint: "Looks for weak spots and how to fix them." },
];
export const EXPLAIN_LEVELS: ExplainLevel[] = ["Simple", "Standard", "Expert"];
export const FORMALITIES: Formality[] = ["Casual", "Neutral", "Formal"];
export const CREATIVITY_LABELS = ["Focused", "Balanced", "Creative"] as const;

export const LANGUAGES = [
  { code: "en-US", name: "English" },
  { code: "es-ES", name: "Spanish" },
  { code: "fr-FR", name: "French" },
  { code: "de-DE", name: "German" },
  { code: "it-IT", name: "Italian" },
  { code: "pt-PT", name: "Portuguese" },
  { code: "nl-NL", name: "Dutch" },
  { code: "el-GR", name: "Greek" },
  { code: "pl-PL", name: "Polish" },
  { code: "sv-SE", name: "Swedish" },
  { code: "tr-TR", name: "Turkish" },
  { code: "ar-SA", name: "Arabic" },
  { code: "hi-IN", name: "Hindi" },
  { code: "ja-JP", name: "Japanese" },
  { code: "ko-KR", name: "Korean" },
  { code: "zh-CN", name: "Chinese" },
] as const;

export const SIZE_LABELS = ["Small", "Medium", "Large"] as const;
export const INTENSITY_LABELS = ["Calm", "Normal", "Energetic"] as const;
export const SIZE_SCALE = [0.8, 1, 1.2] as const;
export const INTENSITY_SCALE = [0.5, 1, 1.7] as const;

export const DEFAULT_SETTINGS: Settings = {
  interactionMode: "chat",
  orbColor: COLOR_PRESETS[0].value,
  colorReactsToState: false,
  orbSize: 1,
  intensity: 1,
  starfield: false,
  chatStars: true,
  chatTextSize: 1,
  chatSpacing: "Comfortable",
  enterToSend: true,
  chatSuggestions: true,
  vignette: false,
  stageStars: true,
  reduceMotion: false,
  uiSounds: false,
  name: "",
  useName: true,
  aboutYou: "",
  role: "Assistant",
  personality: "Precise",
  formality: "Neutral",
  length: "Balanced",
  explainLevel: "Standard",
  creativity: 1,
  emoji: false,
  pushback: true,
  webSearch: true,
  customInstructions: "",
  language: "en-US",
  proactive: true,
  voiceEnabled: true,
  voiceMode: true,
  voiceGreeting: true,
  voiceURI: "",
  rate: 1,
  pitch: 1,
  volume: 1,
  visionInterval: 6,
  micMode: "toggle",
  silenceMs: 1500,
  rememberConversation: true,
  tutorialCompleted: false,
};

const SETTINGS_KEY = "stella.settings.v1";
const CONVERSATION_KEY = "stella.conversation.v1";

export function languageName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.name ?? "English";
}

/** The profile object sent with every request. Language is sent as its English name. */
export function toProfile(s: Settings): Profile {
  return {
    name: s.useName ? s.name.trim() : "",
    personality: s.personality,
    length: s.length,
    language: languageName(s.language),
    customInstructions: s.customInstructions.trim(),
    proactive: s.proactive,
    aboutYou: s.aboutYou.trim(),
    role: s.role,
    formality: s.formality,
    explainLevel: s.explainLevel,
    creativity: s.creativity,
    emoji: s.emoji,
    pushback: s.pushback,
    webSearch: s.webSearch,
  };
}

export function mergeSettings(raw: unknown): Settings {
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === "object") {
    const src = raw as Record<string, unknown>;
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      const value = src[key];
      if (typeof value === typeof out[key]) out[key] = value;
    }
  }
  return out as Settings;
}

export function shouldShowOnboarding(preferences: unknown): boolean {
  if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) return true;
  return (preferences as Record<string, unknown>)["tutorialCompleted"] !== true;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return mergeSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

export function loadConversation(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(CONVERSATION_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is ChatMessage =>
        !!m &&
        typeof m === "object" &&
        ((m as ChatMessage).role === "user" || (m as ChatMessage).role === "assistant") &&
        typeof (m as ChatMessage).content === "string",
    );
  } catch {
    return [];
  }
}

export function saveConversation(messages: ChatMessage[] | null) {
  try {
    if (messages === null) localStorage.removeItem(CONVERSATION_KEY);
    else {
      // File contents stay in memory only; storage keeps names, types and sizes.
      const slim = messages.map((m) =>
        m.attachments?.length ? { ...m, attachments: toAttachmentInfo(m.attachments) } : m,
      );
      localStorage.setItem(CONVERSATION_KEY, JSON.stringify(slim));
    }
  } catch {
    /* storage unavailable */
  }
}
