import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeftRight,
  History,
  Keyboard,
  type LucideIcon,
  MessageCircle,
  Mic,
  Settings2,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";

type Props = {
  open: boolean;
  onComplete: () => void;
};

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
    icon: Sparkles,
    title: "This is Stella",
    body: "The orb is Stella herself. It shifts as she listens, thinks and replies.",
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
    body: "Switch between Chat, Voice, Text to voice and Vision whenever you like.",
  },
  {
    id: "history",
    icon: History,
    title: "Your conversations",
    body: "Every conversation is saved to your account. Open History to return to one or start a new one.",
  },
  {
    id: "settings",
    icon: Settings2,
    title: "Make her yours",
    body: "Tune Stella's voice, personality and look. Your choices follow your account.",
  },
];

const WELCOME = "Welcome to Stella";
const LETTER_START_MS = 900;
const LETTER_STAGGER_MS = 45;
const SHEET_BREAKPOINT = 640;
const MARGIN = 12;
const GAP = 14;
const SPOT_PADDING = 8;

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
  return vw < SHEET_BREAKPOINT ? vw - MARGIN * 2 : Math.min(340, vw - MARGIN * 2);
}

function placeCard({ box, vw, vh, cardHeight }: Layout) {
  const width = cardWidth(vw);
  const bottomTop = Math.max(MARGIN, vh - cardHeight - MARGIN);
  const boxBottom = box.top + box.height;

  // Small screens: a bottom sheet, docked at the top when that hides less of the target.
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

export function OnboardingTutorial({ open, onComplete }: Props) {
  if (!open || typeof document === "undefined") return null;
  return createPortal(<TutorialFlow onComplete={onComplete} />, document.body);
}

function TutorialFlow({ onComplete }: { onComplete: () => void }) {
  const [phase, setPhase] = useState<"splash" | "tour">("splash");
  // The accent color lives on Stella's root, which this portal sits outside of.
  // It also eases between colors, so keep following it rather than reading it once.
  const [accent, setAccent] = useState("");
  useEffect(() => {
    const read = () => {
      const root = document.querySelector(".stella-root");
      if (root) setAccent(getComputedStyle(root).getPropertyValue("--orb-c").trim());
    };
    read();
    const timer = window.setInterval(read, 300);
    return () => window.clearInterval(timer);
  }, []);
  const style = accent ? ({ "--orb-c": accent } as CSSProperties) : undefined;

  return (
    <div className="stella-tutorial" style={style}>
      {phase === "splash" ? (
        <Splash onBegin={() => setPhase("tour")} onSkip={onComplete} />
      ) : (
        <Tour onComplete={onComplete} />
      )}
    </div>
  );
}

function Splash({ onBegin, onSkip }: { onBegin: () => void; onSkip: () => void }) {
  const beginRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    beginRef.current?.focus({ preventScroll: true });
  }, []);

  let letterIndex = 0;

  return (
    <div
      className="stella-splash"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Stella"
      onKeyDown={(event) => {
        if (event.key === "Escape") onSkip();
      }}
    >
      <div className="stella-splash-glow" aria-hidden />
      <div className="stella-splash-ring" aria-hidden />
      <div className="stella-splash-ring" aria-hidden />
      <div className="stella-splash-ring" aria-hidden />

      <div className="stella-splash-content">
        <div className="stella-splash-title-wrap">
          <h2 className="stella-splash-title" aria-label={WELCOME}>
            {WELCOME.split(" ").map((word, wordIndex) => (
              <span key={wordIndex} aria-hidden>
                <span className="stella-splash-word">
                  {word.split("").map((letter) => {
                    const delay = LETTER_START_MS + letterIndex * LETTER_STAGGER_MS;
                    letterIndex += 1;
                    return (
                      <span
                        key={delay}
                        className="stella-splash-letter"
                        style={{ animationDelay: `${delay}ms` }}
                      >
                        {letter}
                      </span>
                    );
                  })}
                </span>{" "}
              </span>
            ))}
          </h2>
          <span className="stella-splash-sweep" aria-hidden />
        </div>

        <p className="stella-splash-sub">Let me show you around.</p>

        <div className="stella-splash-actions">
          <Button
            ref={beginRef}
            type="button"
            size="lg"
            onClick={onBegin}
            className="rounded-full bg-orb px-8 text-background hover:bg-orb/90"
          >
            Begin
          </Button>
          <button type="button" onClick={onSkip} className="stella-splash-skip">
            Skip tutorial
          </button>
        </div>
      </div>
    </div>
  );
}

function Tour({ onComplete }: { onComplete: () => void }) {
  const [steps] = useState(() => TOUR_STEPS.filter((step) => findTarget(step.id) !== null));
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<Layout | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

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

  // Follow the target: on step change, resize, rotation, and layout settling.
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
    nextRef.current?.focus({ preventScroll: true });
  }, [index]);

  const goNext = useCallback(() => {
    if (isLast) onComplete();
    else setIndex((current) => Math.min(steps.length - 1, current + 1));
  }, [isLast, onComplete, steps.length]);

  const goBack = useCallback(() => {
    setIndex((current) => Math.max(0, current - 1));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onComplete();
      else if (event.key === "ArrowRight") goNext();
      else if (event.key === "ArrowLeft") goBack();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goBack, goNext, onComplete]);

  if (!step) return null;

  const StepIcon = step.icon;
  const card = layout ? placeCard(layout) : null;
  const box = layout?.box;

  return (
    <>
      <div className="stella-tour-block" aria-hidden />
      {box ? (
        <div
          className="stella-tour-spot"
          aria-hidden
          style={{
            top: box.top,
            left: box.left,
            width: box.width,
            height: box.height,
            borderRadius: step.round
              ? Math.max(box.width, box.height) / 2
              : Math.min(box.height / 2, 28),
          }}
        >
          <span className="stella-tour-ring" />
        </div>
      ) : null}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Stella tour, step ${index + 1} of ${steps.length}`}
        className="stella-tour-card"
        style={
          card
            ? { top: card.top, left: card.left, width: card.width }
            : { visibility: "hidden", width: cardWidth(window.innerWidth) }
        }
      >
        <div key={step.id} className="stella-tour-card-body" aria-live="polite">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-xl border border-orb/25 bg-orb/10 text-orb">
              <StepIcon className="size-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-foreground">
                {step.title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <p className="shrink-0 text-xs font-medium text-muted-foreground">
            Step {index + 1} of {steps.length}
          </p>
          <div className="flex min-w-0 items-center gap-1.5" aria-hidden>
            {steps.map((item, itemIndex) => (
              <span
                key={item.id}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  itemIndex === index ? "w-5 bg-orb" : "w-1.5 bg-muted-foreground/30"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onComplete}>
            Skip
          </Button>
          <div className="flex items-center gap-2">
            {index > 0 ? (
              <Button type="button" variant="outline" size="sm" onClick={goBack}>
                Back
              </Button>
            ) : null}
            <Button
              ref={nextRef}
              type="button"
              size="sm"
              onClick={goNext}
              className="bg-orb text-background hover:bg-orb/90"
            >
              {isLast ? "Start chatting" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
