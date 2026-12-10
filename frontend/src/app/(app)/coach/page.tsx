"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  MessageSquare,
  RefreshCw,
} from "lucide-react";
import { getCoachMessages, getWeeklyCheckins } from "@/lib/api";
import type { CoachMessage, WeeklyCheckin } from "@/lib/types";
import { CoachChatSection } from "@/components/coach/CoachChatSection";
import { WeeklyCheckinSection } from "@/components/coach/WeeklyCheckinSection";

type CoachTab = "chat" | "checkin";

export default function CoachPage() {
  const [activeTab, setActiveTab] = useState<CoachTab>("chat");
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [checkins, setCheckins] = useState<WeeklyCheckin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadCoachData = useCallback(async () => {
    setLoading(true);
    setError(null);

    const [messagesRes, checkinsRes] = await Promise.allSettled([
      getCoachMessages(40),
      getWeeklyCheckins(8),
    ]);

    if (messagesRes.status === "rejected" && checkinsRes.status === "rejected") {
      const reason = messagesRes.reason;
      setError(
        reason instanceof Error ? reason.message : "Failed to load AI Coach."
      );
      setLoading(false);
      return;
    }

    if (messagesRes.status === "fulfilled") {
      setMessages(messagesRes.value);
    }
    if (checkinsRes.status === "fulfilled") {
      setCheckins(checkinsRes.value);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    loadCoachData();
  }, [loadCoachData]);

  const refreshCheckins = useCallback(async () => {
    const updated = await getWeeklyCheckins(8);
    setCheckins(updated);
  }, []);

  return (
    <div className="space-y-4 px-4 py-5">
      {/* Header */}
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#222228] bg-[#121215]">
          <Bot className="h-5 w-5 text-[#FF2E4C]" />
        </div>
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#FF2E4C]">
            Full-Context Intelligence
          </p>
          <h1 className="text-lg font-bold tracking-tight text-[#FAFAFA]">
            AI Gym Coach
          </h1>
        </div>
      </header>

      {/* 2-Tab Segmented Switcher */}
      <nav
        aria-label="Coach sections"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[#222228] bg-[#121215] p-1.5"
      >
        <button
          type="button"
          onClick={() => setActiveTab("chat")}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-colors ${
            activeTab === "chat"
              ? "bg-[#FF2E4C] text-[#FAFAFA]"
              : "text-[#A1A1AA] hover:text-[#FAFAFA]"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          <span>Coach Chat</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("checkin")}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold transition-colors ${
            activeTab === "checkin"
              ? "bg-[#FF2E4C] text-[#FAFAFA]"
              : "text-[#A1A1AA] hover:text-[#FAFAFA]"
          }`}
        >
          <ClipboardCheck className="h-3.5 w-3.5" />
          <span>Weekly Check-In</span>
        </button>
      </nav>

      {/* Toast */}
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/15 px-3.5 py-2.5 text-xs font-medium text-[#FAFAFA]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
          <span>{toast}</span>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[55dvh] flex-col items-center justify-center gap-3">
          <Loader2 className="h-6 w-6 animate-spin text-[#FF2E4C]" />
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#A1A1AA]">
            Syncing Coach Context
          </p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#FF2E4C]/40 bg-[#121215] p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
            <div>
              <h2 className="text-sm font-semibold text-[#FAFAFA]">
                Could Not Load Coach
              </h2>
              <p className="mt-1 text-xs text-[#A1A1AA]">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadCoachData}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] py-2.5 text-xs font-semibold uppercase tracking-wider text-[#FAFAFA]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : activeTab === "chat" ? (
        <CoachChatSection
          messages={messages}
          onMessagesChange={setMessages}
          onToast={setToast}
        />
      ) : (
        <WeeklyCheckinSection
          checkins={checkins}
          onRefresh={refreshCheckins}
          onToast={setToast}
        />
      )}
    </div>
  );
}
