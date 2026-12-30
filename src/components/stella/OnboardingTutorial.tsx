import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Brain,
  Calendar,
  Check,
  Compass,
  FolderOpen,
  GraduationCap,
  History,
  Keyboard,
  Lightbulb,
  ListTodo,
  Mail,
  MessageCircle,
  Mic,
  Pause,
  Play,
  Plug,
  SearchCheck,
  Settings2,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import orbImage from "@/assets/stella-orb.jpg";
import {
  LENGTHS,
  PERSONALITIES,
  ROLES,
  type Personality,
  type ResponseLength,
  type Role,
  type Settings,
} from "@/lib/stella/settings";
import { useFirebaseAuth } from "@/lib/firebase/auth-context";
import { cn } from "@/lib/utils";

import { Orb } from "./Orb";
import {
  ArchitecturalBackdrop,
  EASE_HEAVY,
  MaskReveal,
  PerspectiveTiltCard,
  ProButton,
  SPRING_HEAVY,
  SPRING_TACTILE,
} from "./SignInGate";

export type OnboardingProfile = Pick<
  Settings,
  "name" | "useName" | "role" | "aboutYou" | "customInstructions" | "personality" | "length"
>;

type Props = {
  open: boolean;
  initialSettings: OnboardingProfile;
  reduceMotion?: boolean;
  onSaveProfile: (patch: Partial<Settings>) => void;
  onComplete: (patch?: Partial<Settings>) => void;
};

type SetupStep =
  | "splash"
  | "name"
  | "role"
  | "purpose"
  | "instructions"
  | "connectors"
  | "ready"
  | "tour";

const SETUP_ORDER: readonly SetupStep[] = [
  "name",
  "role",
  "purpose",
  "instructions",
  "connectors",
  "ready",
];

const ROLE_ICONS: Record<Role, LucideIcon> = {
  Assistant: Sparkles,
  Tutor: GraduationCap,
  Coach: Compass,
  Brainstormer: Lightbulb,
  Critic: SearchCheck,
};

const PURPOSE_CHIPS = [
  "Coding & debugging",
  "Writing & editing",
  "Learning & studying",
  "Planning & goals",
  "Research & brainstorming",
  "Daily productivity",
] as const;

const INSTRUCTION_CHIPS = [
  "Keep answers concise",
  "Use bullet points when helpful",
  "Explain step by step",
  "Challenge weak assumptions",
  "Ask clarifying questions first",
  "Give practical examples",
] as const;

type TourStep = {
  id: string;
  icon: LucideIcon;
  title: string;
  body: string;
  round?: boolean;
};

// Steps whose target is not on screen (other modes) are skipped at tour start.
const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "orb",
    icon: Brain,
    title: "This is Stella",
    body: "The orb is Stella herself. It shifts as she listens, thinks, and replies.",
    round: true,
  },
  {
    id: "composer",
    icon: MessageCircle,
    title: "Write to her here",
    body: "Type a message and press Enter. In Chat, Stella answers quietly in writing.",
  },
  {
    id: "voice-bar",
    icon: Keyboard,
    title: "Type, and hear her answer",
    body: "Write your message here and Stella replies out loud. The Voice button lets you speak instead.",
  },
  {
    id: "voice-button",
    icon: Mic,
    title: "Talk hands-free",
    body: "Tap here and start speaking. Stella answers when you pause.",
  },
  {
    id: "modes",
    icon: ArrowLeftRight,
    title: "Four ways to talk",
    body: "Switch between Chat, Voice, Text to voice, and Vision whenever you like.",
  },
  {
    id: "history",
    icon: History,
    title: "Your conversations",
    body: "Every conversation is saved to your account. Open History to return to one or start a new one.",
  },
  {
    id: "connectors",
    icon: Plug,
    title: "Connect your Google apps",
    body: "Link Gmail, Calendar, Drive, and Tasks so Stella answers from your live schedule, emails, and files—always asking before making changes.",
    round: true,
  },
  {
    id: "settings",
    icon: Settings2,
    title: "Fine-tune anytime",
    body: "Change your name, role, instructions, voice, and look whenever you want.",
  },
];

const SHEET_BREAKPOINT = 640;
const MARGIN = 12;
const GAP = 16;
const SPOT_PADDING = 8;
const READY_AUTO_START_MS = 2800;
const TOUR_STEP_MS = 4200;

type Box = { top: number; left: number; width: number; height: number };
type Layout = { box: Box; vw: number; vh: number; cardHeight: number };

function findTarget(id: string): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`);
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    if (rect.bottom < 0 || rect.right < 0) continue;
    if (rect.top > window.innerHeight || rect.left > window.innerWidth) continue;
    if (
      typeof el.checkVisibility === "function" &&
      !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    ) {
      continue;
    }
    return el;
  }
  return null;
}

function cardWidth(vw: number) {
  return vw < SHEET_BREAKPOINT ? vw - MARGIN * 2 : Math.min(368, vw - MARGIN * 2);
}

function placeCard({ box, vw, vh, cardHeight }: Layout) {
  const width = cardWidth(vw);
  const bottomTop = Math.max(MARGIN, vh - cardHeight - MARGIN);
  const boxBottom = box.top + box.height;

  if (vw < SHEET_BREAKPOINT) {
    const hiddenAtBottom = Math.max(0, boxBottom - bottomTop);
    const hiddenAtTop = Math.max(0, MARGIN + cardHeight - box.top);
    return { top: hiddenAtTop < hiddenAtBottom ? MARGIN : bottomTop, left: MARGIN, width };
  }

  const clampX = (x: number) => Math.min(Math.max(x, MARGIN), vw - width - MARGIN);
  const centeredX = clampX(box.left + box.width / 2 - width / 2);
  const needed = cardHeight + GAP + MARGIN;

  if (vh - boxBottom >= needed) return { top: boxBottom + GAP, left: centeredX, width };
  if (box.top >= needed) return { top: box.top - cardHeight - GAP, left: centeredX, width };

  const centeredY = Math.min(
    Math.max(box.top + box.height / 2 - cardHeight / 2, MARGIN),
    bottomTop,
  );
  if (box.left >= width + GAP + MARGIN) {
    return { top: centeredY, left: box.left - width - GAP, width };
  }
  if (vw - box.left - box.width >= width + GAP + MARGIN) {
    return { top: centeredY, left: box.left + box.width + GAP, width };
  }
  return { top: bottomTop, left: centeredX, width };
}

function sameLayout(a: Layout, b: Layout) {
  return (
    a.vw === b.vw &&
    a.vh === b.vh &&
    a.cardHeight === b.cardHeight &&
    a.box.top === b.box.top &&
    a.box.left === b.box.left &&
    a.box.width === b.box.width &&
    a.box.height === b.box.height
  );
}

function togglePhraseInText(current: string, phrase: string): string {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(^|[.,;\\n]\\s*)${escaped}(?=\\s*([.,;\\n]|$))`, "i");
  if (pattern.test(current)) {
    return current
      .replace(pattern, "$1")
      .replace(/\s*([.,;])\s*([.,;])+/g, "$1")
      .replace(/^[\s.,;]+|[\s.,;]+$/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  const trimmed = current.trim();
  if (!trimmed) return phrase;
  const separator = trimmed.endsWith(".") || trimmed.endsWith(",") || trimmed.endsWith("\n") ? " " : ". ";
  return `${trimmed}${separator}${phrase}`;
}

function hasPhrase(current: string, phrase: string): boolean {
  return current.toLowerCase().includes(phrase.toLowerCase());
}

export function OnboardingTutorial({
  open,
  initialSettings,
  reduceMotion: reduceMotionProp = false,
  onSaveProfile,
  onComplete,
}: Props) {
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <TutorialFlow
      initialSettings={initialSettings}
      reduceMotionProp={reduceMotionProp}
      onSaveProfile={onSaveProfile}
      onComplete={onComplete}
    />,
    document.body,
  );
}

