import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  Cloud,
  Eye,
  Infinity as InfinityIcon,
  Lock,
  LogIn,
  Mail,
} from "lucide-react";
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
  useTransform,
} from "motion/react";
import { useId, useState, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from "react";

import orbImage from "@/assets/stella-orb.jpg";
import { useFirebaseAuth } from "@/lib/firebase/auth-context";
import { cn } from "@/lib/utils";

export const GUEST_CHAT_LIMIT = 5;
const GUEST_COUNT_KEY = "stella.guestChats.v1";

/** Weighted deceleration curves and mass-tuned springs for dramatic, cinematic motion. */
export const EASE_HEAVY = [0.16, 1, 0.3, 1] as const;
export const SPRING_HEAVY = {
  type: "spring" as const,
  stiffness: 135,
  damping: 22,
  mass: 1.35,
};
export const SPRING_TACTILE = {
  type: "spring" as const,
  stiffness: 290,
  damping: 24,
  mass: 1.05,
};

export function loadGuestChatCount(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(GUEST_COUNT_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, GUEST_CHAT_LIMIT) : 0;
  } catch {
    return 0;
  }
}

export function saveGuestChatCount(count: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GUEST_COUNT_KEY, String(Math.max(0, count)));
  } catch {
    /* blocked storage */
  }
}

export function authErrorMessage(err: unknown, providerLabel: string): string {
  const code =
    err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
  const host = typeof window !== "undefined" ? window.location.hostname : "this domain";
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in window was closed before finishing.";
    case "auth/popup-blocked":
      return "Popup blocked — allow popups for this site and try again.";
    case "auth/unauthorized-domain":
      return `Domain "${host}" isn't authorized yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
    case "auth/operation-not-allowed":
    case "auth/admin-restricted-operation":
      return `${providerLabel} sign-in isn't enabled yet in Firebase Console.`;
    case "auth/configuration-not-found":
      return "Firebase Authentication isn't configured for this project yet.";
    case "auth/network-request-failed":
      return "Network error contacting Firebase Auth. Check your connection and try again.";
    case "auth/web-storage-unsupported":
      return "Browser storage is blocked. Enable cookies/storage and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with that email using a different sign-in method.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password. Please try again.";
    case "auth/email-already-in-use":
      return "That email is already registered. Try signing in instead.";
    case "auth/weak-password":
      return "Use a password with at least 6 characters.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    default:
      return code
        ? `Couldn't sign in with ${providerLabel} (${code}). Please try again.`
        : `Couldn't sign in with ${providerLabel} right now. Please try again.`;
  }
}

