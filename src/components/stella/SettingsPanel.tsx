import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  AudioLines,
  Check,
  Eye,
  Info,
  LogIn,
  LogOut,
  MessageCircle,
  Palette,
  Plug,
  RotateCcw,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { Link } from "@tanstack/react-router";

import blacLogo from "@/assets/blac-logo-white.png";
import stellaLogo from "@/assets/stella-logo.png";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { CHAT_SPACINGS, CHAT_TEXT_SIZE_LABELS } from "@/lib/stella/chat";
import type { AccountProfile } from "@/lib/stella/history.types";
import {
  COLOR_PRESETS,
  INTENSITY_LABELS,
  LANGUAGES,
  LENGTHS,
  LOOKS,
  PERSONALITIES,
  ROLES,
  EXPLAIN_LEVELS,
  FORMALITIES,
  CREATIVITY_LABELS,
  SIZE_LABELS,
  languageName,
  lookIsActive,
  type Settings,
} from "@/lib/stella/settings";
import { voicesForLanguage } from "@/lib/stella/speech";
import { VISION_INTERVALS } from "@/lib/stella/vision";
import type { ConnectorId, EnabledConnectors } from "@/lib/stella/workspace";
import { cn } from "@/lib/utils";
import { ConnectorsTab } from "./ConnectorsTab";

export const APP_VERSION = "1.1.0";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  voices: SpeechSynthesisVoice[];
  voiceSupported: boolean;
  hasConversation: boolean;
  account: AccountProfile;
  onTestVoice: () => void;
  onClearConversation: () => void;
  onExportConversation: () => void;
  onResetSettings: () => void;
  onReplayTour: () => void;
  onSignOut: () => void;
  initialTab?: SettingsTabId | undefined;
  enabledConnectors: EnabledConnectors;
  onToggleConnector: (id: ConnectorId, next: boolean) => void;
  onAskAboutContent?: (prompt: string) => void;
};

const TABS = [
  { id: "look", label: "Look", icon: Palette },
  { id: "stella", label: "Stella", icon: Sparkles },
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "voice", label: "Voice", icon: AudioLines },
  { id: "vision", label: "Vision", icon: Eye },
  { id: "apps", label: "Apps", icon: Plug },
  { id: "account", label: "Account", icon: UserRound },
  { id: "about", label: "About", icon: Info },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon }[];

export type SettingsTabId = (typeof TABS)[number]["id"];
type TabId = SettingsTabId;

const TAB_TITLES: Record<TabId, { title: string; text: string }> = {
  look: { title: "Look and feel", text: "Colour, size and movement of Stella and her space." },
  stella: { title: "Stella and you", text: "Who she is talking to and how she answers." },
  chat: { title: "Chat", text: "How the written conversation reads and behaves." },
  voice: { title: "Voice and audio", text: "How Stella sounds and how she listens." },
  vision: { title: "Vision", text: "How Stella behaves when she looks through the camera." },
  apps: { title: "App connectors", text: "Connect Gmail, Calendar, Drive, and Google Tasks." },
  account: { title: "Account and data", text: "Your account, your conversation and resets." },
  about: { title: "About Stella", text: "Shortcuts, tips and who made her." },
};

const fieldClass =
  "stella-field w-full rounded-xl border border-input bg-background/40 px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground sm:text-sm";

function Group({ title, children, bare }: { title?: string; children: ReactNode; bare?: boolean }) {
  return (
    <section className="space-y-2">
      {title ? (
        <h4 className="px-1 text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          {title}
        </h4>
      ) : null}
      <div className={cn("stella-settings-group", bare && "p-4")}>{children}</div>
    </section>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="stella-settings-row space-y-2">
      <label htmlFor={id} className="block text-sm text-foreground">
        {label}
      </label>
      {children(id)}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="stella-settings-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-sm text-foreground">
          {label}
        </label>
        {hint ? (
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>
        ) : null}
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        className="stella-switch shrink-0 [&>span]:bg-foreground data-[state=checked]:[&>span]:bg-background"
      />
    </div>
  );
}

