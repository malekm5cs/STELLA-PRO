import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff, Mail } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { z } from "zod";

import blacLogo from "@/assets/blac-logo-white.png";
import orbImage from "@/assets/stella-orb.jpg";
import stellaLogo from "@/assets/stella-logo.png";
import { Orb } from "@/components/stella/Orb";
import {
  AppleMark,
  ArchitecturalBackdrop,
  EASE_HEAVY,
  FacebookMark,
  GitHubMark,
  GoogleMark,
  MaskReveal,
  PerspectiveTiltCard,
  ProActionSurface,
  ProButton,
  SPRING_TACTILE,
  authErrorMessage,
} from "@/components/stella/SignInGate";
import { useFirebaseAuth } from "@/lib/firebase/auth-context";

const description =
  "Sign in to Stella to keep your conversations and preferences synced across devices.";

function safeRedirectTarget(value: string): string {
  return value.startsWith("/") && !value.startsWith("//") ? value : "/chat";
}

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: z.object({ redirect: z.string().default("/chat") }),
  head: () => ({
    meta: [
      { title: "Sign in · Stella" },
      { name: "description", content: description },
      { property: "og:title", content: "Sign in · Stella" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { redirect: rawRedirect } = Route.useSearch();
  const target = safeRedirectTarget(rawRedirect);
  const navigate = useNavigate();
  const prefersReduced = useReducedMotion() ?? false;
  const reduceMotion =
    prefersReduced ||
    (typeof document !== "undefined" && document.documentElement.dataset["motion"] === "reduced");

  const {
    user,
    authReady,
    signInWithGoogle,
    signInWithApple,
    signInWithGitHub,
    signInWithFacebook,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
  } = useFirebaseAuth();

  const [tab, setTab] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (authReady && user && (user.emailVerified || tab === "signin")) {
      void navigate({ to: target, replace: true });
    }
  }, [authReady, user, target, navigate, tab]);

  const handleSocial = async (label: string, action: () => Promise<unknown>) => {
    setBusyProvider(label);
    setError(null);
    setNotice(null);
    try {
      await action();
      await navigate({ to: target, replace: true });
    } catch (err) {
      setError(authErrorMessage(err, label));
      setBusyProvider(null);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError("Please enter both your email and password.");
      return;
    }
    setBusyProvider("email");
    try {
      if (tab === "signup") {
        const created = await signUpWithEmail(email, password, name);
        if (!created.emailVerified) {
          setNotice(
            "Account created! Check your inbox to verify your email for cross-device sync.",
          );
          setBusyProvider(null);
          return;
        }
      } else {
        await signInWithEmail(email, password);
      }
      await navigate({ to: target, replace: true });
    } catch (err) {
      setError(authErrorMessage(err, "Email"));
      setBusyProvider(null);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError("Enter your email address above first, then click Forgot password.");
      return;
    }
    setBusyProvider("reset");
    try {
      await resetPassword(email);
      setNotice("Password reset email sent. Check your inbox.");
    } catch (err) {
      setError(authErrorMessage(err, "Email"));
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <main
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-black px-5 py-10 text-foreground"
      style={{ "--orb-c": "#ffffff" } as CSSProperties}
    >
      <ArchitecturalBackdrop reduceMotion={reduceMotion} tone="white" />

      {/* Static Stella logo */}
      <motion.img
        src={stellaLogo}
        alt="Stella"
        width={34}
        height={34}
        draggable={false}
        initial={reduceMotion ? false : { opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: reduceMotion ? 0.15 : 0.7, ease: EASE_HEAVY }}
        className="pointer-events-none fixed left-[max(1.25rem,env(safe-area-inset-left))] top-[max(1.25rem,env(safe-area-inset-top))] z-20 size-[34px] select-none drop-shadow-[0_0_16px_rgba(255,255,255,0.55)]"
      />

      <PerspectiveTiltCard
        reduceMotion={reduceMotion}
        className="relative z-10"
        innerClassName="p-7 text-center sm:p-8"
      >
        {/* Real Stella orb in pure white, spinning smoothly like the home page */}
        <div
          className="relative mx-auto mb-3 flex h-[126px] items-center justify-center"
          style={
            {
              "--orb-c": "#ffffff",
              "--orb-size": "104px",
              "--orb-mult": 1,
            } as CSSProperties
          }
        >
          <Orb
            state="idle"
            intensity={1.15}
            getLevel={() => null}
            imageUrl={orbImage}
            aria-hidden
            tabIndex={-1}
            className="orb pointer-events-none"
          />
        </div>

        {/* Masked title & subtitle transition */}
        <div className="overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.h1
              key={tab}
              initial={
                reduceMotion ? { opacity: 0 } : { y: "105%", opacity: 0, filter: "blur(8px)" }
              }
              animate={
                reduceMotion ? { opacity: 1 } : { y: "0%", opacity: 1, filter: "blur(0px)" }
              }
              exit={
                reduceMotion ? { opacity: 0 } : { y: "-85%", opacity: 0, filter: "blur(5px)" }
              }
              transition={{ duration: reduceMotion ? 0.12 : 0.45, ease: EASE_HEAVY }}
              className="text-2xl font-semibold tracking-[-0.03em] text-white"
            >
              {tab === "signin" ? "Sign in to Stella" : "Create your Stella account"}
            </motion.h1>
          </AnimatePresence>
        </div>
        <MaskReveal delay={0.2} reduceMotion={reduceMotion}>
          <p className="mt-1.5 text-sm text-white/56">
            Keep your chats, Voice, Vision, and settings synced across devices.
          </p>
        </MaskReveal>

        {/* Machined segmented switcher */}
        <motion.div
          role="tablist"
          aria-label="Authentication mode"
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.72, delay: 0.26, ease: EASE_HEAVY }}
          className="relative mt-5 grid grid-cols-2 rounded-2xl border border-white/[0.12] bg-white/[0.04] p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]"
        >
          {(
            [
              { id: "signin", label: "Sign in" },
              { id: "signup", label: "Create account" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => {
                setTab(item.id);
                setError(null);
                setNotice(null);
              }}
              className="relative z-10 h-8.5 cursor-pointer rounded-xl text-xs font-medium transition-colors"
              style={{ color: tab === item.id ? "#09090b" : "rgba(255,255,255,0.64)" }}
            >
              {tab === item.id ? (
                <motion.span
                  layoutId="auth-tab-pill"
                  transition={SPRING_TACTILE}
                  className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-b from-white to-[#e6e6eb] shadow-[0_4px_14px_rgba(255,255,255,0.22),inset_0_1px_0_rgba(255,255,255,1)]"
                />
              ) : null}
              {item.label}
            </button>
          ))}
        </motion.div>

        {/* Email & password form */}
        <motion.form
          onSubmit={(e) => void handleEmailSubmit(e)}
          initial={reduceMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.78, delay: 0.34, ease: EASE_HEAVY }}
          className="mt-4 grid gap-2.5 text-left"
        >
          <AnimatePresence initial={false}>
            {tab === "signup" ? (
              <motion.div
                key="name-field"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.38, ease: EASE_HEAVY }}
                className="overflow-hidden"
              >
                <label htmlFor="auth-name" className="sr-only">
                  Your name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name (optional)"
                  autoComplete="name"
                  className="h-11 w-full rounded-2xl border border-white/[0.12] bg-white/[0.035] px-4 text-sm text-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] outline-hidden transition-all placeholder:text-white/36 focus:border-white/50 focus:bg-white/[0.06] focus:shadow-[0_0_0_3px_rgba(255,255,255,0.08)]"
                />
              </motion.div>
            ) : null}
          </AnimatePresence>

          <div>
            <label htmlFor="auth-email" className="sr-only">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              autoComplete="email"
              className="h-11 w-full rounded-2xl border border-white/[0.12] bg-white/[0.035] px-4 text-sm text-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] outline-hidden transition-all placeholder:text-white/36 focus:border-white/50 focus:bg-white/[0.06] focus:shadow-[0_0_0_3px_rgba(255,255,255,0.08)]"
            />
          </div>

          <div className="relative">
            <label htmlFor="auth-password" className="sr-only">
              Password
            </label>
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete={tab === "signup" ? "new-password" : "current-password"}
              className="h-11 w-full rounded-2xl border border-white/[0.12] bg-white/[0.035] pl-4 pr-11 text-sm text-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] outline-hidden transition-all placeholder:text-white/36 focus:border-white/50 focus:bg-white/[0.06] focus:shadow-[0_0_0_3px_rgba(255,255,255,0.08)]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-white/45 transition-colors hover:text-white"
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>

          {tab === "signin" ? (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busyProvider !== null}
                onClick={() => void handleForgotPassword()}
                className="cursor-pointer text-xs text-white/50 transition-colors hover:text-white"
              >
                Forgot password?
              </button>
            </div>
          ) : null}

          <ProButton
            type="submit"
            variant="primary"
            disabled={busyProvider !== null || !authReady}
            reduceMotion={reduceMotion}
            className="mt-0.5 w-full"
            innerClassName="h-12 px-5 text-sm"
          >
            <Mail className="size-4" aria-hidden />
            <span>
              {busyProvider === "email"
                ? tab === "signup"
                  ? "Creating account…"
                  : "Signing in…"
                : tab === "signup"
                  ? "Create account"
                  : "Sign in with email"}
            </span>
            <ArrowRight
              className="size-4 transition-transform duration-300 group-hover:translate-x-1"
              aria-hidden
            />
          </ProButton>
        </motion.form>

        <motion.div
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.7, delay: 0.42, ease: EASE_HEAVY }}
          className="my-4 flex items-center gap-3 text-[10px] font-medium uppercase tracking-[0.16em] text-white/40"
        >
          <span className="h-px flex-1 bg-white/10" />
          <span>or continue with</span>
          <span className="h-px flex-1 bg-white/10" />
        </motion.div>

        {/* Luxury glass social provider buttons: Google, Apple, GitHub, Facebook */}
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.76, delay: 0.46, ease: EASE_HEAVY }}
          className="grid grid-cols-2 gap-2.5"
        >
          {(
            [
              { label: "Google", icon: <GoogleMark />, action: signInWithGoogle },
              { label: "Apple", icon: <AppleMark />, action: signInWithApple },
              { label: "GitHub", icon: <GitHubMark />, action: signInWithGitHub },
              { label: "Facebook", icon: <FacebookMark />, action: signInWithFacebook },
            ] as const
          ).map(({ label, icon, action }) => (
            <ProButton
              key={label}
              type="button"
              variant="secondary"
              disabled={busyProvider !== null || !authReady}
              reduceMotion={reduceMotion}
              onClick={() => void handleSocial(label, action)}
              innerClassName="h-11 px-4 text-xs"
            >
              {icon}
              <span>{busyProvider === label ? "…" : label}</span>
            </ProButton>
          ))}
        </motion.div>

        <AnimatePresence>
          {error ? (
            <motion.p
              key="auth-err"
              role="alert"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.3, ease: EASE_HEAVY }}
              className="mt-3.5 text-xs text-destructive"
            >
              {error}
            </motion.p>
          ) : null}
          {notice ? (
            <motion.p
              key="auth-notice"
              role="status"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.3, ease: EASE_HEAVY }}
              className="mt-3.5 text-xs text-white/90"
            >
              {notice}
            </motion.p>
          ) : null}
        </AnimatePresence>

        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.56, ease: EASE_HEAVY }}
          className="mt-5"
        >
          <Link
            to="/dashboard"
            className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ProActionSurface
              variant="ghost"
              reduceMotion={reduceMotion}
              className="h-10.5 px-5 text-xs"
            >
              <span>Continue as guest</span>
              <ArrowRight
                className="size-3.5 transition-transform duration-300 group-hover:translate-x-1"
                aria-hidden
              />
            </ProActionSurface>
          </Link>

          <p className="mt-3.5 text-[11px] text-white/40">
            Guest mode includes 5 free chats. Vision & Text to voice require sign-in.
          </p>
        </motion.div>
      </PerspectiveTiltCard>

      {/* BLAC attribution footer */}
      <motion.footer
        initial={reduceMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.75, delay: 0.62, ease: EASE_HEAVY }}
        className="relative z-10 mt-6 flex flex-col items-center gap-2 text-center"
      >
        <p className="text-[11px] tracking-[0.06em] text-white/50">
          Stella is a product of BLAC
        </p>
        <img
          src={blacLogo}
          alt="BLAC logo"
          width={15}
          height={24}
          draggable={false}
          className="h-5 w-auto opacity-85"
        />
      </motion.footer>
    </main>
  );
}