export function GoogleMark({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AppleMark({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export function GitHubMark({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12 .5C5.648.5.5 5.648.5 12c0 5.084 3.292 9.395 7.86 10.916.575.106.785-.25.785-.555 0-.273-.01-1.178-.016-2.138-3.197.694-3.872-1.356-3.872-1.356-.523-1.328-1.277-1.681-1.277-1.681-1.044-.713.079-.699.079-.699 1.154.081 1.762 1.185 1.762 1.185 1.026 1.758 2.691 1.25 3.347.956.104-.743.402-1.25.731-1.537-2.552-.29-5.235-1.276-5.235-5.679 0-1.255.448-2.28 1.183-3.084-.119-.29-.513-1.459.112-3.041 0 0 .965-.309 3.162 1.179a11.02 11.02 0 0 1 2.878-.387c.976.004 1.96.132 2.879.387 2.195-1.488 3.159-1.179 3.159-1.179.627 1.582.233 2.751.114 3.041.737.804 1.181 1.829 1.181 3.084 0 4.414-2.688 5.385-5.248 5.669.413.356.781 1.057.781 2.131 0 1.538-.014 2.778-.014 3.156 0 .308.207.667.791.554C20.211 21.392 23.5 17.082 23.5 12 23.5 5.648 18.352.5 12 .5z" />
    </svg>
  );
}

export function FacebookMark({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        fill="#1877F2"
        d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"
      />
    </svg>
  );
}

/** Dramatic studio backdrop: dual volumetric light shafts, glowing horizon line, receding 3D grid, anamorphic bokeh. */
export function ArchitecturalBackdrop({
  reduceMotion = false,
  tone = "white",
}: {
  reduceMotion?: boolean;
  tone?: "white" | "cyan" | "violet";
}) {
  const accent =
    tone === "cyan"
      ? "rgba(186,230,253,0.28)"
      : tone === "violet"
        ? "rgba(216,180,254,0.28)"
        : "rgba(255,255,255,0.22)";
  const accentSoft =
    tone === "cyan"
      ? "rgba(125,211,252,0.14)"
      : tone === "violet"
        ? "rgba(192,132,252,0.14)"
        : "rgba(255,255,255,0.12)";
  const lineGlow =
    tone === "cyan"
      ? "rgba(186,230,253,0.55)"
      : tone === "violet"
        ? "rgba(216,180,254,0.55)"
        : "rgba(255,255,255,0.45)";

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden bg-black">
      {/* Expanding aperture iris flash on entrance */}
      {!reduceMotion ? (
        <motion.div
          className="absolute left-1/2 top-1/2 h-[140vmax] w-[140vmax] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background: `radial-gradient(circle, ${accent} 0%, ${accentSoft} 25%, transparent 60%)`,
          }}
          initial={{ scale: 0.12, opacity: 0.95 }}
          animate={{ scale: 1.05, opacity: 0.25 }}
          transition={{ duration: 1.65, ease: EASE_HEAVY }}
        />
      ) : null}

      {/* Huge anamorphic drifting bokeh lights */}
      {!reduceMotion ? (
        <>
          <motion.div
            className="absolute left-[18%] top-[16%] h-[34rem] w-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[110px]"
            style={{ background: `radial-gradient(circle, ${accent}, transparent 70%)` }}
            animate={{
              x: ["-10%", "28%", "-6%", "-10%"],
              y: ["-6%", "18%", "10%", "-6%"],
              scale: [0.9, 1.24, 0.96, 0.9],
              opacity: [0.45, 0.85, 0.52, 0.45],
            }}
            transition={{ duration: 13, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="absolute right-[10%] top-[62%] h-[32rem] w-[32rem] translate-x-1/4 -translate-y-1/2 rounded-full blur-[115px]"
            style={{ background: `radial-gradient(circle, ${accentSoft}, transparent 68%)` }}
            animate={{
              x: ["8%", "-30%", "14%", "8%"],
              y: ["12%", "-22%", "6%", "12%"],
              scale: [1.18, 0.88, 1.22, 1.18],
              opacity: [0.4, 0.78, 0.45, 0.4],
            }}
            transition={{ duration: 11.5, repeat: Infinity, ease: "easeInOut" }}
          />
        </>
      ) : null}

      {/* Dual intersecting volumetric studio shafts */}
      {!reduceMotion ? (
        <>
          <motion.div
            className="absolute inset-[-30%] opacity-55"
            style={{
              background: `conic-gradient(from 200deg at 35% -5%, transparent 0deg, ${accentSoft} 18deg, rgba(255,255,255,0.14) 28deg, transparent 48deg, transparent 360deg)`,
              filter: "blur(34px)",
            }}
            animate={{ rotate: [-18, 16, -18] }}
            transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="absolute inset-[-30%] opacity-48"
            style={{
              background: `conic-gradient(from 155deg at 65% -5%, transparent 0deg, rgba(255,255,255,0.12) 16deg, ${accentSoft} 28deg, transparent 46deg, transparent 360deg)`,
              filter: "blur(36px)",
            }}
            animate={{ rotate: [16, -18, 16] }}
            transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
          />
        </>
      ) : null}

      {/* Glowing horizon laser line */}
      <motion.div
        className="absolute inset-x-0 top-[56%] h-px"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${lineGlow} 50%, transparent 100%)`,
          boxShadow: `0 0 28px 2px ${accentSoft}`,
        }}
        initial={reduceMotion ? { opacity: 0.45 } : { scaleX: 0, opacity: 0 }}
        animate={
          reduceMotion
            ? { opacity: 0.45 }
            : { scaleX: 1, opacity: [0.32, 0.72, 0.32] }
        }
        transition={
          reduceMotion
            ? { duration: 0.2 }
            : {
                scaleX: { duration: 1.35, ease: EASE_HEAVY },
                opacity: { duration: 5.5, repeat: Infinity, ease: "easeInOut" },
              }
        }
      />

      {/* Receding 3D perspective architectural floor grid */}
      <div
        className="absolute inset-x-[-24%] bottom-[-6%] h-[44%]"
        style={{
          perspective: "640px",
          maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, black 45%, rgba(0,0,0,0.2) 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, black 45%, rgba(0,0,0,0.2) 100%)",
        }}
      >
        <motion.div
          className="h-full w-full origin-top"
          style={{
            transform: "rotateX(72deg)",
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.12) 1px, transparent 1px)",
            backgroundSize: "52px 52px",
          }}
          {...(!reduceMotion
            ? {
                animate: { y: [0, 52] },
                transition: { duration: 5.2, repeat: Infinity, ease: "linear" },
              }
            : {})}
        />
      </div>

      {/* Deep optical vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 44%, transparent 24%, rgba(0,0,0,0.68) 76%, rgba(0,0,0,0.95) 100%)",
        }}
      />

      {/* Subtle cinema grain */}
      <div
        className="absolute inset-0 opacity-[0.04] mix-blend-screen"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}

/** 3D pointer-tracking obsidian glass monolith with deep perspective tilt, rim chase & multi-plane depth. */
export function PerspectiveTiltCard({
  children,
  reduceMotion = false,
  className,
  innerClassName,
  resetKey,
}: {
  children: ReactNode;
  reduceMotion?: boolean;
  className?: string;
  innerClassName?: string;
  resetKey?: string | number;
}) {
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const gx = useMotionValue(50);
  const gy = useMotionValue(50);
  const hovered = useMotionValue(0);

  const smx = useSpring(mx, { stiffness: 140, damping: 22, mass: 1.0 });
  const smy = useSpring(my, { stiffness: 140, damping: 22, mass: 1.0 });
  const sgx = useSpring(gx, { stiffness: 170, damping: 24, mass: 0.85 });
  const sgy = useSpring(gy, { stiffness: 170, damping: 24, mass: 0.85 });
  const sh = useSpring(hovered, { stiffness: 135, damping: 22 });

  const rotateX = useTransform(smy, [0, 1], [8.5, -8.5]);
  const rotateY = useTransform(smx, [0, 1], [-8.5, 8.5]);
  const spotlight = useMotionTemplate`radial-gradient(460px circle at ${sgx}% ${sgy}%, rgba(255,255,255,0.18), rgba(255,255,255,0.04) 42%, transparent 72%)`;
  const rimGlow = useMotionTemplate`radial-gradient(320px circle at ${sgx}% ${sgy}%, rgba(255,255,255,0.92), rgba(255,255,255,0.18) 52%, transparent 78%)`;

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    if (reduceMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    mx.set(nx);
    my.set(ny);
    gx.set(nx * 100);
    gy.set(ny * 100);
    hovered.set(1);
  };

  const onLeave = () => {
    mx.set(0.5);
    my.set(0.5);
    hovered.set(0);
  };

  return (
    <div style={{ perspective: "1300px" }} className={cn("relative w-full max-w-[27rem]", className)}>
      <motion.div
        key={resetKey}
        onMouseMove={onMove}
        onMouseLeave={onLeave}
        initial={
          reduceMotion
            ? { opacity: 0 }
            : {
                opacity: 0,
                y: 56,
                scale: 0.88,
                rotateX: 12,
                clipPath: "inset(10% 0% 10% 0% round 30px)",
                filter: "blur(18px)",
              }
        }
        animate={
          reduceMotion
            ? { opacity: 1 }
            : {
                opacity: 1,
                y: 0,
                scale: 1,
                rotateX: 0,
                clipPath: "inset(0% 0% 0% 0% round 30px)",
                filter: "blur(0px)",
              }
        }
        exit={
          reduceMotion
            ? { opacity: 0 }
            : { opacity: 0, y: 28, scale: 0.94, filter: "blur(10px)" }
        }
        transition={
          reduceMotion ? { duration: 0.16 } : { duration: 0.92, ease: EASE_HEAVY }
        }
        {...(!reduceMotion
          ? {
              style: {
                rotateX,
                rotateY,
                transformStyle: "preserve-3d" as const,
              },
            }
          : {})}
        className="relative rounded-[30px] p-[1.5px] shadow-[0_56px_140px_-22px_rgba(0,0,0,0.98),0_0_110px_-26px_rgba(255,255,255,0.26)]"
      >
        {/* Slow luminous perimeter chase rim */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[30px]"
        >
          <motion.div
            className="absolute -inset-[90%]"
            style={{
              background:
                "conic-gradient(from 0deg, rgba(255,255,255,0.08) 0deg, rgba(255,255,255,0.06) 55deg, rgba(255,255,255,0.62) 95deg, rgba(255,255,255,0.08) 140deg, rgba(255,255,255,0.05) 235deg, rgba(255,255,255,0.42) 275deg, rgba(255,255,255,0.08) 325deg, rgba(255,255,255,0.08) 360deg)",
            }}
            {...(!reduceMotion ? { animate: { rotate: 360 } } : {})}
            transition={{ duration: 9.5, repeat: Infinity, ease: "linear" }}
          />
        </div>

        {/* Cursor-tracking high-intensity specular rim */}
        {!reduceMotion ? (
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[30px]"
            style={{ background: rimGlow, opacity: sh }}
          />
        ) : null}

        {/* Inner smoked obsidian monolith */}
        <div
          className={cn(
            "relative overflow-hidden rounded-[28.5px] bg-[#060608]/90 backdrop-blur-2xl",
            innerClassName,
          )}
          style={{
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(255,255,255,0.05)",
          }}
        >
          {/* Top anodized bezel highlight */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-white/75 to-transparent"
          />

          {/* Interactive surface glare */}
          {!reduceMotion ? (
            <motion.div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ background: spotlight, opacity: sh }}
            />
          ) : null}

          {/* Periodic cinematic glass light sweep */}
          {!reduceMotion ? (
            <motion.div
              aria-hidden
              className="pointer-events-none absolute inset-y-[-25%] w-[42%] -skew-x-18 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent"
              initial={{ x: "-140%" }}
              animate={{ x: ["-140%", "360%"] }}
              transition={{
                duration: 1.7,
                delay: 0.45,
                repeat: Infinity,
                repeatDelay: 5.5,
                ease: EASE_HEAVY,
              }}
            />
          ) : null}

          <div className="relative" style={!reduceMotion ? { transform: "translateZ(18px)" } : undefined}>
            {children}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/** Pointer-illuminated flagship button for primary & secondary actions. */
export function ProActionSurface({
  variant = "primary",
  children,
  className,
  reduceMotion = false,
}: {
  variant?: "primary" | "secondary" | "ghost";
  children: ReactNode;
  className?: string | undefined;
  reduceMotion?: boolean;
}) {
  const gx = useMotionValue(50);
  const gy = useMotionValue(50);
  const hovered = useMotionValue(0);
  const sgx = useSpring(gx, { stiffness: 220, damping: 24 });
  const sgy = useSpring(gy, { stiffness: 220, damping: 24 });
  const sh = useSpring(hovered, { stiffness: 180, damping: 22 });

  const glare = useMotionTemplate`radial-gradient(160px circle at ${sgx}% ${sgy}%, ${
    variant === "primary" ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.22)"
  }, transparent 72%)`;

  const onMove = (e: MouseEvent<HTMLSpanElement>) => {
    if (reduceMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    gx.set(((e.clientX - rect.left) / rect.width) * 100);
    gy.set(((e.clientY - rect.top) / rect.height) * 100);
    hovered.set(1);
  };

  return (
    <span
      onMouseMove={onMove}
      onMouseLeave={() => hovered.set(0)}
      className={cn(
        "group relative flex w-full items-center justify-center gap-2 overflow-hidden transition-all duration-300",
        variant === "primary" &&
          "rounded-2xl bg-gradient-to-b from-white via-[#f4f4f6] to-[#e1e1e6] font-semibold tracking-[-0.01em] text-[#09090b] shadow-[0_14px_40px_-10px_rgba(255,255,255,0.52),0_4px_12px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,1),inset_0_-1.5px_0_rgba(0,0,0,0.14)] hover:shadow-[0_18px_52px_-8px_rgba(255,255,255,0.72),0_6px_18px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,1),inset_0_-1.5px_0_rgba(0,0,0,0.16)]",
        variant === "secondary" &&
          "rounded-2xl border border-white/[0.14] bg-gradient-to-b from-white/[0.095] to-white/[0.03] font-medium text-white/92 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-md hover:border-white/[0.3] hover:from-white/[0.14] hover:to-white/[0.05] hover:text-white hover:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.85),0_0_24px_-10px_rgba(255,255,255,0.28),inset_0_1px_0_rgba(255,255,255,0.28)]",
        variant === "ghost" &&
          "rounded-2xl border border-white/[0.1] bg-white/[0.02] font-medium text-white/62 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-white/[0.24] hover:bg-white/[0.06] hover:text-white",
        className,
      )}
    >
      {!reduceMotion ? (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: glare, opacity: sh }}
        />
      ) : null}
      {/* Crisp top specular line */}
      {variant !== "ghost" ? (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent to-transparent",
            variant === "primary" ? "via-white" : "via-white/40",
          )}
        />
      ) : null}
      {/* Liquid sweep on hover */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-[-30%] -left-1/2 w-1/2 -skew-x-20 bg-gradient-to-r from-transparent to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[360%]",
          variant === "primary" ? "via-black/[0.08]" : "via-white/[0.14]",
        )}
      />
      <span className="relative flex items-center justify-center gap-2">{children}</span>
    </span>
  );
}

/** Tactile luxury button wrapper with spring compression and magnetic pointer glare. */
export function ProButton({
  variant = "primary",
  reduceMotion = false,
  className,
  innerClassName,
  children,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children"> & {
  variant?: "primary" | "secondary" | "ghost";
  reduceMotion?: boolean;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
}) {
  return (
    <motion.button
      {...(!reduceMotion && !props.disabled
        ? { whileHover: { scale: 1.022, y: -1.5 }, whileTap: { scale: 0.968, y: 0.5 } }
        : {})}
      transition={SPRING_TACTILE}
      className={cn(
        "cursor-pointer rounded-2xl outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-55",
        className,
      )}
      {...(props as object)}
    >
      <ProActionSurface
        variant={variant}
        reduceMotion={reduceMotion}
        className={innerClassName}
      >
        {children}
      </ProActionSurface>
    </motion.button>
  );
}

/** Overflow-masked dramatic typography reveal with focus pull. */
export function MaskReveal({
  children,
  delay = 0,
  reduceMotion = false,
  className,
}: {
  children: ReactNode;
  delay?: number;
  reduceMotion?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("overflow-hidden", className)}>
      <motion.div
        initial={reduceMotion ? { opacity: 0 } : { y: "115%", opacity: 0, filter: "blur(10px)" }}
        animate={reduceMotion ? { opacity: 1 } : { y: "0%", opacity: 1, filter: "blur(0px)" }}
        transition={
          reduceMotion
            ? { duration: 0.15 }
            : { duration: 0.88, delay, ease: EASE_HEAVY }
        }
      >
        {children}
      </motion.div>
    </div>
  );
}

const BEZEL_TICKS = Array.from({ length: 48 }, (_, i) => i * 7.5);

/** Sculptural Swiss-bezel 3D gyroscopic ring assembly with double shockwave & lens sheen. */
export function CelestialSeal({
  children,
  reduceMotion = false,
  size = "lg",
  badge,
  tone = "white",
}: {
  children: ReactNode;
  reduceMotion?: boolean;
  size?: "md" | "lg";
  badge?: ReactNode;
  tone?: "white" | "cyan" | "violet";
}) {
  const gradId = useId();
  const dim = size === "lg" ? "size-38" : "size-34";
  const strokeAccent = tone === "cyan" ? "#bae6fd" : tone === "violet" ? "#e9d5ff" : "#ffffff";

  return (
    <div className={cn("relative mx-auto flex items-center justify-center", dim)}>
      {/* Double authoritative entrance shockwave */}
      {!reduceMotion
        ? [0, 1].map((idx) => (
            <motion.span
              key={idx}
              aria-hidden
              className="pointer-events-none absolute inset-4 rounded-full border border-white/60"
              initial={{ scale: 0.58, opacity: 0.95 }}
              animate={{ scale: 2.15, opacity: 0 }}
              transition={{
                duration: 1.5,
                delay: 0.08 + idx * 0.24,
                ease: EASE_HEAVY,
              }}
            />
          ))
        : null}

      {/* Deep volumetric halo breathing behind centerpiece */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute inset-1 rounded-full blur-[30px]"
        style={{
          background: `radial-gradient(circle, ${strokeAccent}75 0%, ${strokeAccent}25 46%, transparent 72%)`,
        }}
        {...(!reduceMotion
          ? {
              animate: { opacity: [0.58, 1, 0.58], scale: [0.9, 1.18, 0.9] },
              transition: { duration: 4.2, repeat: Infinity, ease: "easeInOut" },
            }
          : {})}
      />

      {/* Chronograph outer bezel & luminous traveling arc */}
      <motion.svg
        viewBox="0 0 148 148"
        className="pointer-events-none absolute inset-0 size-full"
        aria-hidden
        {...(!reduceMotion
          ? {
              animate: { rotate: 360 },
              transition: { duration: 22, repeat: Infinity, ease: "linear" },
            }
          : {})}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="45%" stopColor={strokeAccent} stopOpacity="0.55" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <circle
          cx="74"
          cy="74"
          r="67"
          fill="none"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="0.75"
        />
        {BEZEL_TICKS.map((deg) => (
          <line
            key={deg}
            x1="74"
            y1={deg % 90 === 0 ? "5" : deg % 30 === 0 ? "7.5" : "9"}
            x2="74"
            y2="12"
            stroke={deg % 90 === 0 ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.3)"}
            strokeWidth={deg % 90 === 0 ? "1.3" : "0.65"}
            transform={`rotate(${deg} 74 74)`}
          />
        ))}
        <motion.circle
          cx="74"
          cy="74"
          r="63"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="1.75"
          strokeLinecap="round"
          initial={reduceMotion ? { pathLength: 0.42 } : { pathLength: 0, rotate: -90 }}
          animate={reduceMotion ? { pathLength: 0.42 } : { pathLength: 0.42, rotate: -90 }}
          transition={{ duration: 1.35, delay: 0.14, ease: EASE_HEAVY }}
          style={{ transformOrigin: "74px 74px" }}
        />
      </motion.svg>

      {/* Primary tilted 3D gyroscopic ring */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ perspective: "380px" }}
      >
        <motion.div
          className="size-full rounded-full border border-white/32"
          style={{ boxShadow: "0 0 18px rgba(255,255,255,0.12), inset 0 0 16px rgba(255,255,255,0.08)" }}
          initial={
            reduceMotion
              ? { rotateX: 66, rotateZ: -18 }
              : { rotateX: 80, rotateZ: -60, opacity: 0 }
          }
          animate={
            reduceMotion
              ? { rotateX: 66, rotateZ: -18 }
              : { rotateX: 66, rotateZ: [-18, 342], opacity: 1 }
          }
          transition={
            reduceMotion
              ? { duration: 0.2 }
              : {
                  opacity: { duration: 0.85, ease: EASE_HEAVY },
                  rotateZ: { duration: 12, repeat: Infinity, ease: "linear" },
                }
          }
        />
      </div>

      {/* Counter-tilted secondary 3D gyro ring */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-2.5"
        style={{ perspective: "380px" }}
      >
        <motion.div
          className="size-full rounded-full border border-white/24"
          initial={
            reduceMotion
              ? { rotateY: 64, rotateZ: 24 }
              : { rotateY: 78, rotateZ: 70, opacity: 0 }
          }
          animate={
            reduceMotion
              ? { rotateY: 64, rotateZ: 24 }
              : { rotateY: 64, rotateZ: [24, -336], opacity: 1 }
          }
          transition={
            reduceMotion
              ? { duration: 0.2 }
              : {
                  opacity: { duration: 0.95, ease: EASE_HEAVY },
                  rotateZ: { duration: 16, repeat: Infinity, ease: "linear" },
                }
          }
        />
      </div>

      {/* Centerpiece with weighted breathing & focus pull */}
      <motion.div
        initial={reduceMotion ? { opacity: 0 } : { scale: 0.68, opacity: 0, filter: "blur(14px)" }}
        animate={
          reduceMotion
            ? { opacity: 1 }
            : { scale: [1, 1.045, 1], opacity: 1, filter: "blur(0px)" }
        }
        transition={
          reduceMotion
            ? { duration: 0.2 }
            : {
                opacity: { duration: 0.85, delay: 0.12, ease: EASE_HEAVY },
                filter: { duration: 0.9, delay: 0.12, ease: EASE_HEAVY },
                scale: { duration: 3.8, repeat: Infinity, ease: "easeInOut" },
              }
        }
        className="relative"
      >
        {children}
      </motion.div>

      {badge}
    </div>
  );
}

/** Machined obsidian guest Sign in capsule with luminous platinum orbiting rim & smooth counter flip. */
export function AnimatedSignInButton({
  remaining,
  reduceMotion = false,
  className,
}: {
  remaining: number;
  reduceMotion?: boolean;
  className?: string;
}) {
  const urgent = remaining <= 2;
  const depleted = remaining <= 0;

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: -14, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING_HEAVY}
      {...(!reduceMotion ? { whileHover: { scale: 1.05, y: -1.5 }, whileTap: { scale: 0.955 } } : {})}
      className={cn("relative inline-flex rounded-full p-[1.5px]", className)}
    >
      {/* Atmospheric underglow */}
      {!reduceMotion ? (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute -inset-1.5 rounded-full blur-lg"
          style={{
            background: depleted
              ? "rgba(255,255,255,0.42)"
              : "color-mix(in oklab, var(--orb-c) 46%, rgba(255,255,255,0.22))",
          }}
          animate={{
            opacity: depleted ? [0.4, 0.9, 0.4] : urgent ? [0.28, 0.62, 0.28] : [0.18, 0.38, 0.18],
            scale: depleted ? [0.95, 1.08, 0.95] : [0.97, 1.04, 0.97],
          }}
          transition={{ duration: depleted ? 1.8 : 3.2, repeat: Infinity, ease: "easeInOut" }}
        />
      ) : null}

      {/* Razor-sharp orbiting platinum beam */}
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
        <motion.span
          className="absolute -inset-[135%]"
          style={{
            background: depleted
              ? "conic-gradient(from 0deg, transparent 0deg, rgba(255,255,255,0.18) 35deg, #ffffff 80deg, rgba(255,255,255,0.18) 125deg, transparent 180deg, #ffffff 270deg, transparent 320deg)"
              : "conic-gradient(from 0deg, transparent 0deg, var(--orb-c) 45deg, #ffffff 78deg, var(--orb-c) 110deg, transparent 175deg, rgba(255,255,255,0.45) 260deg, transparent 315deg)",
          }}
          {...(!reduceMotion ? { animate: { rotate: 360 } } : {})}
          transition={{
            duration: depleted ? 2.4 : urgent ? 3.4 : 4.8,
            repeat: Infinity,
            ease: "linear",
          }}
        />
      </span>

      <Link
        to="/auth"
        search={{ redirect: "/chat" }}
        aria-label="Sign in to sync conversations"
        className="group relative flex h-9 cursor-pointer items-center gap-2 overflow-hidden rounded-full bg-gradient-to-b from-[#17171b]/95 to-[#09090b]/96 px-3.5 text-xs font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] backdrop-blur-xl transition-colors hover:from-[#1f1f25]/96 hover:to-[#0c0c0f]/98 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {/* Subtle hover liquid sheen */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-20 bg-gradient-to-r from-transparent via-white/24 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[360%]"
        />

        <LogIn
          className="relative size-3.5 text-white transition-transform duration-300 ease-out group-hover:translate-x-0.5"
          aria-hidden
        />
        <span className="stella-history-label relative whitespace-nowrap tracking-[0.01em]">
          Sign in
        </span>

        <AnimatePresence mode="wait">
          {remaining <= 3 ? (
            <motion.span
              key={remaining}
              initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.85 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.85 }}
              transition={{ duration: 0.36, ease: EASE_HEAVY }}
              className="stella-history-label relative overflow-hidden rounded-full border border-white/20 bg-white/[0.1] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white"
            >
              {depleted ? "Required" : `${remaining} left`}
            </motion.span>
          ) : null}
        </AnimatePresence>
      </Link>
    </motion.div>
  );
}

const PERKS = [
  { icon: InfinityIcon, text: "Unlimited chats, voice & vision" },
  { icon: Cloud, text: "Synced across every device instantly" },
  { icon: Check, text: "Checklists & preferences always saved" },
] as const;

/** Dramatic full-stage lock overlay shown when guests open Vision or Text to voice. */
export function ModeLockOverlay({
  mode,
  reduceMotion = false,
  onBackToChat,
}: {
  mode: "vision" | "text-to-voice";
  reduceMotion?: boolean;
  onBackToChat: () => void;
}) {
  const isVision = mode === "vision";
  const Icon = isVision ? Eye : AudioLines;
  const tone = isVision ? "cyan" : "violet";
  const title = isVision ? "Sign in required for Vision" : "Sign in required for Text to voice";
  const desc = isVision
    ? "Camera perception and live visual conversations unlock once you sign in to Stella."
    : "Typed prompts spoken aloud in Stella's natural voices unlock once you sign in.";

  return (
    <motion.div
      key={mode}
      role="region"
      aria-label={title}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0.15 : 0.42, ease: EASE_HEAVY }}
      className="absolute inset-0 z-20 flex items-center justify-center overflow-hidden px-5 py-20"
    >
      <ArchitecturalBackdrop reduceMotion={reduceMotion} tone={tone} />

      <PerspectiveTiltCard
        reduceMotion={reduceMotion}
        resetKey={mode}
        innerClassName="px-7 pb-8 pt-9 text-center sm:px-9"
      >
        <div className="mb-6">
          <CelestialSeal
            reduceMotion={reduceMotion}
            size="lg"
            tone={tone}
            badge={
              <motion.span
                aria-hidden
                initial={reduceMotion ? false : { scale: 0.35, opacity: 0, rotate: -30 }}
                animate={{ scale: 1, opacity: 1, rotate: 0 }}
                transition={{ delay: 0.34, ...SPRING_HEAVY }}
                className="absolute bottom-3 right-3 grid size-9 place-items-center rounded-full border border-white/28 bg-gradient-to-b from-[#1e1e24] to-[#08080a] text-white shadow-[0_10px_28px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.28)]"
              >
                <Lock className="size-4" />
              </motion.span>
            }
          >
            <div
              className="relative grid size-[5.5rem] place-items-center overflow-hidden rounded-full border border-white/75 bg-gradient-to-b from-white via-[#f3f3f6] to-[#dedee4] text-black"
              style={{
                boxShadow:
                  "0 0 58px rgba(255,255,255,0.68), 0 0 110px rgba(255,255,255,0.26), inset 0 -10px 22px rgba(0,0,0,0.14)",
              }}
            >
              {!reduceMotion ? (
                <motion.span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-[-30%] w-10 -skew-x-20 bg-gradient-to-r from-transparent via-white/85 to-transparent"
                  animate={{ x: ["-240%", "340%"] }}
                  transition={{
                    duration: 1.4,
                    repeat: Infinity,
                    repeatDelay: 2.8,
                    ease: EASE_HEAVY,
                  }}
                />
              ) : null}
              <Icon className="relative size-9" strokeWidth={1.7} aria-hidden />
            </div>
          </CelestialSeal>
        </div>

        <MaskReveal delay={0.18} reduceMotion={reduceMotion}>
          <h2 className="text-[1.65rem] font-semibold tracking-[-0.03em] text-white">{title}</h2>
        </MaskReveal>

        <MaskReveal delay={0.28} reduceMotion={reduceMotion}>
          <p className="mx-auto mt-2.5 max-w-[20rem] text-sm leading-relaxed text-white/60">
            {desc}
          </p>
        </MaskReveal>

        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.78, delay: 0.36, ease: EASE_HEAVY }}
          className="mt-7 grid gap-2.5"
        >
          <motion.div
            {...(!reduceMotion
              ? { whileHover: { scale: 1.022, y: -1.5 }, whileTap: { scale: 0.968, y: 0.5 } }
              : {})}
            transition={SPRING_TACTILE}
          >
            <Link
              to="/auth"
              search={{ redirect: "/chat" }}
              className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <ProActionSurface
                variant="primary"
                reduceMotion={reduceMotion}
                className="h-12 px-6 text-sm"
              >
                <LogIn className="size-4" aria-hidden />
                <span>Sign in to unlock</span>
                <ArrowRight
                  className="size-4 transition-transform duration-300 group-hover:translate-x-1"
                  aria-hidden
                />
              </ProActionSurface>
            </Link>
          </motion.div>

          <ProButton
            type="button"
            variant="ghost"
            reduceMotion={reduceMotion}
            onClick={onBackToChat}
            innerClassName="h-11 px-5 text-xs"
          >
            <ArrowLeft className="size-3.5 transition-transform duration-300 group-hover:-translate-x-0.5" aria-hidden />
            <span>Back to Chat</span>
          </ProButton>
        </motion.div>
      </PerspectiveTiltCard>
    </motion.div>
  );
}

/** Dramatic full-screen sign-in monolith displayed after the guest chat limit is reached. */
export function SignInGate({
  open,
  chatsUsed,
  reduceMotion = false,
}: {
  open: boolean;
  chatsUsed: number;
  reduceMotion?: boolean;
}) {
  const navigate = useNavigate();
  const { signInWithGoogle, signInWithApple, signInWithGitHub, signInWithFacebook } =
    useFirebaseAuth();
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSocial = async (label: string, action: () => Promise<unknown>) => {
    setBusyProvider(label);
    setError(null);
    try {
      await action();
      await navigate({ to: "/chat", replace: true });
    } catch (err) {
      setError(authErrorMessage(err, label));
      setBusyProvider(null);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="stella-signin-gate"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stella-gate-title"
          aria-describedby="stella-gate-desc"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.15 : 0.45, ease: EASE_HEAVY }}
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-5"
        >
          <ArchitecturalBackdrop reduceMotion={reduceMotion} tone="white" />

          <PerspectiveTiltCard
            reduceMotion={reduceMotion}
            className="my-auto"
            innerClassName="px-7 pb-7 pt-7 text-center sm:px-9"
          >
            <div className="mb-4">
              <CelestialSeal
                reduceMotion={reduceMotion}
                size="md"
                badge={
                  <motion.span
                    aria-hidden
                    initial={reduceMotion ? false : { scale: 0.35, opacity: 0, rotate: -30 }}
                    animate={{ scale: 1, opacity: 1, rotate: 0 }}
                    transition={{ delay: 0.36, ...SPRING_HEAVY }}
                    className="absolute bottom-3 right-3 grid size-8 place-items-center rounded-full border border-white/28 bg-gradient-to-b from-[#1e1e24] to-[#08080a] text-white shadow-lg"
                  >
                    <Lock className="size-3.5" />
                  </motion.span>
                }
              >
                <div
                  className="relative size-[4.9rem] overflow-hidden rounded-full border border-white/80 bg-white"
                  style={{
                    boxShadow:
                      "0 0 56px rgba(255,255,255,0.7), 0 0 105px rgba(255,255,255,0.28)",
                  }}
                >
                  <img
                    src={orbImage}
                    alt="Stella orb"
                    className="size-full object-cover brightness-[1.85] grayscale contrast-110"
                    draggable={false}
                  />
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        "radial-gradient(circle at 36% 30%, rgba(255,255,255,0.95), rgba(255,255,255,0.34) 55%, rgba(255,255,255,0.08) 100%)",
                    }}
                  />
                </div>
              </CelestialSeal>
            </div>

            {/* Precision 5-segment usage bar */}
            <div className="mb-4 flex flex-col items-center gap-1.5">
              <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-white/52">
                {Math.min(chatsUsed, GUEST_CHAT_LIMIT)} / {GUEST_CHAT_LIMIT} Free Chats Used
              </span>
              <div aria-hidden className="flex w-44 items-center gap-1.5">
                {Array.from({ length: GUEST_CHAT_LIMIT }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/12"
                  >
                    <motion.div
                      initial={reduceMotion ? { scaleX: 1 } : { scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{
                        duration: reduceMotion ? 0 : 0.65,
                        delay: reduceMotion ? 0 : 0.18 + idx * 0.08,
                        ease: EASE_HEAVY,
                      }}
                      className="h-full origin-left bg-white shadow-[0_0_8px_rgba(255,255,255,0.75)]"
                    />
                  </div>
                ))}
              </div>
            </div>

            <MaskReveal delay={0.22} reduceMotion={reduceMotion}>
              <h2
                id="stella-gate-title"
                className="text-[1.65rem] font-semibold tracking-[-0.03em] text-white"
              >
                Keep talking with Stella
              </h2>
            </MaskReveal>
            <MaskReveal delay={0.3} reduceMotion={reduceMotion}>
              <p
                id="stella-gate-desc"
                className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-white/58"
              >
                You reached your 5 free chats. Sign in to continue and keep everything synced across
                your devices.
              </p>
            </MaskReveal>

            <ul className="mt-5 grid gap-1.5 text-left">
              {PERKS.map(({ icon: Icon, text }, idx) => (
                <motion.li
                  key={text}
                  initial={reduceMotion ? false : { opacity: 0, x: -20, filter: "blur(6px)" }}
                  animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                  transition={{
                    duration: 0.72,
                    delay: 0.34 + idx * 0.08,
                    ease: EASE_HEAVY,
                  }}
                  className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-xs text-white/86 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-white/12 text-white">
                    <Icon className="size-3.5" aria-hidden />
                  </span>
                  <span>{text}</span>
                </motion.li>
              ))}
            </ul>

            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.76, delay: 0.46, ease: EASE_HEAVY }}
              className="mt-5 grid gap-2.5"
            >
              <ProButton
                type="button"
                variant="primary"
                disabled={busyProvider !== null}
                reduceMotion={reduceMotion}
                onClick={() => void handleSocial("Google", signInWithGoogle)}
                innerClassName="h-12 px-6 text-sm"
              >
                <GoogleMark />
                <span>
                  {busyProvider === "Google" ? "Signing in…" : "Continue with Google"}
                </span>
                <ArrowRight
                  className="size-4 transition-transform duration-300 group-hover:translate-x-1"
                  aria-hidden
                />
              </ProButton>

              <div className="grid grid-cols-3 gap-2">
                <ProButton
                  type="button"
                  variant="secondary"
                  disabled={busyProvider !== null}
                  reduceMotion={reduceMotion}
                  onClick={() => void handleSocial("Apple", signInWithApple)}
                  aria-label="Continue with Apple"
                  innerClassName="h-10.5 text-xs"
                >
                  <AppleMark className="size-3.5" />
                  <span>Apple</span>
                </ProButton>
                <ProButton
                  type="button"
                  variant="secondary"
                  disabled={busyProvider !== null}
                  reduceMotion={reduceMotion}
                  onClick={() => void handleSocial("GitHub", signInWithGitHub)}
                  aria-label="Continue with GitHub"
                  innerClassName="h-10.5 text-xs"
                >
                  <GitHubMark className="size-3.5" />
                  <span>GitHub</span>
                </ProButton>
                <ProButton
                  type="button"
                  variant="secondary"
                  disabled={busyProvider !== null}
                  reduceMotion={reduceMotion}
                  onClick={() => void handleSocial("Facebook", signInWithFacebook)}
                  aria-label="Continue with Facebook"
                  innerClassName="h-10.5 text-xs"
                >
                  <FacebookMark className="size-3.5" />
                  <span>Facebook</span>
                </ProButton>
              </div>

              <Link
                to="/auth"
                search={{ redirect: "/chat" }}
                className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <ProActionSurface
                  variant="ghost"
                  reduceMotion={reduceMotion}
                  className="h-10.5 text-xs"
                >
                  <Mail className="size-3.5" aria-hidden />
                  <span>Continue with email</span>
                </ProActionSurface>
              </Link>
            </motion.div>

            <AnimatePresence>
              {error ? (
                <motion.p
                  role="alert"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.3, ease: EASE_HEAVY }}
                  className="mt-3 text-xs text-destructive"
                >
                  {error}
                </motion.p>
              ) : null}
            </AnimatePresence>
          </PerspectiveTiltCard>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