function Range({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="stella-settings-row space-y-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-sm text-foreground">
          {label}
        </label>
        <span key={display} className="stella-settings-value text-xs font-medium text-foreground">
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        className="stella-range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={display}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function Segmented<T extends string>({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="stella-settings-row space-y-2.5">
      <p className="text-sm text-foreground">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={cn(
              "stella-field stella-chip cursor-pointer rounded-full border px-3 py-1.5 text-sm",
              o.value === value
                ? "border-orb/50 bg-orb/15 text-foreground"
                : "border-input text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Shortcut({ keys, text }: { keys: string[]; text: string }) {
  return (
    <div className="stella-settings-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
      <p className="min-w-0 text-sm text-foreground">{text}</p>
      <span className="flex shrink-0 items-center gap-1">
        {keys.map((key) => (
          <kbd key={key} className="stella-kbd">
            {key}
          </kbd>
        ))}
      </span>
    </div>
  );
}

export function SettingsPanel({
  open,
  onOpenChange,
  settings: s,
  update,
  voices,
  voiceSupported,
  hasConversation,
  account,
  onTestVoice,
  onClearConversation,
  onExportConversation,
  onResetSettings,
  onReplayTour,
  onSignOut,
  initialTab,
  enabledConnectors,
  onToggleConnector,
  onAskAboutContent,
}: Props) {
  const [tab, setTab] = useState<TabId>(initialTab ?? "look");
  useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);
  const railRef = useRef<HTMLDivElement | null>(null);
  const [marker, setMarker] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const languageVoices = voicesForLanguage(voices, s.language);
  const isPreset = COLOR_PRESETS.some((c) => c.value === s.orbColor);
  const firstName = s.name.trim().split(/\s+/)[0] ?? "";
  const heading = TAB_TITLES[tab];

  // The highlight slides to whichever section is open.
  useLayoutEffect(() => {
    if (!open) return;
    const rail = railRef.current;
    if (!rail) return;
    const measure = () => {
      const el = rail.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!el) return;
      setMarker({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [open, tab]);

  // The sheet mounts its content a moment after opening; measure again then.
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const el = railRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (el) {
        setMarker({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const onRailKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const index = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(index + step + TABS.length) % TABS.length];
    if (!next) return;
    setTab(next.id);
    requestAnimationFrame(() =>
      railRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(),
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        style={{ "--orb-c": s.orbColor } as CSSProperties}
        className="stella-panel flex w-full flex-col gap-0 overflow-hidden border-l border-hairline bg-background p-0 sm:max-w-[560px]"
      >
        <SheetHeader className="stella-settings-header stella-rise shrink-0 space-y-0 border-b border-hairline px-5 pb-4 pt-5 text-left">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4 pr-12">
            <span className="stella-settings-orb" aria-hidden>
              <span />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-muted-foreground">
                {firstName ? `${firstName}'s Stella` : "Your Stella"}
              </p>
              <SheetTitle className="mt-0.5 text-2xl font-semibold tracking-[-0.035em]">
                Settings
              </SheetTitle>
            </div>
          </div>
          <SheetDescription className="sr-only">
            Change how Stella looks, sounds and answers. Changes save to your account.
          </SheetDescription>
          <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Current setup">
            {[s.personality, `${s.length} replies`, languageName(s.language)].map((item) => (
              <li key={item} className="stella-settings-pill">
                {item}
              </li>
            ))}
            <li className="stella-settings-pill" data-live>
              <Check className="size-3" aria-hidden />
              Saved to your account
            </li>
          </ul>
        </SheetHeader>

        <div className="stella-settings-shell min-h-0 flex-1">
          <div
            ref={railRef}
            role="tablist"
            aria-label="Settings sections"
            aria-orientation="vertical"
            onKeyDown={onRailKey}
            className="stella-settings-rail"
          >
            {marker ? (
              <span
                className="stella-settings-marker"
                aria-hidden
                style={{
                  transform: `translate(${marker.x}px, ${marker.y}px)`,
                  width: marker.w,
                  height: marker.h,
                }}
              />
            ) : null}
            {TABS.map((item, index) => {
              const Icon = item.icon;
              const selected = item.id === tab;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`settings-tab-${item.id}`}
                  aria-selected={selected}
                  aria-controls="settings-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setTab(item.id)}
                  style={{ "--i": index } as CSSProperties}
                  className="stella-settings-tab stella-field"
                >
                  <Icon className="size-[18px]" aria-hidden />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div
            id="settings-panel"
            role="tabpanel"
            aria-labelledby={`settings-tab-${tab}`}
            className="stella-settings-body min-h-0 overflow-y-auto overflow-x-hidden"
          >
            <div key={tab} className="stella-stagger space-y-5 px-4 pb-10 pt-5 sm:px-5">
              <div>
                <h3 className="text-lg font-semibold tracking-[-0.02em] text-foreground">
                  {heading.title}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">{heading.text}</p>
              </div>

              {tab === "look" ? (
                <>
                  <Group title="Quick looks" bare>
                    <div role="group" aria-label="Quick looks" className="grid grid-cols-2 gap-2">
                      {LOOKS.map((look) => {
                        const active = lookIsActive(look.patch, s);
                        return (
                          <button
                            key={look.name}
                            type="button"
                            aria-pressed={active}
                            onClick={() => update(look.patch)}
                            style={{ "--look": look.patch.orbColor } as CSSProperties}
                            className="stella-look stella-field"
                          >
                            <span className="stella-look-dot" aria-hidden />
                            <span className="min-w-0 text-left">
                              <span className="block truncate text-sm font-medium text-foreground">
                                {look.name}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {look.hint}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </Group>

                  <Group title="Colour">
                    <div className="stella-settings-row space-y-3">
                      <p className="text-sm text-foreground">Orb color</p>
                      <div
                        role="radiogroup"
                        aria-label="Orb color"
                        className="flex flex-wrap items-center gap-3"
                      >
                        {COLOR_PRESETS.map((c) => (
                          <button
                            key={c.value}
                            type="button"
                            role="radio"
                            aria-checked={s.orbColor === c.value}
                            aria-label={c.name}
                            title={c.name}
                            onClick={() => update({ orbColor: c.value })}
                            style={{ backgroundColor: c.value, "--sw": c.value } as CSSProperties}
                            className={cn(
                              "stella-field stella-swatch size-8 cursor-pointer rounded-full border border-hairline",
                              s.orbColor === c.value &&
                                "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                            )}
                          />
                        ))}
                      </div>
                    </div>
                    <Field label="Custom color">
                      {(id) => (
                        <div className="flex items-center gap-3">
                          <input
                            id={id}
                            type="color"
                            value={s.orbColor}
                            onChange={(e) => update({ orbColor: e.target.value })}
                            className={cn(
                              "stella-field h-9 w-14 cursor-pointer rounded-md border border-input bg-background p-1",
                              !isPreset &&
                                "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                            )}
                          />
                          <span className="text-xs uppercase text-muted-foreground">
                            {s.orbColor}
                          </span>
                        </div>
                      )}
                    </Field>
                    <Toggle
                      label="Color reacts to state"
                      hint="A different tint while idle, listening, thinking and speaking."
                      checked={s.colorReactsToState}
                      onChange={(v) => update({ colorReactsToState: v })}
                    />
                  </Group>

                  <Group title="Stella">
                    <Range
                      label="Orb size"
                      min={0}
                      max={2}
                      step={1}
                      value={s.orbSize}
                      display={SIZE_LABELS[s.orbSize] ?? "Medium"}
                      onChange={(v) => update({ orbSize: v })}
                    />
                    <Range
                      label="Animation intensity"
                      min={0}
                      max={2}
                      step={1}
                      value={s.intensity}
                      display={INTENSITY_LABELS[s.intensity] ?? "Normal"}
                      onChange={(v) => update({ intensity: v })}
                    />
                  </Group>

                  <Group title="Background and motion">
                    <Toggle
                      label="Stars behind Stella"
                      hint="A few small drifting stars."
                      checked={s.stageStars}
                      onChange={(v) => update({ stageStars: v })}
                    />
                    <Toggle
                      label="Subtle starfield"
                      checked={s.starfield}
                      onChange={(v) => update({ starfield: v })}
                    />
                    <Toggle
                      label="Soft vignette"
                      checked={s.vignette}
                      onChange={(v) => update({ vignette: v })}
                    />
                    <Toggle
                      label="Calmer screen"
                      hint="Turns off the moving effects across the app."
                      checked={s.reduceMotion}
                      onChange={(v) => update({ reduceMotion: v })}
                    />
                  </Group>
                </>
              ) : null}

              {tab === "stella" ? (
                <>
                  <Group title="You">
                    <Field label="Your name">
                      {(id) => (
                        <input
                          id={id}
                          type="text"
                          autoComplete="given-name"
                          maxLength={60}
                          value={s.name}
                          onChange={(e) => update({ name: e.target.value })}
                          className={fieldClass}
                        />
                      )}
                    </Field>
                    <Toggle
                      label="Call me by my name"
                      hint="Stella uses your name now and then."
                      checked={s.useName}
                      onChange={(v) => update({ useName: v })}
                    />
                    <Field label="Language" hint="Used for listening, speaking and replies.">
                      {(id) => (
                        <select
                          id={id}
                          value={s.language}
                          onChange={(e) => update({ language: e.target.value, voiceURI: "" })}
                          className={fieldClass}
                        >
                          {LANGUAGES.map((l) => (
                            <option key={l.code} value={l.code}>
                              {l.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                    <Field
                      label="About you"
                      hint={`Your work, interests or goals, so her answers fit you. ${s.aboutYou.length} / 1000`}
                    >
                      {(id) => (
                        <textarea
                          id={id}
                          rows={3}
                          maxLength={1000}
                          value={s.aboutYou}
                          placeholder="I'm a design student in Cairo and I'm learning to code."
                          onChange={(e) => update({ aboutYou: e.target.value })}
                          className={cn(fieldClass, "resize-y")}
                        />
                      )}
                    </Field>
                  </Group>
                  <Group title="Her character">
                    <Segmented
                      label="Stella's role"
                      hint={ROLES.find((r) => r.value === s.role)?.hint ?? ""}
                      value={s.role}
                      options={ROLES.map((r) => ({ value: r.value, label: r.value }))}
                      onChange={(v) => update({ role: v })}
                    />
                    <Segmented
                      label="Stella's personality"
                      value={s.personality}
                      options={PERSONALITIES.map((p) => ({ value: p, label: p }))}
                      onChange={(v) => update({ personality: v })}
                    />
                    <Segmented
                      label="Way of speaking"
                      value={s.formality}
                      options={FORMALITIES.map((f) => ({ value: f, label: f }))}
                      onChange={(v) => update({ formality: v })}
                    />
                    <Toggle
                      label="Honest pushback"
                      hint="Stella tells you when she thinks you're wrong. Off, she stays agreeable and only corrects clear mistakes."
                      checked={s.pushback}
                      onChange={(v) => update({ pushback: v })}
                    />
                  </Group>
                  <Group title="How she answers">
                    <Segmented
                      label="Response length"
                      value={s.length}
                      options={LENGTHS.map((l) => ({ value: l, label: l }))}
                      onChange={(v) => update({ length: v })}
                    />
                    <Segmented
                      label="Explanations"
                      hint="Simple avoids jargon. Expert skips the basics."
                      value={s.explainLevel}
                      options={EXPLAIN_LEVELS.map((l) => ({ value: l, label: l }))}
                      onChange={(v) => update({ explainLevel: v })}
                    />
                    <Range
                      label="Creativity"
                      value={s.creativity}
                      min={0}
                      max={2}
                      step={1}
                      display={CREATIVITY_LABELS[s.creativity] ?? "Balanced"}
                      onChange={(v) => update({ creativity: v })}
                    />
                    <Toggle
                      label="Use the web"
                      hint="Stella opens links you send and looks up recent news and encyclopedia facts, then lists the pages she used under her reply."
                      checked={s.webSearch}
                      onChange={(v) => update({ webSearch: v })}
                    />
                    <Toggle
                      label="Emoji"
                      hint="Stella may add an emoji to written replies. They are never read aloud."
                      checked={s.emoji}
                      onChange={(v) => update({ emoji: v })}
                    />
                    <Toggle
                      label="Proactive mode"
                      hint="Stella may suggest next steps and ask a clarifying question when it helps."
                      checked={s.proactive}
                      onChange={(v) => update({ proactive: v })}
                    />
                    <Field
                      label="Custom instructions"
                      hint={`${s.customInstructions.length} / 2000`}
                    >
                      {(id) => (
                        <textarea
                          id={id}
                          rows={4}
                          maxLength={2000}
                          value={s.customInstructions}
                          placeholder="Anything else about how Stella should respond."
                          onChange={(e) => update({ customInstructions: e.target.value })}
                          className={cn(fieldClass, "resize-y")}
                        />
                      )}
                    </Field>
                  </Group>
                </>
              ) : null}

              {tab === "chat" ? (
                <>
                  <Group title="Reading">
                    <Range
                      label="Text size"
                      min={0}
                      max={2}
                      step={1}
                      value={s.chatTextSize}
                      display={CHAT_TEXT_SIZE_LABELS[s.chatTextSize] ?? "Medium"}
                      onChange={(v) => update({ chatTextSize: v })}
                    />
                    <Segmented
                      label="Message spacing"
                      options={CHAT_SPACINGS.map((value) => ({ value, label: value }))}
                      value={s.chatSpacing}
                      onChange={(v) => update({ chatSpacing: v })}
                    />
                    <Toggle
                      label="Star dots background"
                      hint="Small stars behind the written conversation."
                      checked={s.chatStars}
                      onChange={(v) => update({ chatStars: v })}
                    />
                  </Group>
                  <Group title="Writing">
                    <Toggle
                      label="Press Enter to send"
                      hint="When off, Enter adds a new line and Ctrl + Enter sends."
                      checked={s.enterToSend}
                      onChange={(v) => update({ enterToSend: v })}
                    />
                    <Toggle
                      label="Conversation starters"
                      hint="Show a few ideas when a conversation is empty."
                      checked={s.chatSuggestions}
                      onChange={(v) => update({ chatSuggestions: v })}
                    />
                    <Toggle
                      label="Message sounds"
                      hint="A soft tone when you send a typed message and when a written reply arrives."
                      checked={s.uiSounds}
                      onChange={(v) => update({ uiSounds: v })}
                    />
                  </Group>
                </>
              ) : null}

              {tab === "voice" ? (
                <>
                  <Group title="Speaking">
                    <Toggle
                      label="Spoken replies"
                      hint={
                        voiceSupported
                          ? "Used in Voice, Text to voice and Vision. Chat always stays written."
                          : "This browser can't speak replies aloud."
                      }
                      checked={s.voiceEnabled}
                      onChange={(v) => update({ voiceEnabled: v })}
                    />
                    <Field label="Voice picker">
                      {(id) => (
                        <select
                          id={id}
                          value={
                            languageVoices.some((v) => v.voiceURI === s.voiceURI) ? s.voiceURI : ""
                          }
                          onChange={(e) => update({ voiceURI: e.target.value })}
                          className={fieldClass}
                        >
                          <option value="">Best available</option>
                          {languageVoices.map((v) => (
                            <option key={v.voiceURI} value={v.voiceURI}>
                              {v.name} ({v.lang})
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                    <Range
                      label="Volume"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={s.volume}
                      display={`${Math.round(s.volume * 100)}%`}
                      onChange={(v) => update({ volume: v })}
                    />
                    <Range
                      label="Speech speed"
                      min={0.6}
                      max={1.6}
                      step={0.05}
                      value={s.rate}
                      display={`${s.rate.toFixed(2)}x`}
                      onChange={(v) => update({ rate: v })}
                    />
                    <Range
                      label="Pitch"
                      min={0.5}
                      max={1.5}
                      step={0.05}
                      value={s.pitch}
                      display={s.pitch.toFixed(2)}
                      onChange={(v) => update({ pitch: v })}
                    />
                    <div className="stella-settings-row">
                      <Button
                        variant="outline"
                        className="stella-btn"
                        onClick={onTestVoice}
                        disabled={!voiceSupported}
                      >
                        Test voice
                      </Button>
                    </div>
                  </Group>
                  <Group title="Listening">
                    <Toggle
                      label="Greeting in Voice mode"
                      hint="Stella says hello each time you open Voice mode."
                      checked={s.voiceGreeting}
                      onChange={(v) => update({ voiceGreeting: v })}
                    />
                    <Toggle
                      label="Hands-free voice conversations"
                      hint="In Voice mode, Stella listens again after each reply. Stay quiet or tap the orb to end."
                      checked={s.voiceMode}
                      onChange={(v) => update({ voiceMode: v })}
                    />
                    <Segmented
                      label="Microphone mode"
                      value={s.micMode}
                      options={[
                        { value: "toggle", label: "Tap to toggle" },
                        { value: "push", label: "Push to talk" },
                      ]}
                      onChange={(v) => update({ micMode: v })}
                    />
                    <Range
                      label="Silence timeout"
                      min={800}
                      max={3000}
                      step={100}
                      value={s.silenceMs}
                      display={`${(s.silenceMs / 1000).toFixed(1)} s`}
                      onChange={(v) => update({ silenceMs: v })}
                    />
                  </Group>
                </>
              ) : null}

              {tab === "vision" ? (
                <>
                  <Group title="Keep watching">
                    <Segmented
                      label="How often Stella looks"
                      hint="Only while Keep watching is switched on. It still stops itself after five minutes."
                      value={String(s.visionInterval)}
                      options={VISION_INTERVALS.map((seconds) => ({
                        value: String(seconds),
                        label: `Every ${seconds} s`,
                      }))}
                      onChange={(v) => update({ visionInterval: Number(v) })}
                    />
                  </Group>
                  <Group title="Good to know" bare>
                    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
                      <li>Stella looks at the moment you ask, not at a continuous video.</li>
                      <li>Saved conversations keep her words, never the camera pictures.</li>
                      <li>Her voice in Vision follows the Voice settings.</li>
                    </ul>
                  </Group>
                </>
              ) : null}

              {tab === "apps" ? (
                <ConnectorsTab
                  enabled={enabledConnectors}
                  onToggleConnector={onToggleConnector}
                  {...(onAskAboutContent ? { onAskAboutContent } : {})}
                />
              ) : null}

              {tab === "account" ? (
                <>
                  <Group title={account.id ? "Signed in" : "This visit"} bare>
                    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
                      {account.avatarUrl ? (
                        <img src={account.avatarUrl} alt="" className="size-10 rounded-full" />
                      ) : (
                        <span className="grid size-10 place-items-center rounded-full bg-foreground text-sm font-semibold text-background">
                          {(s.name || account.email || "S").charAt(0).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {s.name.trim() || account.displayName || "Your account"}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{account.email}</p>
                      </div>
                      {account.id ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="stella-btn shrink-0"
                          onClick={onSignOut}
                        >
                          <LogOut className="size-3.5" aria-hidden />
                          Sign out
                        </Button>
                      ) : (
                        <Button asChild variant="outline" size="sm" className="stella-btn shrink-0">
                          <Link to="/auth" search={{ redirect: "/chat" }}>
                            <LogIn className="size-3.5" aria-hidden />
                            Sign in
                          </Link>
                        </Button>
                      )}
                    </div>
                  </Group>
                  <Group title="This conversation">
                    {account.id ? <Toggle
                      label="Keep a local backup"
                      hint="Threads sync to your account; also keep a backup on this device."
                      checked={s.rememberConversation}
                      onChange={(v) => update({ rememberConversation: v })}
                    /> : <p className="stella-settings-row text-sm text-muted-foreground">Your conversation and settings last only while this page is open. Export your conversation before leaving if you want to keep it.</p>}
                    <div className="stella-settings-row flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        className="stella-btn"
                        onClick={onExportConversation}
                        disabled={!hasConversation}
                      >
                        Export as .txt
                      </Button>
                      <Button
                        variant="outline"
                        className="stella-btn"
                        onClick={onClearConversation}
                        disabled={!hasConversation}
                      >
                        Clear conversation
                      </Button>
                    </div>
                  </Group>
                  <Group title="Start over">
                    <div className="stella-settings-row flex flex-wrap gap-2">
                      <Button variant="outline" className="stella-btn" onClick={onReplayTour}>
                        <RotateCcw className="size-3.5" aria-hidden />
                        Show the welcome tour again
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" className="stella-btn">
                            Reset all settings
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Reset all settings?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Appearance, personalisation and voice settings return to their
                              defaults. Your conversation is kept.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={onResetSettings}>Reset</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </Group>
                </>
              ) : null}

              {tab === "about" ? (
                <>
                  <Group bare>
                    <div className="flex items-center gap-4">
                      <img
                        src={stellaLogo}
                        alt="Stella logo"
                        width={48}
                        height={48}
                        className="stella-logo-breathe size-12"
                        loading="lazy"
                      />
                      <div>
                        <p className="text-2xl font-semibold leading-none tracking-[-0.03em] text-foreground">
                          Stella
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">Version {APP_VERSION}</p>
                      </div>
                    </div>
                    <p className="mt-4 text-sm text-muted-foreground">
                      Stella is a voice and chat assistant, an orb you can talk to.
                    </p>
                  </Group>
                  <Group title="Four ways to talk" bare>
                    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
                      <li>Chat: type and read animated replies beside Stella.</li>
                      <li>Voice: talk with Stella while her captions appear in front of her.</li>
                      <li>Text to voice: type to Stella and hear her answer.</li>
                      <li>Vision: turn on the camera and ask Stella what she sees.</li>
                    </ul>
                  </Group>
                  <Group title="Shortcuts">
                    <Shortcut keys={["Space"]} text="Interrupt Stella while she speaks" />
                    <Shortcut
                      keys={s.enterToSend ? ["Enter"] : ["Ctrl", "Enter"]}
                      text="Send your message"
                    />
                    <Shortcut
                      keys={s.enterToSend ? ["Shift", "Enter"] : ["Enter"]}
                      text="Start a new line"
                    />
                    <Shortcut keys={["Esc"]} text="Close settings or history" />
                  </Group>
                  <Group title="Made by" bare>
                    <div className="flex items-center gap-3">
                      <img
                        src={blacLogo}
                        alt="BLAC logo"
                        width={15}
                        height={24}
                        className="h-6 w-auto"
                        loading="lazy"
                      />
                      <p className="text-sm text-foreground">Stella is a product of BLAC</p>
                    </div>
                    <p className="mt-3 text-sm text-muted-foreground">
                      <a
                        href="https://blacdev.com"
                        target="_blank"
                        rel="noreferrer"
                        className="stella-field rounded-sm text-foreground underline underline-offset-4"
                      >
                        blacdev.com
                      </a>
                      <span className="px-2">·</span>
                      <a
                        href="mailto:hello.blac.dev@gmail.com"
                        className="stella-field rounded-sm text-foreground underline underline-offset-4"
                      >
                        hello.blac.dev@gmail.com
                      </a>
                    </p>
                    <p className="mt-3 text-sm text-muted-foreground">
                      Your conversations and settings are private to your account. Messages are sent
                      to Stella's AI service only to generate replies.
                    </p>
                  </Group>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
