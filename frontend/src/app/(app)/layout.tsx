import type { ReactNode } from "react";
import { AuthGuard } from "@/components/AuthGuard";
import { BottomNav } from "@/components/BottomNav";

export default function AppShellLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <div className="mx-auto min-h-dvh max-w-md border-x border-[#222228]/60 bg-[#09090B] pb-24">
        {children}
      </div>
      <BottomNav />
    </AuthGuard>
  );
}
