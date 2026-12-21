"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  Check,
  Footprints,
  Loader2,
  MapPin,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { ApiError, logActivity } from "@/lib/api";
import { getTodayLocalIso } from "@/lib/reminders";
import { formatDurationClock } from "@/lib/workoutUtils";

interface LiveMotionTrackerProps {
  weightKg: number;
  heightCm: number;
  onSaved: () => Promise<void>;
  onToast: (message: string) => void;
}

interface GpsPoint {
  lat: number;
  lon: number;
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

const STEP_THRESHOLD_MS2 = 1.35;
const STEP_COOLDOWN_MS = 330;
const EMA_ALPHA = 0.15;

function haversineMeters(a: GpsPoint, b: GpsPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * r * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function LiveMotionTracker({
  weightKg,
  heightCm,
  onSaved,
  onToast,
}: LiveMotionTrackerProps) {
  const [trackingState, setTrackingState] = useState<
    "idle" | "active" | "paused"
  >("idle");
  const [useGps, setUseGps] = useState(true);
  const [sessionSteps, setSessionSteps] = useState(0);
  const [gpsDistanceKm, setGpsDistanceKm] = useState(0);
  const [gpsStatus, setGpsStatus] = useState<string>("Stride fallback ready");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Refs for sensor listeners
  const gravityBaselineRef = useRef<number | null>(null);
  const lastStepTsRef = useRef<number>(0);
  const wasAboveThresholdRef = useRef<boolean>(false);

  const lastGpsPointRef = useRef<GpsPoint | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const motionListenerRef = useRef<((event: DeviceMotionEvent) => void) | null>(
    null
  );
  const isTrackingRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const activeStartedAtRef = useRef<number | null>(null);
  const accumulatedElapsedSecRef = useRef<number>(0);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (mountedRef.current) {
      setWakeLockActive(false);
    }
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // Ignore release errors
      }
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock) return;
      const sentinel = await nav.wakeLock.request("screen");
      // Guard against pause/discard/unmount occurring while the request was pending.
      if (!mountedRef.current || !isTrackingRef.current) {
        try {
          await sentinel.release();
        } catch {
          // Ignore release errors
        }
        return;
      }
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
    } catch {
      if (mountedRef.current) {
        setWakeLockActive(false);
      }
    }
  }, []);

  const detachSensors = useCallback(() => {
    if (motionListenerRef.current && typeof window !== "undefined") {
      window.removeEventListener("devicemotion", motionListenerRef.current);
      motionListenerRef.current = null;
    }
    if (
      watchIdRef.current !== null &&
      typeof navigator !== "undefined" &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    lastGpsPointRef.current = null;
    gravityBaselineRef.current = null;
    wasAboveThresholdRef.current = false;
  }, []);

  const attachSensors = useCallback(
    (enableGps: boolean) => {
      detachSensors();

      const handleMotion = (event: DeviceMotionEvent) => {
        const acc = event.accelerationIncludingGravity ?? event.acceleration;
        if (!acc || acc.x == null || acc.y == null || acc.z == null) return;

        const mag = Math.sqrt(acc.x * acc.x + acc.y * acc.y + acc.z * acc.z);
        if (!Number.isFinite(mag)) return;

        if (gravityBaselineRef.current === null) {
          gravityBaselineRef.current = mag;
          return;
        }

        gravityBaselineRef.current =
          gravityBaselineRef.current * (1 - EMA_ALPHA) + mag * EMA_ALPHA;
        const delta = Math.abs(mag - gravityBaselineRef.current);

        if (delta >= STEP_THRESHOLD_MS2) {
          const now = Date.now();
          if (
            !wasAboveThresholdRef.current &&
            now - lastStepTsRef.current >= STEP_COOLDOWN_MS
          ) {
            lastStepTsRef.current = now;
            setSessionSteps((s) => s + 1);
          }
          wasAboveThresholdRef.current = true;
        } else if (delta < STEP_THRESHOLD_MS2 * 0.55) {
          wasAboveThresholdRef.current = false;
        }
      };

      motionListenerRef.current = handleMotion;
      window.addEventListener("devicemotion", handleMotion);

      if (enableGps && typeof navigator !== "undefined" && navigator.geolocation) {
        setGpsStatus("Acquiring GPS lock...");
        watchIdRef.current = navigator.geolocation.watchPosition(
          (pos) => {
            const { latitude, longitude, accuracy } = pos.coords;
            if (accuracy > 30) {
              setGpsStatus(`Low GPS accuracy (${Math.round(accuracy)}m) · stride active`);
              return;
            }
            const nextPoint: GpsPoint = { lat: latitude, lon: longitude };
            if (!lastGpsPointRef.current) {
              lastGpsPointRef.current = nextPoint;
              setGpsStatus(`GPS locked (±${Math.round(accuracy)}m)`);
              return;
            }
            const meters = haversineMeters(lastGpsPointRef.current, nextPoint);
            if (meters >= 3 && meters <= 150) {
              lastGpsPointRef.current = nextPoint;
              setGpsDistanceKm((prev) => Math.round((prev + meters / 1000) * 1000) / 1000);
            }
            setGpsStatus(`GPS active (±${Math.round(accuracy)}m)`);
          },
          () => {
            setGpsStatus("GPS unavailable indoors · using stride estimate");
          },
          {
            enableHighAccuracy: true,
            maximumAge: 5000,
            timeout: 10000,
          }
        );
      } else {
        setGpsStatus("Indoor stride distance");
      }
    },
    [detachSensors]
  );

  // Wall-clock anchored elapsed timer while actively tracking (prevents background drift)
  useEffect(() => {
    if (trackingState !== "active") return;
    const syncElapsed = () => {
      if (activeStartedAtRef.current !== null) {
        const delta = Math.max(
          0,
          Math.floor((Date.now() - activeStartedAtRef.current) / 1000)
        );
        setElapsedSec(accumulatedElapsedSecRef.current + delta);
      }
    };
    syncElapsed();
    const interval = setInterval(syncElapsed, 500);
    return () => clearInterval(interval);
  }, [trackingState]);

  // Re-acquire wake lock if tab becomes visible again while tracking
  useEffect(() => {
    if (trackingState !== "active") return;
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void acquireWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [trackingState, acquireWakeLock]);

  // Cleanup on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      isTrackingRef.current = false;
      detachSensors();
      void releaseWakeLock();
    };
  }, [detachSensors, releaseWakeLock]);

  async function handleStartTracking() {
    setError(null);

    if (typeof window === "undefined" || typeof DeviceMotionEvent === "undefined") {
      setError(
        "Motion sensors are unavailable on this browser. Use Manual Entry or Background Auto-Sync below."
      );
      return;
    }

    const motionPermissionFn = (
      DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<string>;
      }
    ).requestPermission;

    if (typeof motionPermissionFn === "function") {
      try {
        const perm = await motionPermissionFn();
        if (perm !== "granted") {
          setError(
            "Motion permission denied. On iPhone Safari, allow Motion & Orientation Access or use Background Sync below."
          );
          return;
        }
      } catch {
        setError(
          "Could not request iOS Motion permission. Ensure you are running over HTTPS."
        );
        return;
      }
    }

    isTrackingRef.current = true;
    activeStartedAtRef.current = Date.now();
    attachSensors(useGps);
    setTrackingState("active");
    await acquireWakeLock();
  }

  async function handlePause() {
    if (activeStartedAtRef.current !== null) {
      const delta = Math.max(
        0,
        Math.floor((Date.now() - activeStartedAtRef.current) / 1000)
      );
      accumulatedElapsedSecRef.current += delta;
      activeStartedAtRef.current = null;
      setElapsedSec(accumulatedElapsedSecRef.current);
    }
    isTrackingRef.current = false;
    detachSensors();
    await releaseWakeLock();
    setTrackingState("paused");
  }

  async function handleResume() {
    await handleStartTracking();
  }

  async function handleDiscard() {
    isTrackingRef.current = false;
    activeStartedAtRef.current = null;
    accumulatedElapsedSecRef.current = 0;
    detachSensors();
    await releaseWakeLock();
    setTrackingState("idle");
    setSessionSteps(0);
    setGpsDistanceKm(0);
    setElapsedSec(0);
    setGpsStatus("Stride fallback ready");
    setError(null);
  }

  const strideKmPerStep = (heightCm * 0.415) / 100000.0;
  const strideDistanceKm = sessionSteps * strideKmPerStep;
  const usingGpsMetric = useGps && gpsDistanceKm > 0.01;
  const displayDistanceKm = Math.round(
    (usingGpsMetric ? gpsDistanceKm : strideDistanceKm) * 100
  ) / 100;
  const displayActiveKcal = Math.max(
    0,
    Math.round(sessionSteps * 0.04 * (weightKg / 70.0))
  );

  async function handleSaveToToday() {
    if (sessionSteps <= 0 && displayDistanceKm <= 0) {
      setError("Take a few steps before saving this session.");
      return;
    }

    setError(null);
    setSaving(true);
    const totalElapsedSec =
      activeStartedAtRef.current !== null
        ? accumulatedElapsedSecRef.current +
          Math.max(0, Math.floor((Date.now() - activeStartedAtRef.current) / 1000))
        : accumulatedElapsedSecRef.current;
    isTrackingRef.current = false;
    activeStartedAtRef.current = null;
    detachSensors();
    await releaseWakeLock();

    const stepsToSave = sessionSteps;
    const clampedMinutes =
      totalElapsedSec >= 30
        ? Math.min(1440, Math.max(1, Math.round(totalElapsedSec / 60)))
        : 0;

    try {
      await logActivity({
        steps: stepsToSave,
        distance_km: displayDistanceKm,
        active_kcal: displayActiveKcal,
        active_minutes: clampedMinutes,
        mode: "add",
        source: "live_sensor",
        activity_date: getTodayLocalIso(),
      });
    } catch (err) {
      accumulatedElapsedSecRef.current = totalElapsedSec;
      setElapsedSec(totalElapsedSec);
      setError(
        err instanceof ApiError ? err.detail : "Failed to save live session."
      );
      setTrackingState("paused");
      setSaving(false);
      return;
    }

    // Reset session immediately after POST succeeds so a refresh error can never double-log steps.
    accumulatedElapsedSecRef.current = 0;
    setTrackingState("idle");
    setSessionSteps(0);
    setGpsDistanceKm(0);
    setElapsedSec(0);
    setGpsStatus("Stride fallback ready");
    onToast(`Added +${stepsToSave.toLocaleString()} steps to Today`);

    try {
      await onSaved();
    } catch {
      // Activity is already saved; summary will refresh on next reload.
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="relative overflow-hidden rounded-2xl border border-[#222228] bg-[#121215] p-5">
      <div
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1 bg-[#FF2E4C]"
      />

      <div className="pl-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#FF2E4C]" />
            <h2 className="text-sm font-bold text-[#FAFAFA]">
              Live Motion &amp; GPS Tracker
            </h2>
          </div>

          {trackingState === "active" ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#FF2E4C]/40 bg-[#FF2E4C]/[0.14] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF2E4C]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FF2E4C]" />
              TRACKING LIVE
            </span>
          ) : trackingState === "paused" ? (
            <span className="rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#F59E0B]">
              PAUSED
            </span>
          ) : (
            <span className="rounded-lg border border-[#222228] bg-[#18181C] px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              iOS + ANDROID
            </span>
          )}
        </div>

        {/* Live JetBrains Mono HUD */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Session Steps
            </p>
            <p className="font-metric mt-1 flex items-baseline gap-1.5 text-3xl font-bold text-[#FAFAFA]">
              <Footprints className="h-4 w-4 shrink-0 text-[#FF2E4C]" />
              {sessionSteps.toLocaleString()}
            </p>
          </div>

          <div className="rounded-xl border border-[#222228] bg-[#18181C] p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Distance ({usingGpsMetric ? "GPS" : "Stride"})
            </p>
            <p className="font-metric mt-1 text-3xl font-bold text-[#FAFAFA]">
              {displayDistanceKm.toFixed(2)}
              <span className="ml-1 text-xs font-normal text-[#A1A1AA]">
                km
              </span>
            </p>
          </div>

          <div className="rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Elapsed
            </p>
            <p className="font-metric mt-0.5 text-base font-bold text-[#FAFAFA]">
              {formatDurationClock(elapsedSec)}
            </p>
          </div>

          <div className="rounded-xl border border-[#222228] bg-[#18181C] px-3.5 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
              Active Burn
            </p>
            <p className="font-metric mt-0.5 text-base font-bold text-[#22C55E]">
              {displayActiveKcal}{" "}
              <span className="text-[11px] font-normal text-[#A1A1AA]">
                kcal
              </span>
            </p>
          </div>
        </div>

        {/* GPS & Wake Lock Status Row */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF2E4C]" />
            <span className="truncate text-[11px] text-[#A1A1AA]">
              {trackingState === "active"
                ? `${gpsStatus}${wakeLockActive ? " · Wake Lock" : ""}`
                : "GPS Distance (outdoor runs/walks)"}
            </span>
          </div>

          <button
            type="button"
            disabled={trackingState === "active"}
            onClick={() => setUseGps((prev) => !prev)}
            className={`shrink-0 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-bold uppercase transition-colors disabled:opacity-60 ${
              useGps
                ? "border-[#22C55E]/40 bg-[#22C55E]/15 text-[#22C55E]"
                : "border-[#222228] bg-[#121215] text-[#A1A1AA]"
            }`}
          >
            GPS {useGps ? "ON" : "OFF"}
          </button>
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-[#A1A1AA]">
          Keep VANTYX open on screen for live tracking — or enable{" "}
          <span className="font-semibold text-[#FAFAFA]">
            24/7 Background Sync
          </span>{" "}
          below to count steps while locked in your pocket.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2.5 text-xs text-[#FAFAFA]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
            <span>{error}</span>
          </div>
        )}

        {/* Controls */}
        {trackingState === "idle" && sessionSteps === 0 ? (
          <button
            type="button"
            onClick={handleStartTracking}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] px-4 py-3.5 text-xs font-bold uppercase tracking-[0.16em] text-[#FAFAFA] transition-colors hover:bg-[#E11D48] active:scale-[0.99]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>START TRACKING</span>
          </button>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-2">
            {trackingState === "active" ? (
              <button
                type="button"
                onClick={handlePause}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] py-3 text-xs font-semibold uppercase tracking-wider text-[#FAFAFA] hover:border-[#F59E0B]/60"
              >
                <Pause className="h-3.5 w-3.5 text-[#F59E0B]" />
                <span>Pause</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleResume}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] py-3 text-xs font-semibold uppercase tracking-wider text-[#FAFAFA] hover:border-[#22C55E]/60"
              >
                <Play className="h-3.5 w-3.5 text-[#22C55E]" />
                <span>Resume</span>
              </button>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handleSaveToToday}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FF2E4C] py-3 text-xs font-bold uppercase tracking-wider text-[#FAFAFA] hover:bg-[#E11D48] disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={2.75} />
                  <span>Save</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={handleDiscard}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[#222228] bg-[#18181C] py-3 text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C] disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Discard</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
