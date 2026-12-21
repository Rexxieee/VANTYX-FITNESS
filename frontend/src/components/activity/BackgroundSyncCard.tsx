"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Send,
  Smartphone,
} from "lucide-react";
import {
  ApiError,
  getActivitySyncConfig,
  resolveApiBaseUrl,
  rotateActivitySyncToken,
  sendTestWebhookSync,
} from "@/lib/api";
import { getTodayLocalIso } from "@/lib/reminders";
import { StepSyncFlowchart } from "@/components/guide/StepSyncFlowchart";

interface BackgroundSyncCardProps {
  onSynced: () => Promise<void>;
  onToast: (message: string) => void;
}

type PlatformTab = "iphone" | "android";

export function BackgroundSyncCard({
  onSynced,
  onToast,
}: BackgroundSyncCardProps) {
  const [platform, setPlatform] = useState<PlatformTab>("iphone");
  const [syncToken, setSyncToken] = useState<string>("");
  const [showToken, setShowToken] = useState(false);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [rotating, setRotating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [copiedField, setCopiedField] = useState<"url" | "token" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const webhookUrl = `${resolveApiBaseUrl()}/api/activity/webhook`;

  useEffect(() => {
    let active = true;
    setLoadingConfig(true);
    getActivitySyncConfig()
      .then((cfg) => {
        if (!active) return;
        setSyncToken(cfg.sync_token);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.detail
            : "Failed to load background sync token."
        );
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function copyToClipboard(text: string, field: "url" | "token") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      onToast("Copy failed — select and copy manually");
    }
  }

  async function handleRotateToken() {
    setError(null);
    setRotating(true);
    try {
      const res = await rotateActivitySyncToken();
      setSyncToken(res.sync_token);
      setShowToken(true);
      onToast("Sync token rotated — update your phone automation");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.detail : "Failed to rotate sync token."
      );
    } finally {
      setRotating(false);
    }
  }

  async function handleTestSync() {
    if (!syncToken) return;
    setError(null);
    setTesting(true);
    try {
      const source = platform === "iphone" ? "apple_health" : "android_sync";
      const res = await sendTestWebhookSync(
        syncToken,
        source,
        getTodayLocalIso()
      );
      await onSynced();
      onToast(
        `Webhook verified! Today's synced steps: ${res.steps.toLocaleString()}`
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.detail : "Test webhook sync failed."
      );
    } finally {
      setTesting(false);
    }
  }

  const maskedToken = syncToken
    ? `${syncToken.slice(0, 6)}••••••••••••••••••••••••••••${syncToken.slice(-4)}`
    : "—";

  return (
    <section
      id="sync"
      className="rounded-2xl border border-[#222228] bg-[#121215] p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-[#22C55E]" />
          <div>
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              24/7 Locked-Pocket Auto-Sync
            </h2>
            <p className="text-[11px] text-[#A1A1AA]">
              Background Apple Health &amp; Android Health Connect webhook
            </p>
          </div>
        </div>
      </div>

      {/* 2-Tab OS Switcher */}
      <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] p-1">
        <button
          type="button"
          onClick={() => setPlatform("iphone")}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
            platform === "iphone"
              ? "bg-[#FF2E4C] text-[#FAFAFA]"
              : "text-[#A1A1AA] hover:text-[#FAFAFA]"
          }`}
        >
          iPhone (Apple Health)
        </button>
        <button
          type="button"
          onClick={() => setPlatform("android")}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
            platform === "android"
              ? "bg-[#FF2E4C] text-[#FAFAFA]"
              : "text-[#A1A1AA] hover:text-[#FAFAFA]"
          }`}
        >
          Android (Health Connect)
        </button>
      </div>

      {/* Webhook Credentials */}
      <div className="mt-4 space-y-3">
        <div>
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Webhook URL (POST)
          </span>
          <div className="flex items-center gap-2 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2">
            <code className="font-metric min-w-0 flex-1 truncate text-[11px] text-[#FAFAFA]">
              {webhookUrl}
            </code>
            <button
              type="button"
              onClick={() => copyToClipboard(webhookUrl, "url")}
              aria-label="Copy webhook URL"
              className="flex shrink-0 items-center gap-1 rounded-lg border border-[#222228] bg-[#121215] px-2.5 py-1.5 text-[10px] font-semibold text-[#FAFAFA] hover:border-[#FF2E4C]/50"
            >
              {copiedField === "url" ? (
                <>
                  <Check className="h-3 w-3 text-[#22C55E]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div>
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
            Header: X-Sync-Token
          </span>
          <div className="flex items-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2">
            {loadingConfig ? (
              <div className="flex flex-1 items-center gap-2 text-xs text-[#A1A1AA]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF2E4C]" />
                <span>Loading token...</span>
              </div>
            ) : (
              <code className="font-metric min-w-0 flex-1 truncate text-[11px] text-[#FAFAFA]">
                {showToken ? syncToken : maskedToken}
              </code>
            )}
            <button
              type="button"
              disabled={!syncToken}
              onClick={() => setShowToken((prev) => !prev)}
              aria-label={showToken ? "Hide sync token" : "Reveal sync token"}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#121215] text-[#A1A1AA] hover:text-[#FAFAFA] disabled:opacity-50"
            >
              {showToken ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              disabled={!syncToken}
              onClick={() => copyToClipboard(syncToken, "token")}
              aria-label="Copy sync token"
              className="flex shrink-0 items-center gap-1 rounded-lg border border-[#222228] bg-[#121215] px-2.5 py-1.5 text-[10px] font-semibold text-[#FAFAFA] hover:border-[#FF2E4C]/50 disabled:opacity-50"
            >
              {copiedField === "token" ? (
                <>
                  <Check className="h-3 w-3 text-[#22C55E]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Actions: Rotate + Test Sync */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={rotating || loadingConfig}
            onClick={handleRotateToken}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] py-2.5 text-[11px] font-semibold text-[#A1A1AA] transition-colors hover:border-[#FF2E4C]/50 hover:text-[#FAFAFA] disabled:opacity-50"
          >
            {rotating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>Rotate Token</span>
          </button>

          <button
            type="button"
            disabled={testing || !syncToken}
            onClick={handleTestSync}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/15 py-2.5 text-[11px] font-bold text-[#22C55E] transition-colors hover:bg-[#22C55E]/25 disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>Test Webhook</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2 text-xs text-[#FAFAFA]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
          <span>{error}</span>
        </div>
      )}

      {/* Visual 3-Block Step Sync Flowchart */}
      <div className="mt-4">
        <StepSyncFlowchart
          platform={platform}
          onPlatformChange={setPlatform}
          webhookUrl={webhookUrl}
          maskedToken={syncToken ? maskedToken : undefined}
        />
      </div>

      {/* Platform Setup Steps */}
      <div className="mt-4 rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
        <p className="mb-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF2E4C]">
          {platform === "iphone"
            ? "Apple Shortcuts → Automation Setup"
            : "Android Health Connect + MacroDroid / HTTP Shortcuts"}
        </p>

        {platform === "iphone" ? (
          <ol className="space-y-2 text-xs leading-relaxed text-[#A1A1AA]">
            <li>
              <span className="font-metric font-bold text-[#FAFAFA]">1. </span>
              Open <strong className="text-[#FAFAFA]">Shortcuts → Automation → +</strong>{" "}
              and pick a trigger (e.g. Time of Day or When Charger Connected).
            </li>
            <li>
              <span className="font-metric font-bold text-[#FAFAFA]">2. </span>
              Add <strong className="text-[#FAFAFA]">Find Health Samples</strong>{" "}
              (Type: Steps, Start Date: Today) →{" "}
              <strong className="text-[#FAFAFA]">Calculate Statistics: Sum</strong>.
            </li>
            <li>
              <span className="font-metric font-bold text-[#FAFAFA]">3. </span>
              Add <strong className="text-[#FAFAFA]">Get Contents of URL</strong>{" "}
              (Method: <code className="text-[#FAFAFA]">POST</code>, Header:{" "}
              <code className="text-[#FAFAFA]">X-Sync-Token</code>, JSON body:{" "}
              <code className="text-[#FAFAFA]">
                {`{"steps": <Sum>, "source": "apple_health"}`}
              </code>
              ).
            </li>
            <li>
              <span className="font-metric font-bold text-[#FAFAFA]">4. </span>
              Set automation to{" "}
              <strong className="text-[#FAFAFA]">Run Immediately</strong> so
              locked-pocket steps sync automatically.
            </li>
          </ol>
        ) : (
          <ol className="space-y-2 text-xs leading-relaxed text-[#A1A1AA]">
            <li>
              <span className="font-metric font-bold text-[#FAFAFA]">1. </span>
              Ensure <strong className="text-[#FAFAFA]">Health Connect</strong>{" "}
              (built into Android 14+ / Play Store) is receiving daily steps from
              Google Fit or Samsung Health.
            </li>
            <li>
              <span className="font-metric font-bold text-[#FAFAFA]">2. </span>
              In <strong className="text-[#FAFAFA]">MacroDroid</strong> or{" "}
              <strong className="text-[#FAFAFA]">HTTP Shortcuts</strong>, read
              Today&apos;s Daily Steps from Health Connect / Google Fit.
            </li>
            <li>
              <span className="font-metric font-bold text-[#FAFAFA]">3. </span>
              Configure an HTTP <code className="text-[#FAFAFA]">POST</code> to
              the Webhook URL with header{" "}
              <code className="text-[#FAFAFA]">X-Sync-Token</code> and JSON body{" "}
              <code className="text-[#FAFAFA]">
                {`{"steps": <steps>, "source": "android_sync"}`}
              </code>
              .
            </li>
            <li>
              <span className="font-metric font-bold text-[#FAFAFA]">4. </span>
              Run on a recurring interval (e.g. every 2h or when charging) —
              VANTYX keeps the highest daily total automatically.
            </li>
          </ol>
        )}
      </div>
    </section>
  );
}
