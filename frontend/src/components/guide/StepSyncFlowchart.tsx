"use client";

import { useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  Calculator,
  Maximize2,
  Send,
  Smartphone,
  Workflow,
  X,
} from "lucide-react";

type SyncPlatform = "iphone" | "android";

export interface StepSyncFlowchartProps {
  platform?: SyncPlatform;
  onPlatformChange?: (platform: SyncPlatform) => void;
  webhookUrl?: string;
  maskedToken?: string;
}

const DEFAULT_WEBHOOK_URL =
  "https://vantyx-fitness.onrender.com/api/activity/webhook";

function FlowConnector({
  label,
  horizontalOnWide = false,
}: {
  label: string;
  horizontalOnWide?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-center gap-1.5 py-1 ${
        horizontalOnWide ? "md:flex-col md:px-1 md:py-0" : "@3xl:flex-col @3xl:px-1 @3xl:py-0"
      }`}
    >
      <div className="flex items-center gap-1.5 rounded-full border border-[#FF2E4C]/35 bg-[#FF2E4C]/[0.12] px-2.5 py-1 shadow-[0_0_12px_rgba(255,46,76,0.22)]">
        <ArrowDown
          className={`h-3.5 w-3.5 shrink-0 text-[#FF2E4C] ${
            horizontalOnWide ? "md:hidden" : "@3xl:hidden"
          }`}
        />
        <ArrowRight
          className={`hidden h-3.5 w-3.5 shrink-0 text-[#FF2E4C] ${
            horizontalOnWide ? "md:block" : "@3xl:block"
          }`}
        />
        <span className="font-mono text-[10px] font-semibold tracking-wide text-[#FAFAFA]">
          {label}
        </span>
      </div>
    </div>
  );
}

function FlowchartNodes({
  activePlatform,
  resolvedUrl,
  resolvedToken,
  horizontalOnWide = false,
}: {
  activePlatform: SyncPlatform;
  resolvedUrl: string;
  resolvedToken: string;
  horizontalOnWide?: boolean;
}) {
  const isIphone = activePlatform === "iphone";

  return (
    <>
      <div
        className={`grid grid-cols-1 gap-2.5 ${
          horizontalOnWide
            ? "md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-stretch"
            : "@3xl:grid-cols-[1fr_auto_1fr_auto_1fr] @3xl:items-stretch"
        }`}
      >
        {/* BLOCK 1 */}
        <div className="flex flex-col rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#A1A1AA]">
              {isIphone
                ? "STEP 1 · EXTRACT HEALTH DATA"
                : "STEP 1 · READ HEALTH CONNECT"}
            </span>
            <span className="font-mono rounded border border-[#FF2E4C]/40 bg-[#FF2E4C]/[0.14] px-1.5 py-0.5 text-[9px] font-bold text-[#FF2E4C]">
              STEPS
            </span>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#121215]">
              <Activity className="h-3.5 w-3.5 text-[#FF2E4C]" />
            </div>
            <h3 className="text-xs font-bold text-[#FAFAFA]">
              {isIphone
                ? "Find Health Samples"
                : "Health Connect / Google Fit"}
            </h3>
          </div>

          <div className="mt-2.5 space-y-1.5 rounded-lg border border-[#222228] bg-[#09090B] p-2.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#A1A1AA]">
                {isIphone ? "Type" : "Source"}
              </span>
              <span className="font-metric font-semibold text-[#FAFAFA]">
                {isIphone ? "Steps" : "Health Connect"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[#222228]/70 pt-1.5">
              <span className="text-[#A1A1AA]">
                {isIphone ? "Start Date" : "Metric"}
              </span>
              <span className="font-metric font-semibold text-[#FAFAFA]">
                {isIphone ? "is today" : "Daily Steps Today"}
              </span>
            </div>
          </div>
        </div>

        <FlowConnector
          label={isIphone ? "Passes Raw Samples" : "Passes Daily Steps"}
          horizontalOnWide={horizontalOnWide}
        />

        {/* BLOCK 2 */}
        <div className="flex flex-col rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#A1A1AA]">
              {isIphone
                ? "STEP 2 · AGGREGATE TOTAL"
                : "STEP 2 · AUTOMATION TRIGGER"}
            </span>
            <span className="font-mono rounded border border-[#22C55E]/40 bg-[#22C55E]/15 px-1.5 py-0.5 text-[9px] font-bold text-[#22C55E]">
              {isIphone ? "SUM" : "TRIGGER"}
            </span>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#121215]">
              <Calculator className="h-3.5 w-3.5 text-[#22C55E]" />
            </div>
            <h3 className="text-xs font-bold text-[#FAFAFA]">
              {isIphone
                ? "Calculate Statistics"
                : "MacroDroid / Tasker Scheduled Trigger"}
            </h3>
          </div>

          <div className="mt-2.5 space-y-1.5 rounded-lg border border-[#222228] bg-[#09090B] p-2.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#A1A1AA]">
                {isIphone ? "Input" : "Schedule"}
              </span>
              <span className="font-metric font-semibold text-[#FAFAFA]">
                {isIphone ? "Health Samples" : "Every 2h / Charging"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[#222228]/70 pt-1.5">
              <span className="text-[#A1A1AA]">
                {isIphone ? "Operation" : "Action"}
              </span>
              <span className="font-metric font-semibold text-[#FAFAFA]">
                {isIphone ? "Sum" : "HTTP Request"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[#222228]/70 pt-1.5">
              <span className="text-[#A1A1AA]">Output</span>
              <span className="font-metric font-semibold text-[#22C55E]">
                {isIphone ? "Sum (Total Steps Today)" : "<daily_steps>"}
              </span>
            </div>
          </div>
        </div>

        <FlowConnector
          label="Passes Total to Payload"
          horizontalOnWide={horizontalOnWide}
        />

        {/* BLOCK 3 */}
        <div className="flex flex-col rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#A1A1AA]">
              STEP 3 · POST TO VANTYX
            </span>
            <span className="font-mono rounded border border-[#FF2E4C]/40 bg-[#FF2E4C]/[0.14] px-1.5 py-0.5 text-[9px] font-bold text-[#FF2E4C]">
              POST
            </span>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#121215]">
              <Send className="h-3.5 w-3.5 text-[#FF2E4C]" />
            </div>
            <h3 className="text-xs font-bold text-[#FAFAFA]">
              {isIphone ? "Get Contents of URL" : "HTTP POST JSON"}
            </h3>
          </div>

          <div className="mt-2.5 space-y-1.5 rounded-lg border border-[#222228] bg-[#09090B] p-2.5 text-[11px]">
            <div>
              <span className="block text-[10px] text-[#A1A1AA]">URL</span>
              <code className="font-metric block break-all text-[10px] font-semibold text-[#FAFAFA]">
                {resolvedUrl}
              </code>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[#222228]/70 pt-1.5">
              <span className="text-[#A1A1AA]">Method</span>
              <code className="font-metric font-bold text-[#FF2E4C]">POST</code>
            </div>
            <div className="border-t border-[#222228]/70 pt-1.5">
              <span className="block text-[10px] text-[#A1A1AA]">Header</span>
              <code className="font-metric block break-all text-[10px] text-[#FAFAFA]">
                X-Sync-Token: {resolvedToken}
              </code>
            </div>
            <div className="border-t border-[#222228]/70 pt-1.5">
              <span className="mb-1 block text-[10px] text-[#A1A1AA]">
                Request Body (JSON)
              </span>
              <pre className="font-metric overflow-x-auto rounded border border-[#222228] bg-[#121215] p-2 text-[10px] leading-relaxed text-[#22C55E]">
                {isIphone
                  ? `{ "steps": Sum, "source": "apple_health" }`
                  : `{ "steps": <daily_steps>, "source": "android_sync" }`}
              </pre>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Result Banner */}
      <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/10 px-3.5 py-2.5">
        <span className="relative mt-1 flex h-2.5 w-2.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
        </span>
        <div className="min-w-0 text-xs leading-relaxed">
          <span className="font-metric font-bold text-[#22C55E]">
            STATUS: 200 SYNCED
          </span>
          <span className="text-[#FAFAFA]"> — </span>
          <span className="text-[#FAFAFA]/90">
            Updates Today Dashboard &amp; 14-Day AI Coach automatically in your
            pocket.
          </span>
        </div>
      </div>
    </>
  );
}

/**
 * 3-block visual flowchart explaining 24/7 Apple Health & Android step auto-sync.
 */
export function StepSyncFlowchart({
  platform,
  onPlatformChange,
  webhookUrl,
  maskedToken,
}: StepSyncFlowchartProps) {
  const [internalPlatform, setInternalPlatform] =
    useState<SyncPlatform>("iphone");
  const [desktopModalOpen, setDesktopModalOpen] = useState(false);

  const activePlatform = platform ?? internalPlatform;
  const resolvedUrl =
    webhookUrl && webhookUrl.trim().length > 0
      ? webhookUrl.trim()
      : DEFAULT_WEBHOOK_URL;
  const resolvedToken =
    maskedToken && maskedToken.trim().length > 0
      ? maskedToken.trim()
      : "<your personal token>";

  function handleSelectPlatform(next: SyncPlatform) {
    setInternalPlatform(next);
    onPlatformChange?.(next);
  }

  return (
    <div className="@container rounded-2xl border border-[#222228] bg-[#121215] p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Workflow className="h-4 w-4 text-[#22C55E]" />
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
              24/7 Step Auto-Sync Flowchart
            </h3>
            <p className="mt-0.5 text-[11px] text-[#A1A1AA]">
              Visual shortcut pipeline from phone health store to VANTYX
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDesktopModalOpen(true)}
          className="hidden shrink-0 items-center gap-1 rounded-lg border border-[#222228] bg-[#18181C] px-2.5 py-1.5 text-[10px] font-semibold text-[#FAFAFA] transition-colors hover:border-[#FF2E4C]/50 sm:inline-flex @3xl:hidden"
        >
          <Maximize2 className="h-3 w-3 text-[#22C55E]" />
          <span>Horizontal Flow</span>
        </button>
      </div>

      {/* Platform Switcher */}
      <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] p-1">
        <button
          type="button"
          onClick={() => handleSelectPlatform("iphone")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-semibold transition-colors ${
            activePlatform === "iphone"
              ? "bg-[#FF2E4C] text-[#FAFAFA]"
              : "text-[#A1A1AA] hover:text-[#FAFAFA]"
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span>iPhone Shortcuts</span>
        </button>
        <button
          type="button"
          onClick={() => handleSelectPlatform("android")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-semibold transition-colors ${
            activePlatform === "android"
              ? "bg-[#FF2E4C] text-[#FAFAFA]"
              : "text-[#A1A1AA] hover:text-[#FAFAFA]"
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span>Android</span>
        </button>
      </div>

      <div className="mt-3.5">
        <FlowchartNodes
          activePlatform={activePlatform}
          resolvedUrl={resolvedUrl}
          resolvedToken={resolvedToken}
        />
      </div>

      {/* Desktop Horizontal 3-Column Flowchart Modal */}
      {desktopModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="24/7 Step Auto-Sync Horizontal Flowchart"
          onClick={() => setDesktopModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-[#222228] bg-[#09090B] p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#22C55E]">
                  {activePlatform === "iphone"
                    ? "Apple Shortcuts Automation"
                    : "Android Health Connect Automation"}
                </p>
                <h4 className="text-base font-bold text-[#FAFAFA]">
                  24/7 Step Auto-Sync Pipeline
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setDesktopModalOpen(false)}
                aria-label="Close horizontal flowchart view"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#222228] bg-[#121215] text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <FlowchartNodes
              activePlatform={activePlatform}
              resolvedUrl={resolvedUrl}
              resolvedToken={resolvedToken}
              horizontalOnWide
            />
          </div>
        </div>
      )}
    </div>
  );
}
