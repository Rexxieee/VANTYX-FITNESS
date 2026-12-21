"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { registerNotificationServiceWorker } from "@/lib/reminders";
import { VantyxMark } from "@/components/VantyxMark";

export function AuthGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!active) return;
        if (session) {
          setAuthorized(true);
          void registerNotificationServiceWorker();
        } else {
          router.replace("/login");
        }
      })
      .catch(() => {
        if (!active) return;
        router.replace("/login");
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session) {
        setAuthorized(true);
      } else {
        setAuthorized(false);
        router.replace("/login");
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  if (!authorized) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#09090B] px-6">
        <VantyxMark size={48} />
        <p className="mt-4 font-mono text-xs uppercase tracking-[0.24em] text-[#A1A1AA]">
          Authenticating
        </p>
        <Loader2 className="mt-3 h-4 w-4 animate-spin text-[#FF2E4C]" />
      </div>
    );
  }

  return <>{children}</>;
}
