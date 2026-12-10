"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Lock, Mail } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { VantyxMark } from "@/components/VantyxMark";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return;
      if (session) {
        router.replace("/");
      } else {
        setCheckingSession(false);
      }
    });

    return () => {
      active = false;
    };
  }, [router]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message || "Invalid email or password.");
        setSubmitting(false);
        return;
      }

      router.replace("/");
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
        <div className="flex items-center gap-3.5">
          <VantyxMark size={44} />
          <div>
            <h1 className="text-xl font-bold tracking-[0.22em] text-[#FAFAFA]">
              VANTYX
            </h1>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#A1A1AA]">
              Private Performance OS
            </p>
          </div>
        </div>

        <div className="my-5 h-[2px] w-full bg-gradient-to-r from-[#FF2E4C] via-[#FF2E4C]/50 to-transparent" />

        <div className="mb-6">
          <h2 className="text-base font-semibold text-[#FAFAFA]">
            Owner Authentication
          </h2>
          <p className="mt-1 text-xs text-[#A1A1AA]">
            Authorized single-user access only.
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
                placeholder="owner@vantyx.app"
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
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-xl border border-[#222228] bg-[#18181C] py-3 pl-10 pr-3.5 text-sm text-[#FAFAFA] placeholder:text-[#A1A1AA]/50 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
              />
            </div>
          </div>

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
                <span>VERIFYING...</span>
              </>
            ) : (
              <span>ENTER VANTYX</span>
            )}
          </button>
        </form>
      </div>

      <p className="mt-6 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-[#A1A1AA]/60">
        VANTYX · STEALTH DARK · ZERO PUBLIC ACCESS
      </p>
    </main>
  );
}