function TutorialFlow({
  initialSettings,
  reduceMotionProp,
  onSaveProfile,
  onComplete,
}: {
  initialSettings: OnboardingProfile;
  reduceMotionProp: boolean;
  onSaveProfile: (patch: Partial<Settings>) => void;
  onComplete: (patch?: Partial<Settings>) => void;
}) {
  const prefersReduced = useReducedMotion() ?? false;
  const reduceMotion =
    reduceMotionProp ||
    prefersReduced ||
    (typeof document !== "undefined" && document.documentElement.dataset["motion"] === "reduced");

  const [step, setStep] = useState<SetupStep>("splash");
  const [direction, setDirection] = useState(1);
  const [draft, setDraft] = useState<OnboardingProfile>(() => ({
    name: initialSettings.name,
    useName: initialSettings.useName,
    role: initialSettings.role,
    aboutYou: initialSettings.aboutYou,
    customInstructions: initialSettings.customInstructions,
    personality: initialSettings.personality,
    length: initialSettings.length,
  }));

  // Follow Stella's live accent color (this portal sits outside .stella-root).
  const [accent, setAccent] = useState("#e9edf3");
  useEffect(() => {
    const read = () => {
      const root = document.querySelector(".stella-root");
      if (root) {
        const value = getComputedStyle(root).getPropertyValue("--orb-c").trim();
        if (value) setAccent(value);
      }
    };
    read();
    const timer = window.setInterval(read, 400);
    return () => window.clearInterval(timer);
  }, []);

  const goTo = useCallback((next: SetupStep, dir = 1) => {
    setDirection(dir);
    setStep(next);
  }, []);

  const persistDraft = useCallback(() => {
    const cleaned: Partial<Settings> = {
      name: draft.name.trim().slice(0, 60),
      useName: draft.useName,
      role: draft.role,
      aboutYou: draft.aboutYou.trim().slice(0, 1000),
      customInstructions: draft.customInstructions.trim().slice(0, 2000),
      personality: draft.personality,
      length: draft.length,
    };
    onSaveProfile(cleaned);
    return cleaned;
  }, [draft, onSaveProfile]);

  const finishWithDraft = useCallback(() => {
    const cleaned = persistDraft();
    onComplete(cleaned);
  }, [onComplete, persistDraft]);

  const startTour = useCallback(() => {
    persistDraft();
    goTo("tour", 1);
  }, [goTo, persistDraft]);

  const skipAll = useCallback(() => {
    onComplete();
  }, [onComplete]);

  const style = { "--orb-c": accent } as CSSProperties;

  return (
    <div className="stella-tutorial fixed inset-0 z-[100]" style={style}>
      <AnimatePresence mode="wait">
        {step === "tour" ? (
          <Tour
            key="tour-phase"
            reduceMotion={reduceMotion}
            onComplete={() => onComplete()}
            onBackToSetup={() => goTo("ready", -1)}
          />
        ) : (
          <SetupStage
            key="setup-phase"
            step={step}
            direction={direction}
            draft={draft}
            setDraft={setDraft}
            accent={accent}
            reduceMotion={reduceMotion}
            onGoTo={goTo}
            onSkip={skipAll}
            onFinish={finishWithDraft}
            onStartTour={startTour}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

const slideVariants = {
  enter: (dir: number) => ({
    x: dir >= 0 ? 48 : -48,
    opacity: 0,
    filter: "blur(8px)",
    scale: 0.985,
  }),
  center: {
    x: 0,
    opacity: 1,
    filter: "blur(0px)",
    scale: 1,
    transition: { duration: 0.56, ease: EASE_HEAVY },
  },
  exit: (dir: number) => ({
    x: dir >= 0 ? -44 : 44,
    opacity: 0,
    filter: "blur(6px)",
    scale: 0.985,
    transition: { duration: 0.28, ease: [0.4, 0, 1, 1] as const },
  }),
};

function SetupStage({
  step,
  direction,
  draft,
  setDraft,
  accent,
  reduceMotion,
  onGoTo,
  onSkip,
  onFinish,
  onStartTour,
}: {
  step: Exclude<SetupStep, "tour">;
  direction: number;
  draft: OnboardingProfile;
  setDraft: React.Dispatch<React.SetStateAction<OnboardingProfile>>;
  accent: string;
  reduceMotion: boolean;
  onGoTo: (next: SetupStep, dir?: number) => void;
  onSkip: () => void;
  onFinish: () => void;
  onStartTour: () => void;
}) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const setupIndex = SETUP_ORDER.indexOf(step);
  const isSplash = step === "splash";
  const firstName = draft.name.trim().split(/\s+/)[0] ?? "";

  useEffect(() => {
    if (step === "name") {
      const id = window.setTimeout(() => nameInputRef.current?.focus({ preventScroll: true }), 140);
      return () => window.clearTimeout(id);
    }
    if (step === "ready") {
      const id = window.setTimeout(() => {
        onStartTour();
      }, READY_AUTO_START_MS);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [step, onStartTour]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onSkip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSkip]);

  const orbState =
    step === "splash"
      ? "idle"
      : step === "ready"
        ? "speaking"
        : step === "instructions" || step === "connectors"
          ? "thinking"
          : "listening";

  const { workspaceToken, workspaceEmail, connectWorkspace } = useFirebaseAuth();
  const [connectingApps, setConnectingApps] = useState(false);
  const [connectorNotice, setConnectorNotice] = useState<string | null>(null);

  const handleConnectWorkspace = async () => {
    setConnectingApps(true);
    setConnectorNotice(null);
    try {
      await connectWorkspace();
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        setConnectorNotice("Sign-in window closed. You can connect anytime later in Settings → Apps.");
      } else if (code === "auth/popup-blocked") {
        setConnectorNotice("Popup blocked. Allow popups and try again, or connect later in Settings → Apps.");
      } else {
        setConnectorNotice(
          err instanceof Error
            ? err.message
            : "Could not connect right now. You can connect anytime in Settings → Apps.",
        );
      }
    } finally {
      setConnectingApps(false);
    }
  };

  const handleNext = () => {
    if (step === "splash") onGoTo("name", 1);
    else if (step === "name") onGoTo("role", 1);
    else if (step === "role") onGoTo("purpose", 1);
    else if (step === "purpose") onGoTo("instructions", 1);
    else if (step === "instructions") onGoTo("connectors", 1);
    else if (step === "connectors") onGoTo("ready", 1);
  };

  const handleBack = () => {
    if (step === "name") onGoTo("splash", -1);
    else if (step === "role") onGoTo("name", -1);
    else if (step === "purpose") onGoTo("role", -1);
    else if (step === "instructions") onGoTo("purpose", -1);
    else if (step === "connectors") onGoTo("instructions", -1);
    else if (step === "ready") onGoTo("connectors", -1);
  };

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Personalize Stella"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: reduceMotion ? 0.12 : 0.45, ease: EASE_HEAVY }}
      className="fixed inset-0 flex min-h-screen flex-col items-center justify-center overflow-y-auto bg-[#030305]/96 px-4 py-8 backdrop-blur-xl sm:px-6"
    >
      <ArchitecturalBackdrop reduceMotion={reduceMotion} tone="white" />

      {/* Top skip control */}
      <div className="fixed right-[max(1.25rem,env(safe-area-inset-right))] top-[max(1.25rem,env(safe-area-inset-top))] z-30">
        <button
          type="button"
          onClick={onSkip}
          className="cursor-pointer rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-white/62 backdrop-blur-md transition-all hover:border-white/[0.28] hover:bg-white/[0.08] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Skip setup
        </button>
      </div>

      {/* Center monolith card */}
      <PerspectiveTiltCard
        reduceMotion={reduceMotion}
        className={cn(
          "relative z-10 w-full transition-[max-width] duration-500",
          isSplash ? "max-w-[30rem]" : "max-w-[34rem]",
        )}
        innerClassName="p-6 sm:p-8"
      >
        {/* Live spinning Stella orb reacting to each onboarding step */}
        <motion.div
          layout={!reduceMotion}
          transition={SPRING_HEAVY}
          className={cn(
            "relative mx-auto flex items-center justify-center",
            isSplash ? "mb-4 h-[132px]" : "mb-3 h-[84px]",
          )}
          style={
            {
              "--orb-c": accent,
              "--orb-size": isSplash ? "108px" : "66px",
              "--orb-mult": 1,
            } as unknown as Record<string, string | number>
          }
        >
          <Orb
            state={orbState}
            intensity={isSplash ? 1.15 : 1.0}
            getLevel={() => null}
            imageUrl={orbImage}
            aria-hidden
            tabIndex={-1}
            className="orb pointer-events-none"
          />
        </motion.div>

        {/* Animated step progress rail */}
        {!isSplash ? (
          <div className="mb-5">
            <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-white/48">
              <span className="tabular-nums">
                Step {setupIndex + 1} of {SETUP_ORDER.length}
              </span>
              <span className="capitalize">{step}</span>
            </div>
            <div className="grid grid-cols-6 gap-1.5" aria-hidden>
              {SETUP_ORDER.map((id, i) => (
                <div
                  key={id}
                  className="relative h-1 overflow-hidden rounded-full bg-white/[0.1]"
                >
                  <motion.div
                    initial={false}
                    animate={{ scaleX: i <= setupIndex ? 1 : 0 }}
                    transition={{ duration: reduceMotion ? 0.1 : 0.48, ease: EASE_HEAVY }}
                    className="h-full w-full origin-left rounded-full bg-white"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Dynamic step content */}
        <AnimatePresence mode="wait" custom={direction} initial={false}>
          {step === "splash" ? (
            <motion.div
              key="splash"
              custom={direction}
              {...(!reduceMotion ? { variants: slideVariants } : {})}
              initial={reduceMotion ? false : "enter"}
              animate="center"
              exit="exit"
              className="text-center"
            >
              <MaskReveal delay={0.08} reduceMotion={reduceMotion}>
                <h2 className="text-[1.95rem] font-semibold tracking-[-0.035em] text-white sm:text-[2.2rem]">
                  Welcome to Stella
                </h2>
              </MaskReveal>
              <MaskReveal delay={0.18} reduceMotion={reduceMotion}>
                <p className="mx-auto mt-2 max-w-[24rem] text-sm leading-relaxed text-white/58">
                  Before we start, tell me your name, who you want me to be, and how you like your
                  answers. Takes under a minute.
                </p>
              </MaskReveal>

              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.28, ease: EASE_HEAVY }}
                className="mt-7 flex flex-col items-center gap-3"
              >
                <ProButton
                  type="button"
                  variant="primary"
                  reduceMotion={reduceMotion}
                  onClick={handleNext}
                  className="w-full"
                  innerClassName="h-12 px-6 text-sm"
                >
                  <span>Personalize Stella</span>
                  <ArrowRight
                    className="size-4 transition-transform duration-300 group-hover:translate-x-1"
                    aria-hidden
                  />
                </ProButton>
                <button
                  type="button"
                  onClick={() => onGoTo("tour", 1)}
                  className="cursor-pointer text-xs font-medium text-white/52 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  Just show me the tour
                </button>
              </motion.div>
            </motion.div>
          ) : null}

          {step === "name" ? (
            <motion.div
              key="name"
              custom={direction}
              {...(!reduceMotion ? { variants: slideVariants } : {})}
              initial={reduceMotion ? false : "enter"}
              animate="center"
              exit="exit"
            >
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, delay: reduceMotion ? 0 : 0.04, ease: EASE_HEAVY }}
                className="flex items-center gap-2 text-xs font-medium text-white/50"
              >
                <UserRound className="size-3.5" aria-hidden />
                <span>Introduction</span>
              </motion.div>
              <MaskReveal delay={0.08} reduceMotion={reduceMotion}>
                <h2 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em] text-white">
                  What should Stella call you?
                </h2>
              </MaskReveal>
              <motion.p
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: reduceMotion ? 0 : 0.14, ease: EASE_HEAVY }}
                className="mt-1.5 text-sm text-white/54"
              >
                She'll use this to keep conversations feeling personal and natural.
              </motion.p>

              <motion.form
                initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.44, delay: reduceMotion ? 0 : 0.18, ease: EASE_HEAVY }}
                className="mt-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  handleNext();
                }}
              >
                <label htmlFor="onboard-name" className="sr-only">
                  Your name
                </label>
                <input
                  ref={nameInputRef}
                  id="onboard-name"
                  type="text"
                  maxLength={60}
                  value={draft.name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Enter your name or nickname"
                  autoComplete="given-name"
                  className="h-12 w-full rounded-2xl border border-white/[0.14] bg-white/[0.04] px-4 text-base text-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] outline-hidden transition-all placeholder:text-white/35 focus:border-white/50 focus:bg-white/[0.07] focus:shadow-[0_0_0_3px_rgba(255,255,255,0.08)]"
                />

                <AnimatePresence initial={false}>
                  {firstName ? (
                    <motion.p
                      key="greeting-preview"
                      initial={reduceMotion ? false : { opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.28, ease: EASE_HEAVY }}
                      className="mt-2.5 text-xs text-white/68"
                    >
                      Nice to meet you, <span className="font-medium text-white">{firstName}</span>.
                    </motion.p>
                  ) : null}
                </AnimatePresence>

                <motion.label
                  {...(!reduceMotion ? { whileHover: { x: 2 }, whileTap: { scale: 0.99 } } : {})}
                  className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3.5 py-2.5 text-xs text-white/75 transition-colors hover:border-white/[0.16]"
                >
                  <span>Address me by my name in replies</span>
                  <input
                    type="checkbox"
                    checked={draft.useName}
                    onChange={(e) => setDraft((prev) => ({ ...prev, useName: e.target.checked }))}
                    className="size-4 cursor-pointer accent-white"
                  />
                </motion.label>

                <NavFooter
                  reduceMotion={reduceMotion}
                  onBack={handleBack}
                  onNext={handleNext}
                  nextLabel={draft.name.trim() ? "Continue" : "Skip"}
                />
              </motion.form>
            </motion.div>
          ) : null}

          {step === "role" ? (
            <motion.div
              key="role"
              custom={direction}
              {...(!reduceMotion ? { variants: slideVariants } : {})}
              initial={reduceMotion ? false : "enter"}
              animate="center"
              exit="exit"
            >
              <MaskReveal delay={0.04} reduceMotion={reduceMotion}>
                <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">
                  What role should Stella play?
                </h2>
              </MaskReveal>
              <motion.p
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.38, delay: reduceMotion ? 0 : 0.1, ease: EASE_HEAVY }}
                className="mt-1.5 text-sm text-white/54"
              >
                Pick the default mindset she brings to every conversation.
              </motion.p>

              <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Stella's role">
                {ROLES.map(({ value, hint }, idx) => {
                  const Icon = ROLE_ICONS[value];
                  const selected = draft.role === value;
                  return (
                    <motion.button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.42,
                        delay: reduceMotion ? 0 : 0.08 + idx * 0.045,
                        ease: EASE_HEAVY,
                      }}
                      {...(!reduceMotion ? { whileHover: { x: 3 }, whileTap: { scale: 0.985 } } : {})}
                      onClick={() => setDraft((prev) => ({ ...prev, role: value }))}
                      className={cn(
                        "relative flex w-full cursor-pointer items-center gap-3.5 overflow-hidden rounded-2xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        selected
                          ? "border-white/40 text-white"
                          : "border-white/[0.09] bg-white/[0.02] text-white/75 hover:border-white/[0.22] hover:bg-white/[0.04]",
                      )}
                    >
                      {selected ? (
                        <motion.span
                          layoutId="onboard-role-highlight"
                          transition={SPRING_TACTILE}
                          aria-hidden
                          className="absolute inset-0 -z-10 bg-gradient-to-r from-white/[0.14] via-white/[0.08] to-transparent"
                        />
                      ) : null}
                      <span
                        className={cn(
                          "grid size-9 shrink-0 place-items-center rounded-xl border transition-colors",
                          selected
                            ? "border-white/35 bg-white text-[#09090b]"
                            : "border-white/[0.12] bg-white/[0.04] text-white/70",
                        )}
                      >
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-white">{value}</span>
                        <span className="block truncate text-xs text-white/52">{hint}</span>
                      </span>
                      <motion.span
                        animate={
                          selected && !reduceMotion ? { scale: [0.65, 1.15, 1] } : { scale: 1 }
                        }
                        transition={SPRING_TACTILE}
                        className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-full border transition-all",
                          selected
                            ? "border-white bg-white text-[#09090b]"
                            : "border-white/20 text-transparent",
                        )}
                        aria-hidden
                      >
                        <Check className="size-3" />
                      </motion.span>
                    </motion.button>
                  );
                })}
              </div>

              <NavFooter
                reduceMotion={reduceMotion}
                onBack={handleBack}
                onNext={handleNext}
                nextLabel="Continue"
              />
            </motion.div>
          ) : null}

          {step === "purpose" ? (
            <motion.div
              key="purpose"
              custom={direction}
              {...(!reduceMotion ? { variants: slideVariants } : {})}
              initial={reduceMotion ? false : "enter"}
              animate="center"
              exit="exit"
            >
              <MaskReveal delay={0.04} reduceMotion={reduceMotion}>
                <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">
                  What do you want Stella for?
                </h2>
              </MaskReveal>
              <motion.p
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.38, delay: reduceMotion ? 0 : 0.1, ease: EASE_HEAVY }}
                className="mt-1.5 text-sm text-white/54"
              >
                Tap a few quick topics or describe your goals and what she should know about you.
              </motion.p>

              <div className="mt-4 flex flex-wrap gap-2">
                {PURPOSE_CHIPS.map((chip, idx) => {
                  const active = hasPhrase(draft.aboutYou, chip);
                  return (
                    <motion.button
                      key={chip}
                      type="button"
                      aria-pressed={active}
                      initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        duration: 0.34,
                        delay: reduceMotion ? 0 : 0.08 + idx * 0.035,
                        ease: EASE_HEAVY,
                      }}
                      {...(!reduceMotion ? { whileHover: { y: -1 }, whileTap: { scale: 0.95 } } : {})}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          aboutYou: togglePhraseInText(prev.aboutYou, chip),
                        }))
                      }
                      className={cn(
                        "cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        active
                          ? "border-white bg-white text-[#09090b] shadow-[0_4px_16px_rgba(255,255,255,0.2)]"
                          : "border-white/[0.14] bg-white/[0.03] text-white/75 hover:border-white/[0.3] hover:bg-white/[0.07] hover:text-white",
                      )}
                    >
                      {chip}
                    </motion.button>
                  );
                })}
              </div>

              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: reduceMotion ? 0 : 0.22, ease: EASE_HEAVY }}
              >
                <label htmlFor="onboard-about" className="mt-4 block text-xs font-medium text-white/58">
                  About you & your goals
                </label>
                <textarea
                  id="onboard-about"
                  rows={3}
                  maxLength={1000}
                  value={draft.aboutYou}
                  onChange={(e) => setDraft((prev) => ({ ...prev, aboutYou: e.target.value }))}
                  placeholder="Example: I'm building a web app and learning TypeScript. Help me debug faster and plan features."
                  className="mt-1.5 w-full resize-none rounded-2xl border border-white/[0.14] bg-white/[0.04] px-4 py-3 text-sm leading-relaxed text-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] outline-hidden transition-all placeholder:text-white/32 focus:border-white/50 focus:bg-white/[0.07] focus:shadow-[0_0_0_3px_rgba(255,255,255,0.08)]"
                />
              </motion.div>

              <NavFooter
                reduceMotion={reduceMotion}
                onBack={handleBack}
                onNext={handleNext}
                nextLabel={draft.aboutYou.trim() ? "Continue" : "Skip"}
              />
            </motion.div>
          ) : null}

          {step === "instructions" ? (
            <motion.div
              key="instructions"
              custom={direction}
              {...(!reduceMotion ? { variants: slideVariants } : {})}
              initial={reduceMotion ? false : "enter"}
              animate="center"
              exit="exit"
            >
              <MaskReveal delay={0.04} reduceMotion={reduceMotion}>
                <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">
                  How should Stella reply?
                </h2>
              </MaskReveal>
              <motion.p
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, delay: reduceMotion ? 0 : 0.1, ease: EASE_HEAVY }}
                className="mt-1.5 text-sm text-white/54"
              >
                Set her tone, length, and any custom rules she should always follow.
              </motion.p>

              {/* Tone selector */}
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.38, delay: reduceMotion ? 0 : 0.14, ease: EASE_HEAVY }}
                className="mt-4"
              >
                <span className="text-xs font-medium text-white/58">Personality</span>
                <div
                  role="radiogroup"
                  aria-label="Personality"
                  className="mt-1.5 grid grid-cols-5 gap-1 rounded-2xl border border-white/[0.12] bg-white/[0.03] p-1"
                >
                  {PERSONALITIES.map((item: Personality) => {
                    const active = draft.personality === item;
                    return (
                      <motion.button
                        key={item}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        {...(!reduceMotion ? { whileTap: { scale: 0.95 } } : {})}
                        onClick={() => setDraft((prev) => ({ ...prev, personality: item }))}
                        className={cn(
                          "relative z-10 h-8 cursor-pointer rounded-xl text-[11px] font-medium transition-colors sm:text-xs",
                          active ? "text-[#09090b]" : "text-white/64 hover:text-white",
                        )}
                      >
                        {active ? (
                          <motion.span
                            layoutId="onboard-personality-pill"
                            transition={SPRING_TACTILE}
                            className="absolute inset-0 -z-10 rounded-xl bg-white shadow-[0_3px_12px_rgba(255,255,255,0.2)]"
                          />
                        ) : null}
                        {item}
                      </motion.button>
                    );
                  })}
                </div>
              </motion.div>

              {/* Length selector */}
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.38, delay: reduceMotion ? 0 : 0.19, ease: EASE_HEAVY }}
                className="mt-3"
              >
                <span className="text-xs font-medium text-white/58">Reply length</span>
                <div
                  role="radiogroup"
                  aria-label="Reply length"
                  className="mt-1.5 grid grid-cols-3 gap-1 rounded-2xl border border-white/[0.12] bg-white/[0.03] p-1"
                >
                  {LENGTHS.map((item: ResponseLength) => {
                    const active = draft.length === item;
                    return (
                      <motion.button
                        key={item}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        {...(!reduceMotion ? { whileTap: { scale: 0.95 } } : {})}
                        onClick={() => setDraft((prev) => ({ ...prev, length: item }))}
                        className={cn(
                          "relative z-10 h-8 cursor-pointer rounded-xl text-xs font-medium transition-colors",
                          active ? "text-[#09090b]" : "text-white/64 hover:text-white",
                        )}
                      >
                        {active ? (
                          <motion.span
                            layoutId="onboard-length-pill"
                            transition={SPRING_TACTILE}
                            className="absolute inset-0 -z-10 rounded-xl bg-white shadow-[0_3px_12px_rgba(255,255,255,0.2)]"
                          />
                        ) : null}
                        {item}
                      </motion.button>
                    );
                  })}
                </div>
              </motion.div>

              {/* Quick instruction rules */}
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {INSTRUCTION_CHIPS.map((chip, idx) => {
                  const active = hasPhrase(draft.customInstructions, chip);
                  return (
                    <motion.button
                      key={chip}
                      type="button"
                      aria-pressed={active}
                      initial={reduceMotion ? false : { opacity: 0, y: 6, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        duration: 0.3,
                        delay: reduceMotion ? 0 : 0.22 + idx * 0.03,
                        ease: EASE_HEAVY,
                      }}
                      {...(!reduceMotion ? { whileHover: { y: -1 }, whileTap: { scale: 0.95 } } : {})}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          customInstructions: togglePhraseInText(prev.customInstructions, chip),
                        }))
                      }
                      className={cn(
                        "cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        active
                          ? "border-white bg-white text-[#09090b]"
                          : "border-white/[0.12] bg-white/[0.03] text-white/70 hover:border-white/[0.28] hover:text-white",
                      )}
                    >
                      {chip}
                    </motion.button>
                  );
                })}
              </div>

              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, delay: reduceMotion ? 0 : 0.28, ease: EASE_HEAVY }}
              >
                <label
                  htmlFor="onboard-instructions"
                  className="mt-3 block text-xs font-medium text-white/58"
                >
                  Custom instructions
                </label>
                <textarea
                  id="onboard-instructions"
                  rows={3}
                  maxLength={2000}
                  value={draft.customInstructions}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, customInstructions: e.target.value }))
                  }
                  placeholder="Example: Skip fluff. Give code first, then explain briefly."
                  className="mt-1.5 w-full resize-none rounded-2xl border border-white/[0.14] bg-white/[0.04] px-4 py-2.5 text-sm leading-relaxed text-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] outline-hidden transition-all placeholder:text-white/32 focus:border-white/50 focus:bg-white/[0.07] focus:shadow-[0_0_0_3px_rgba(255,255,255,0.08)]"
                />
              </motion.div>

              <NavFooter
                reduceMotion={reduceMotion}
                onBack={handleBack}
                onNext={handleNext}
                nextLabel="Next: Apps"
              />
            </motion.div>
          ) : null}

          {step === "connectors" ? (
            <motion.div
              key="connectors"
              custom={direction}
              {...(!reduceMotion ? { variants: slideVariants } : {})}
              initial={reduceMotion ? false : "enter"}
              animate="center"
              exit="exit"
            >
              <motion.div
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.34, delay: reduceMotion ? 0 : 0.04, ease: EASE_HEAVY }}
                className="flex items-center gap-2 text-xs font-medium text-white/50"
              >
                <Plug className="size-3.5" aria-hidden />
                <span>App connectors</span>
              </motion.div>
              <MaskReveal delay={0.08} reduceMotion={reduceMotion}>
                <h2 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em] text-white">
                  Connect your Google apps
                </h2>
              </MaskReveal>
              <motion.p
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.38, delay: reduceMotion ? 0 : 0.14, ease: EASE_HEAVY }}
                className="mt-1.5 text-sm text-white/54"
              >
                Let Stella read your live emails, calendar, Drive files, and tasks—always asking
                before making changes or sending anything.
              </motion.p>

              {/* Small animated hub opening sequence */}
              <ConnectorsHubOpening
                connected={Boolean(workspaceToken)}
                reduceMotion={reduceMotion}
              />

              {workspaceToken ? (
                <motion.div
                  initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: EASE_HEAVY }}
                  className="mt-3 flex items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/[0.08] px-4 py-2.5 text-xs text-white"
                >
                  <Check className="size-3.5 text-white" aria-hidden />
                  <span className="truncate">
                    Connected as <strong className="font-semibold">{workspaceEmail ?? "Google account"}</strong>
                  </span>
                </motion.div>
              ) : (
                <div className="mt-4 flex flex-col items-center gap-2">
                  <ProButton
                    type="button"
                    variant="secondary"
                    reduceMotion={reduceMotion}
                    disabled={connectingApps}
                    onClick={() => void handleConnectWorkspace()}
                    className="w-full"
                    innerClassName="h-11 px-5 text-xs"
                  >
                    <Plug className="size-3.5" aria-hidden />
                    <span>{connectingApps ? "Connecting Google…" : "Connect Google Workspace"}</span>
                  </ProButton>
                  {connectorNotice ? (
                    <p className="text-center text-[11px] leading-relaxed text-white/58">
                      {connectorNotice}
                    </p>
                  ) : (
                    <p className="text-center text-[11px] text-white/42">
                      Optional — you can also connect or disconnect anytime in Settings → Apps.
                    </p>
                  )}
                </div>
              )}

              <NavFooter
                reduceMotion={reduceMotion}
                onBack={handleBack}
                onNext={handleNext}
                nextLabel={workspaceToken ? "Review setup" : "Maybe later"}
              />
            </motion.div>
          ) : null}

          {step === "ready" ? (
            <motion.div
              key="ready"
              custom={direction}
              {...(!reduceMotion ? { variants: slideVariants } : {})}
              initial={reduceMotion ? false : "enter"}
              animate="center"
              exit="exit"
              className="text-center"
            >
              <motion.div
                initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={reduceMotion ? { duration: 0.1 } : { ...SPRING_HEAVY, delay: 0.04 }}
                className="mx-auto mb-2.5 grid size-10 place-items-center rounded-full border border-white/25 bg-white/[0.09] text-white"
                aria-hidden
              >
                <Check className="size-4" />
              </motion.div>
              <MaskReveal delay={0.08} reduceMotion={reduceMotion}>
                <h2 className="text-2xl font-semibold tracking-[-0.03em] text-white">
                  {firstName ? `You're all set, ${firstName}` : "Stella is tuned to you"}
                </h2>
              </MaskReveal>
              <motion.p
                initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.36, delay: reduceMotion ? 0 : 0.14, ease: EASE_HEAVY }}
                className="mt-1.5 text-sm text-white/56"
              >
                Everything below saves to your profile and can be changed anytime in Settings.
              </motion.p>

              {/* Clean unboxed summary rows */}
              <div className="mt-5 divide-y divide-white/[0.08] border-y border-white/[0.08] text-left text-xs">
                <SummaryRow
                  index={0}
                  reduceMotion={reduceMotion}
                  label="Calling you"
                  value={draft.name.trim() ? (draft.useName ? draft.name.trim() : `${draft.name.trim()} (hidden)`) : "No name set"}
                />
                <SummaryRow
                  index={1}
                  reduceMotion={reduceMotion}
                  label="Profile"
                  value={`${draft.role} · ${draft.personality} · ${draft.length}`}
                />
                <SummaryRow
                  index={2}
                  reduceMotion={reduceMotion}
                  label="Using her for"
                  value={draft.aboutYou.trim() || "General everyday help"}
                />
                <SummaryRow
                  index={3}
                  reduceMotion={reduceMotion}
                  label="Instructions"
                  value={draft.customInstructions.trim() || "Standard behavior"}
                />
                <SummaryRow
                  index={4}
                  reduceMotion={reduceMotion}
                  label="Apps"
                  value={
                    workspaceToken
                      ? `Google Workspace connected${workspaceEmail ? ` (${workspaceEmail})` : ""}`
                      : "Optional — add anytime in Settings → Apps"
                  }
                />
              </div>

              <div className="mt-6 grid gap-2.5">
                <ProButton
                  type="button"
                  variant="primary"
                  reduceMotion={reduceMotion}
                  onClick={onStartTour}
                  className="w-full"
                  innerClassName="h-12 px-6 text-sm"
                >
                  <span>Start tour</span>
                  <ArrowRight
                    className="size-4 transition-transform duration-300 group-hover:translate-x-1"
                    aria-hidden
                  />
                </ProButton>
                <div className="h-1 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
                  <motion.div
                    key="ready-countdown"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{
                      duration: reduceMotion ? 0 : READY_AUTO_START_MS / 1000,
                      ease: "linear",
                    }}
                    className="h-full w-full origin-left rounded-full bg-white/85"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleBack}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-medium text-white/58 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <ArrowLeft className="size-3.5" aria-hidden />
                    <span>Edit setup</span>
                  </button>
                  <button
                    type="button"
                    onClick={onFinish}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-medium text-white/70 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span>Skip tour</span>
                    <ArrowRight className="size-3.5" aria-hidden />
                  </button>
                </div>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </PerspectiveTiltCard>
    </motion.div>
  );
}

