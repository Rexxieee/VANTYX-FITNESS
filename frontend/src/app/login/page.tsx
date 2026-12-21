"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { VantyxMark } from "@/components/VantyxMark";

type AuthMode = "signin" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<
    string | null
  >(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!active) return;
        if (session) {
          router.replace("/");
        } else {
          setCheckingSession(false);
        }
      })
      .catch(() => {
        if (!active) return;
        setCheckingSession(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session) {
        router.replace("/");
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
    setPendingConfirmationEmail(null);
    setConfirmPassword("");
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter a valid email address.");
      return;
    }

    if (mode === "signup") {
      if (password.length < 6) {
        setError("Password must be at least 6 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === "signin") {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (signInError) {
          setError(signInError.message || "Invalid email or password.");
          setSubmitting(false);
          return;
        }

        router.replace("/");
        return;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });

      if (signUpError) {
        const lowerMsg = signUpError.message.toLowerCase();
        if (
          lowerMsg.includes("already registered") ||
          lowerMsg.includes("already exists")
        ) {
          setError(
            "An account with this email already exists. Switch to Sign In to continue."
          );
        } else {
          setError(signUpError.message || "Unable to create account.");
        }
        setSubmitting(false);
        return;
      }

      if (data.session) {
        router.replace("/");
        return;
      }

      // Supabase returns an empty identities array when email confirmation is on and the email already exists
      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        setError(
          "An account with this email already exists. Switch to Sign In to continue."
        );
        setSubmitting(false);
        return;
      }

      if (data.user) {
        setPendingConfirmationEmail(trimmedEmail);
        setPassword("");
        setConfirmPassword("");
        setSubmitting(false);
        return;
      }

      setError("Account creation did not complete. Please try again.");
      setSubmitting(false);
    } catch {
      setError("Authentication request failed. Check your connection.");
      setSubmitting(false);
    }
  }

  if (checkingSession) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#09090B] px-6">
        <div className="flex flex-col items-center gap-4">
          <VantyxMark size={48} />
          <Loader2 className="h-5 w-5 animate-spin text-[#FF2E4C]" />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center bg-[#09090B] px-6 py-12">
      <div className="rounded-2xl border border-[#222228] bg-[#121215] p-6 shadow-2xl">
        {/* 2-Tab Segmented Toggle */}
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            onClick={() => switchMode("signin")}
            className={`rounded-lg py-2 text-xs font-semibold tracking-wide transition-colors ${
              mode === "signin"
                ? "bg-[#FF2E4C] text-[#FAFAFA]"
                : "text-[#A1A1AA] hover:text-[#FAFAFA]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => switchMode("signup")}
            className={`rounded-lg py-2 text-xs font-semibold tracking-wide transition-colors ${
              mode === "signup"
                ? "bg-[#FF2E4C] text-[#FAFAFA]"
                : "text-[#A1A1AA] hover:text-[#FAFAFA]"
            }`}
          >
            Create Account
          </button>
        </div>

        <div className="flex items-center gap-3.5">
          <VantyxMark size={44} />
          <div>
            <h1 className="text-xl font-bold tracking-[0.22em] text-[#FAFAFA]">
              VANTYX
            </h1>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#A1A1AA]">
              AI Performance OS
            </p>
          </div>
        </div>

        <div className="my-5 h-[2px] w-full bg-gradient-to-r from-[#FF2E4C] via-[#FF2E4C]/50 to-transparent" />

        {pendingConfirmationEmail ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/10 p-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#22C55E]" />
                <div>
                  <h2 className="text-sm font-bold text-[#FAFAFA]">
                    Check Your Inbox
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                    We sent a verification link to{" "}
                    <span className="font-semibold text-[#FAFAFA]">
                      {pendingConfirmationEmail}
                    </span>
                    . Click the link in your email to activate your VANTYX
                    account and start profile calibration.
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => switchMode("signin")}
              className="flex w-full items-center justify-center rounded-xl border border-[#222228] bg-[#18181C] px-4 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50"
            >
              Back to Sign In
            </button>
          </div>
        ) : (
          <>
            <div className="mb-5">
              <h2 className="text-base font-semibold text-[#FAFAFA]">
                {mode === "signin" ? "Welcome Back" : "Create Your Account"}
              </h2>
              <p className="mt-1 text-xs text-[#A1A1AA]">
                {mode === "signin"
                  ? "Sign in to access your workouts, nutrition, and AI coach."
                  : "Set up your VANTYX account to calibrate targets and track lifts."}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
                >
                  Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#222228] bg-[#18181C] py-3 pl-10 pr-3.5 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/50 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={mode === "signup" ? 6 : undefined}
                    autoComplete={
                      mode === "signin" ? "current-password" : "new-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === "signup" ? "Minimum 6 characters" : "••••••••••••"
                    }
                    className="w-full rounded-xl border border-[#222228] bg-[#18181C] py-3 pl-10 pr-10 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/50 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-[#FAFAFA]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {mode === "signup" && (
                <div>
                  <label
                    htmlFor="confirm_password"
                    className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1AA]" />
                    <input
                      id="confirm_password"
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-xl border border-[#222228] bg-[#18181C] py-3 pl-10 pr-10 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/50 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={
                        showConfirmPassword
                          ? "Hide confirm password"
                          : "Show confirm password"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-[#FAFAFA]"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3.5 py-3 text-xs text-[#FAFAFA]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3.5 text-sm font-semibold tracking-[0.14em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {mode === "signin" ? "VERIFYING..." : "CREATING ACCOUNT..."}
                    </span>
                  </>
                ) : (
                  <span>
                    {mode === "signin" ? "ENTER VANTYX" : "CREATE ACCOUNT"}
                  </span>
                )}
              </button>
            </form>
          </>
        )}
      </div>

      <p className="mt-6 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-[#A1A1AA]/60">
        VANTYX · STEALTH DARK · PERFORMANCE OS
      </p>
    </main>
  );
}
