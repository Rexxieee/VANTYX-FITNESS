"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Bot,
  Loader2,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ApiError, clearCoachMessages, sendCoachMessage } from "@/lib/api";
import { getTodayLocalIso } from "@/lib/reminders";
import type { CoachMessage } from "@/lib/types";
import { FormattedText } from "@/components/coach/FormattedText";

interface CoachChatSectionProps {
  messages: CoachMessage[];
  onMessagesChange: (messages: CoachMessage[]) => void;
  onToast: (message: string) => void;
}

const STARTER_PROMPTS = [
  "How do I hit my protein target today with my Nigerian staples?",
  "Analyze my last 7 days of training & weight",
  "A machine is taken — suggest a heavy swap",
] as const;

export function CoachChatSection({
  messages,
  onMessagesChange,
  onToast,
}: CoachChatSectionProps) {
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const threadGenRef = useRef(0);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  async function submitPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending || clearing) return;

    const gen = threadGenRef.current;
    const baseMessages = messages;

    setError(null);
    setConfirmClear(false);
    setInput("");
    setSending(true);

    // Optimistic local user bubble while waiting for Gemini
    const optimisticId = `optimistic-${Date.now()}`;
    const optimisticUser: CoachMessage = {
      id: optimisticId,
      user_id: "",
      role: "user",
      content: trimmed,
      created_at: new Date().toISOString(),
    };
    onMessagesChange([...baseMessages, optimisticUser]);

    try {
      const result = await sendCoachMessage(trimmed, getTodayLocalIso());
      if (gen !== threadGenRef.current) return;
      onMessagesChange([
        ...baseMessages,
        result.user_message,
        result.assistant_message,
      ]);
    } catch (err) {
      if (gen !== threadGenRef.current) return;
      onMessagesChange(baseMessages);
      setInput(trimmed);
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError("Could not reach VANTYX Coach. Please try again.");
      }
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    submitPrompt(input);
  }

  async function handleClearThread() {
    if (sending || clearing) return;
    setClearing(true);
    try {
      await clearCoachMessages();
      threadGenRef.current += 1;
      onMessagesChange([]);
      setConfirmClear(false);
      onToast("Coach conversation cleared");
    } catch (err) {
      onToast(
        err instanceof ApiError ? err.detail : "Failed to clear messages."
      );
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="flex flex-col space-y-3 pb-20">
      {/* Context Status Bar */}
      <div className="flex items-center justify-between rounded-xl border border-[#222228] bg-[#121215] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-[#22C55E]" />
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FAFAFA]">
            14-Day Live Context Synced
          </span>
        </div>

        {messages.length > 0 && (
          <div className="flex items-center gap-1.5">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg border border-[#222228] bg-[#18181C] px-2 py-1 text-[10px] font-semibold text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={clearing || sending}
                  onClick={handleClearThread}
                  className="rounded-lg bg-[#FF2E4C] px-2.5 py-1 text-[10px] font-bold text-[#FAFAFA] hover:bg-[#E11D48] disabled:opacity-60"
                >
                  {clearing ? "..." : "Clear All"}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmClear(true)}
                aria-label="Clear coach conversation"
                title="Clear conversation"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C] disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Messages or Starter Chips */}
      {messages.length === 0 ? (
        <section className="rounded-2xl border border-[#222228] bg-[#121215] p-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#FF2E4C]/30 bg-[#FF2E4C]/[0.14]">
              <Bot className="h-5 w-5 text-[#FF2E4C]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#FAFAFA]">
                VANTYX Performance Coach
              </h2>
              <p className="text-[11px] text-[#A1A1AA]">
                Reads your lifts, macros, weigh-ins &amp; Nigerian staples live.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Quick Prompts
            </p>
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => submitPrompt(prompt)}
                className="flex w-full items-center gap-2.5 rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-3 text-left text-xs font-medium text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#FF2E4C]" />
                <span>{prompt}</span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <div className="space-y-3">
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            return (
              <div
                key={msg.id}
                className={`flex ${isUser ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl border px-3.5 py-3 ${
                    isUser
                      ? "border-[#FF2E4C]/35 bg-[#FF2E4C]/[0.12] text-[#FAFAFA]"
                      : "border-[#222228] bg-[#121215] text-[#FAFAFA]"
                  }`}
                >
                  <p
                    className={`mb-1 font-mono text-[9px] font-bold uppercase tracking-[0.18em] ${
                      isUser ? "text-[#FF2E4C]" : "text-[#A1A1AA]"
                    }`}
                  >
                    {isUser ? "YOU" : "VANTYX COACH"}
                  </p>
                  {isUser ? (
                    <p className="text-xs leading-relaxed text-[#FAFAFA]">
                      {msg.content}
                    </p>
                  ) : (
                    <FormattedText content={msg.content} />
                  )}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2 rounded-2xl border border-[#222228] bg-[#121215] px-4 py-3">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF2E4C]" />
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                  Analyzing 14-day data...
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2.5 text-xs text-[#FAFAFA]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
          <span>{error}</span>
        </div>
      )}

      <div ref={bottomRef} />

      {/* Sticky Bottom Input Bar Above Mobile Nav */}
      <form
        onSubmit={handleFormSubmit}
        className="bottom-above-nav fixed inset-x-0 z-30 mx-auto max-w-md border-t border-[#222228] bg-[#09090B]/95 px-4 py-2.5 backdrop-blur-md"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={2000}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask VANTYX Coach..."
            disabled={sending}
            className="min-w-0 flex-1 rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5 text-xs text-[#FAFAFA] placeholder:text-[#A1A1AA]/50 focus:border-[#FF2E4C] focus:outline-none focus:ring-1 focus:ring-[#FF2E4C]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF2E4C] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