const CONNECTOR_NODES: readonly {
  id: string;
  label: string;
  icon: LucideIcon;
  angle: number;
  offsetX: number;
  offsetY: number;
}[] = [
  { id: "gmail", label: "Gmail", icon: Mail, angle: -135, offsetX: -112, offsetY: -42 },
  { id: "calendar", label: "Calendar", icon: Calendar, angle: -45, offsetX: 112, offsetY: -42 },
  { id: "drive", label: "Drive", icon: FolderOpen, angle: 135, offsetX: -112, offsetY: 42 },
  { id: "tasks", label: "Tasks", icon: ListTodo, angle: 45, offsetX: 112, offsetY: 42 },
];

function ConnectorsHubOpening({
  connected,
  reduceMotion,
}: {
  connected: boolean;
  reduceMotion: boolean;
}) {
  return (
    <div
      className="relative mx-auto mt-4 flex h-[156px] w-full max-w-[320px] items-center justify-center overflow-hidden rounded-2xl border border-white/[0.1] bg-white/[0.025]"
      aria-label="Google Workspace apps connecting to Stella"
    >
      {/* Subtle one-shot radial sheen opening across the hub */}
      {!reduceMotion ? (
        <motion.span
          aria-hidden
          initial={{ opacity: 0, scale: 0.35 }}
          animate={{ opacity: [0, 0.5, 0.16], scale: [0.35, 1.35, 1] }}
          transition={{ duration: 1.1, ease: EASE_HEAVY }}
          className="pointer-events-none absolute size-44 rounded-full"
          style={{
            background:
              "radial-gradient(circle, color-mix(in oklab, var(--orb-c) 38%, transparent) 0%, transparent 70%)",
          }}
        />
      ) : null}

      {/* Animated connector tether lines drawing outward from center */}
      <svg
        viewBox="0 0 320 156"
        className="pointer-events-none absolute inset-0 size-full"
        aria-hidden
      >
        {CONNECTOR_NODES.map((node, i) => (
          <motion.line
            key={node.id}
            x1={160}
            y1={78}
            x2={160 + node.offsetX * 0.72}
            y2={78 + node.offsetY}
            stroke={connected ? "rgba(255,255,255,0.48)" : "rgba(255,255,255,0.2)"}
            strokeWidth={connected ? 1.5 : 1}
            strokeDasharray={connected ? "0" : "3 4"}
            initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{
              duration: reduceMotion ? 0.1 : 0.62,
              delay: reduceMotion ? 0 : 0.14 + i * 0.08,
              ease: EASE_HEAVY,
            }}
          />
        ))}
      </svg>

      {/* Center Stella hub pulse */}
      <motion.div
        initial={reduceMotion ? false : { scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={reduceMotion ? { duration: 0.1 } : { ...SPRING_HEAVY, delay: 0.04 }}
        className="relative z-10 grid size-12 place-items-center rounded-2xl border border-white/25 bg-[#0c0d11]/95 shadow-[0_0_28px_color-mix(in_oklab,var(--orb-c)_45%,transparent)]"
      >
        {!reduceMotion ? (
          <motion.span
            aria-hidden
            animate={{ scale: [1, 1.38, 1], opacity: [0.45, 0, 0.45] }}
            transition={{ duration: 2.8, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
            className="pointer-events-none absolute inset-0 rounded-2xl border border-white/35"
          />
        ) : null}
        <Sparkles className="size-5 text-white" aria-hidden />
      </motion.div>

      {/* Four Google Workspace tiles fanning open from the center */}
      {CONNECTOR_NODES.map((node, i) => {
        const Icon = node.icon;
        return (
          <motion.div
            key={node.id}
            initial={
              reduceMotion
                ? false
                : { x: 0, y: 0, scale: 0.4, opacity: 0, filter: "blur(6px)" }
            }
            animate={{
              x: node.offsetX,
              y: reduceMotion ? node.offsetY : [node.offsetY, node.offsetY - 2.5, node.offsetY],
              scale: 1,
              opacity: 1,
              filter: "blur(0px)",
            }}
            transition={
              reduceMotion
                ? { duration: 0.1 }
                : {
                    x: { ...SPRING_HEAVY, delay: 0.18 + i * 0.09 },
                    scale: { ...SPRING_HEAVY, delay: 0.18 + i * 0.09 },
                    opacity: { duration: 0.36, delay: 0.18 + i * 0.09, ease: EASE_HEAVY },
                    filter: { duration: 0.36, delay: 0.18 + i * 0.09, ease: EASE_HEAVY },
                    y: {
                      duration: 3.4 + i * 0.35,
                      delay: 0.65 + i * 0.15,
                      repeat: Number.POSITIVE_INFINITY,
                      ease: "easeInOut",
                    },
                  }
            }
            {...(!reduceMotion ? { whileHover: { scale: 1.08 } } : {})}
            className={cn(
              "absolute z-10 flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium backdrop-blur-md",
              connected
                ? "border-white/35 bg-white/[0.12] text-white shadow-[0_4px_16px_rgba(255,255,255,0.08)]"
                : "border-white/[0.14] bg-[#0b0c10]/90 text-white/85",
            )}
          >
            <Icon className="size-3.5 text-orb" aria-hidden />
            <span>{node.label}</span>
          </motion.div>
        );
      })}
    </div>
  );
}

function SummaryRow({
  label,
  value,
  index,
  reduceMotion,
}: {
  label: string;
  value: string;
  index: number;
  reduceMotion: boolean;
}) {
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.34, delay: reduceMotion ? 0 : 0.12 + index * 0.055, ease: EASE_HEAVY }}
      className="grid grid-cols-[6.75rem_minmax(0,1fr)] items-baseline gap-3 py-2.5"
    >
      <span className="text-white/44">{label}</span>
      <span className="line-clamp-2 text-white/88">{value}</span>
    </motion.div>
  );
}

