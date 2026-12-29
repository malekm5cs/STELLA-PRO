import { useLayoutEffect, useRef, useState } from "react";
import { AudioLines, Eye, MessageCircle, Mic } from "lucide-react";

import type { InteractionMode } from "@/lib/stella/modes";
import { cn } from "@/lib/utils";

const MODES = [
  { id: "chat", label: "Chat", icon: MessageCircle },
  { id: "voice", label: "Voice", icon: Mic },
  { id: "text-to-voice", label: "Text to voice", icon: AudioLines },
  { id: "vision", label: "Vision", icon: Eye },
] as const;

type Props = {
  value: InteractionMode;
  onChange: (mode: InteractionMode) => void;
};

export function ModeSwitcher({ value, onChange }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [marker, setMarker] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // The highlight takes the chosen button's exact box (position and size), so it
  // still covers it when the browser's text size or zoom changes the button.
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;
    const measure = () => {
      const el = group.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!el) return;
      // Sub-pixel positions, so the highlight sits exactly on the button at any zoom.
      const outer = group.getBoundingClientRect();
      const inner = el.getBoundingClientRect();
      const scale = outer.width > 0 ? group.offsetWidth / outer.width : 1;
      setMarker({
        x: (inner.left - outer.left) * scale - group.clientLeft,
        y: (inner.top - outer.top) * scale - group.clientTop,
        w: inner.width * scale,
        h: inner.height * scale,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(group);
    for (const button of group.querySelectorAll("button")) observer.observe(button);
    return () => observer.disconnect();
  }, [value]);

  return (
    <div
      ref={ref}
      className="stella-mode-switcher stella-enter-up absolute left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-hairline p-1"
      role="group"
      data-tour="modes"
      aria-label="Stella interaction mode"
    >
      {marker ? (
        <span
          className="stella-mode-marker"
          aria-hidden
          style={{
            transform: `translate(${marker.x}px, ${marker.y}px)`,
            width: marker.w,
            height: marker.h,
          }}
        />
      ) : null}
      {MODES.map((mode) => {
        const Icon = mode.icon;
        const selected = value === mode.id;
        return (
          <button
            key={mode.id}
            type="button"
            aria-label={`${mode.label} mode`}
            aria-pressed={selected}
            title={mode.label}
            onClick={() => onChange(mode.id)}
            className={cn(
              "stella-mode-option relative flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="stella-mode-label">{mode.label}</span>
          </button>
        );
      })}
    </div>
  );
}