function NavFooter({
  reduceMotion,
  onBack,
  onNext,
  nextLabel,
}: {
  reduceMotion: boolean;
  onBack: () => void;
  onNext: () => void;
  nextLabel: string;
}) {
  return (
    <div className="mt-6 flex items-center justify-between gap-3">
      <motion.button
        type="button"
        onClick={onBack}
        {...(!reduceMotion ? { whileHover: { x: -2 }, whileTap: { scale: 0.96 } } : {})}
        className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-white/58 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-2 focus-visible:outline-ring"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        <span>Back</span>
      </motion.button>

      <ProButton
        type="button"
        variant="primary"
        reduceMotion={reduceMotion}
        onClick={onNext}
        innerClassName="h-10 px-5 text-xs"
      >
        <span>{nextLabel}</span>
        <ArrowRight
          className="size-3.5 transition-transform duration-300 group-hover:translate-x-1"
          aria-hidden
        />
      </ProButton>
    </div>
  );
}

function Tour({
  reduceMotion,
  onComplete,
  onBackToSetup,
}: {
  reduceMotion: boolean;
  onComplete: () => void;
  onBackToSetup: () => void;
}) {
  const [steps] = useState(() => TOUR_STEPS.filter((step) => findTarget(step.id) !== null));
  const [index, setIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [layout, setLayout] = useState<Layout | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const step = steps[index];
  const stepId = step?.id;
  const isLast = index === steps.length - 1;

  const measure = useCallback(() => {
    if (!stepId) return;
    const target = findTarget(stepId);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardHeight = cardRef.current?.offsetHeight ?? 0;
    setLayout((previous) => {
      let box = previous?.box ?? null;
      if (target) {
        const rect = target.getBoundingClientRect();
        const left = Math.max(4, rect.left - SPOT_PADDING);
        const top = Math.max(4, rect.top - SPOT_PADDING);
        box = {
          left,
          top,
          width: Math.min(vw - 4, rect.right + SPOT_PADDING) - left,
          height: Math.min(vh - 4, rect.bottom + SPOT_PADDING) - top,
        };
      }
      if (!box) return previous;
      const next: Layout = { box, vw, vh, cardHeight };
      return previous && sameLayout(previous, next) ? previous : next;
    });
  }, [stepId]);

  useLayoutEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    const timer = window.setInterval(measure, 200);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
      window.clearInterval(timer);
    };
  }, [measure]);

  useEffect(() => {
    if (steps.length === 0) onComplete();
  }, [steps.length, onComplete]);

  useEffect(() => {
    cardRef.current
      ?.querySelector<HTMLButtonElement>("[data-tour-next]")
      ?.focus({ preventScroll: true });
  }, [index]);

  const goNext = useCallback(() => {
    if (isLast) onComplete();
    else setIndex((current) => Math.min(steps.length - 1, current + 1));
  }, [isLast, onComplete, steps.length]);

  const goBack = useCallback(() => {
    if (index === 0) onBackToSetup();
    else setIndex((current) => Math.max(0, current - 1));
  }, [index, onBackToSetup]);

  useEffect(() => {
    if (!autoPlay || steps.length === 0) return undefined;
    const timer = window.setTimeout(goNext, TOUR_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [autoPlay, goNext, index, steps.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onComplete();
      else if (event.key === "ArrowRight") goNext();
      else if (event.key === "ArrowLeft") goBack();
      else if (event.key === " ") {
        event.preventDefault();
        setAutoPlay((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goBack, goNext, onComplete]);

  if (!step) return null;

  const StepIcon = step.icon;
  const card = layout ? placeCard(layout) : null;
  const box = layout?.box;

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0.12 : 0.35, ease: EASE_HEAVY }}
      className="fixed inset-0"
    >
      <div className="stella-tour-block" aria-hidden />

      {box ? (
        <motion.div
          className="pointer-events-none fixed z-[101]"
          aria-hidden
          initial={false}
          animate={{
            top: box.top,
            left: box.left,
            width: box.width,
            height: box.height,
            borderRadius: step.round
              ? Math.max(box.width, box.height) / 2
              : Math.min(box.height / 2, 26),
          }}
          transition={reduceMotion ? { duration: 0.1 } : SPRING_HEAVY}
          style={{
            boxShadow:
              "0 0 0 9999px rgba(3, 3, 5, 0.72), 0 0 0 1px rgba(255,255,255,0.45), 0 0 38px color-mix(in oklab, var(--orb-c) 55%, transparent)",
          }}
        >
          {!reduceMotion ? (
            <motion.span
              className="absolute -inset-2 rounded-[inherit] border border-white/30"
              animate={{ scale: [1, 1.04, 1], opacity: [0.55, 0.15, 0.55] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            />
          ) : null}
        </motion.div>
      ) : null}

      <motion.div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Stella tour, step ${index + 1} of ${steps.length}`}
        initial={reduceMotion ? false : { opacity: 0, scale: 0.94, y: 12 }}
        animate={
          card
            ? { opacity: 1, scale: 1, y: 0, top: card.top, left: card.left, width: card.width }
            : { opacity: 0 }
        }
        transition={reduceMotion ? { duration: 0.1 } : SPRING_HEAVY}
        className="fixed z-[102] overflow-hidden rounded-[22px] border border-white/[0.16] bg-gradient-to-b from-[#131317]/96 to-[#08080a]/98 p-5 text-white shadow-[0_24px_80px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl"
        {...(!card ? { style: { visibility: "hidden" as const, width: cardWidth(window.innerWidth) } } : {})}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent"
        />

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step.id}
            initial={reduceMotion ? false : { opacity: 0, y: 10, filter: "blur(5px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -6, filter: "blur(3px)" }}
            transition={{ duration: reduceMotion ? 0.1 : 0.28, ease: EASE_HEAVY }}
            aria-live="polite"
            className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3.5"
          >
            <motion.div
              initial={reduceMotion ? false : { scale: 0.72, rotate: -10 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={SPRING_TACTILE}
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/[0.18] bg-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
            >
              <StepIcon className="size-4" aria-hidden />
            </motion.div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-white">
                {step.title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-white/62">{step.body}</p>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Progress row */}
        <div className="mt-4 flex items-center gap-3">
          <p className="shrink-0 text-[11px] font-medium tabular-nums text-white/48">
            {index + 1} / {steps.length}
          </p>
          <div className="flex min-w-0 flex-1 items-center gap-1.5" aria-hidden>
            {steps.map((item, itemIndex) => (
              <motion.span
                key={item.id}
                layout={!reduceMotion}
                className={cn(
                  "relative h-1 overflow-hidden rounded-full transition-colors duration-300",
                  itemIndex === index
                    ? "w-10 bg-white/20"
                    : itemIndex < index
                      ? "w-2 bg-white/60"
                      : "w-2 bg-white/18",
                )}
              >
                {itemIndex === index ? (
                  <motion.span
                    key={`${item.id}-${autoPlay ? "play" : "pause"}`}
                    initial={{ scaleX: autoPlay ? 0 : 0.45 }}
                    animate={{ scaleX: autoPlay ? 1 : 0.45 }}
                    transition={
                      autoPlay && !reduceMotion
                        ? { duration: TOUR_STEP_MS / 1000, ease: "linear" }
                        : { duration: 0.15 }
                    }
                    className="block h-full w-full origin-left rounded-full bg-white"
                  />
                ) : null}
              </motion.span>
            ))}
          </div>
          <motion.button
            type="button"
            onClick={() => setAutoPlay((prev) => !prev)}
            {...(!reduceMotion ? { whileHover: { scale: 1.08 }, whileTap: { scale: 0.9 } } : {})}
            aria-label={autoPlay ? "Pause auto tour" : "Resume auto tour"}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg border border-white/[0.12] bg-white/[0.04] text-white/70 transition-colors hover:border-white/[0.28] hover:text-white focus-visible:outline-2 focus-visible:outline-ring"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={autoPlay ? "pause" : "play"}
                initial={reduceMotion ? false : { opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.16 }}
              >
                {autoPlay ? (
                  <Pause className="size-3" aria-hidden />
                ) : (
                  <Play className="size-3 translate-x-[0.5px]" aria-hidden />
                )}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        </div>

        {/* Footer controls */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <motion.button
            type="button"
            onClick={onComplete}
            {...(!reduceMotion ? { whileHover: { x: 1 }, whileTap: { scale: 0.94 } } : {})}
            className="cursor-pointer rounded-xl px-2.5 py-1.5 text-xs font-medium text-white/52 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-ring"
          >
            Skip
          </motion.button>
          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              onClick={goBack}
              {...(!reduceMotion ? { whileHover: { x: -2 }, whileTap: { scale: 0.95 } } : {})}
              className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-white/[0.14] bg-white/[0.04] px-3 text-xs font-medium text-white/78 transition-colors hover:border-white/[0.28] hover:text-white focus-visible:outline-2 focus-visible:outline-ring"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              <span>{index === 0 ? "Setup" : "Back"}</span>
            </motion.button>
            <ProButton
              data-tour-next
              type="button"
              variant="primary"
              reduceMotion={reduceMotion}
              onClick={goNext}
              innerClassName="h-9 px-4 text-xs"
            >
              <span>{isLast ? "Start chatting" : "Next"}</span>
              <ArrowRight
                className="size-3.5 transition-transform duration-300 group-hover:translate-x-0.5"
                aria-hidden
              />
            </ProButton>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
