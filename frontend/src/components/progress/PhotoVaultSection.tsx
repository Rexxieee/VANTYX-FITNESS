"use client";

/* eslint-disable @next/next/no-img-element */

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Camera,
  Loader2,
  Lock,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { ApiError, deleteProgressPhoto, uploadProgressPhoto } from "@/lib/api";
import type { PoseTag, ProgressPhoto } from "@/lib/types";
import { formatShortDate } from "@/lib/workoutUtils";
import { PhotoCompareSlider } from "@/components/progress/PhotoCompareSlider";

interface PhotoVaultSectionProps {
  photos: ProgressPhoto[];
  poseFilter: "all" | PoseTag;
  latestWeightKg: number | null;
  onChangePoseFilter: (pose: "all" | PoseTag) => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string) => void;
}

const POSE_FILTERS: { value: "all" | PoseTag; label: string }[] = [
  { value: "all", label: "All" },
  { value: "front", label: "Front" },
  { value: "side", label: "Side" },
  { value: "back", label: "Back" },
  { value: "other", label: "Other" },
];

const POSE_OPTIONS: PoseTag[] = ["front", "side", "back", "other"];

function getTodayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function PhotoVaultSection({
  photos,
  poseFilter,
  latestWeightKg,
  onChangePoseFilter,
  onRefresh,
  onToast,
}: PhotoVaultSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [poseTag, setPoseTag] = useState<PoseTag>("front");
  const [photoDate, setPhotoDate] = useState<string>(getTodayLocalIso);
  const [weightSnapshot, setWeightSnapshot] = useState<string>(
    latestWeightKg != null ? String(latestWeightKg) : ""
  );
  const [notes, setNotes] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<ProgressPhoto | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function resetUploadModal() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setNotes("");
    setUploadError(null);
    setPhotoDate(getTodayLocalIso());
    setWeightSnapshot(latestWeightKg != null ? String(latestWeightKg) : "");
    if (fileInputRef.current) fileInputRef.current.value = "";
    setShowUploadModal(false);
  }

  async function handleUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setUploadError(null);

    if (!selectedFile) {
      setUploadError("Choose a physique photo first.");
      return;
    }

    const formData = new FormData();
    formData.append("photo", selectedFile);
    formData.append("pose_tag", poseTag);
    formData.append("photo_date", photoDate);
    if (weightSnapshot.trim()) {
      const parsedW = Number(weightSnapshot);
      if (!Number.isFinite(parsedW) || parsedW <= 0) {
        setUploadError("Weight snapshot must be a positive number.");
        return;
      }
      formData.append("weight_kg_snapshot", String(parsedW));
    }
    if (notes.trim()) {
      formData.append("notes", notes.trim());
    }

    setUploading(true);
    try {
      await uploadProgressPhoto(formData);
      resetUploadModal();
      await onRefresh();
      onToast("Progress photo saved to private vault");
    } catch (err) {
      if (err instanceof ApiError) {
        setUploadError(err.detail);
      } else {
        setUploadError("Failed to upload photo. Please try again.");
      }
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(photoId: string) {
    setDeletingId(photoId);
    try {
      await deleteProgressPhoto(photoId);
      if (lightboxPhoto?.id === photoId) setLightboxPhoto(null);
      await onRefresh();
      onToast("Progress photo deleted");
    } catch (err) {
      onToast(
        err instanceof ApiError ? err.detail : "Failed to delete photo."
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Pose Filter Bar & Upload Button */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#22C55E]" />
            <div>
              <h2 className="text-sm font-bold text-[#FAFAFA]">
                Private Photo Vault
              </h2>
              <p className="text-[10px] text-[#A1A1AA]">
                Owner-only bucket · time-limited signed URLs
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setWeightSnapshot(
                latestWeightKg != null ? String(latestWeightKg) : ""
              );
              setShowUploadModal(true);
            }}
            className="flex shrink-0 items-center gap-1 rounded-xl bg-[#FF2E4C] px-3 py-2 text-xs font-bold uppercase tracking-wider text-[#FAFAFA] transition-colors hover:bg-[#E11D48]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.75} />
            <span>Add Photo</span>
          </button>
        </div>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {POSE_FILTERS.map((pose) => {
            const active = poseFilter === pose.value;
            return (
              <button
                key={pose.value}
                type="button"
                onClick={() => onChangePoseFilter(pose.value)}
                className={`shrink-0 rounded-lg border px-3 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                    : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                }`}
              >
                {pose.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive Before / After Comparison Slider */}
      <PhotoCompareSlider photos={photos} />

      {/* 2-Column Private Thumbnail Grid */}
      <section className="rounded-2xl border border-[#222228] bg-[#121215] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1AA]">
            Check-In Gallery
          </h3>
          <span className="font-metric text-[11px] text-[#A1A1AA]">
            {photos.length} {photos.length === 1 ? "photo" : "photos"}
          </span>
        </div>

        {photos.length === 0 ? (
          <div className="rounded-xl border border-[#222228] bg-[#18181C] px-4 py-8 text-center">
            <Camera className="mx-auto h-6 w-6 text-[#A1A1AA]" />
            <p className="mt-2 text-xs text-[#A1A1AA]">
              No progress photos in this pose yet. Upload at least 2 photos to
              unlock the Before / After comparison slider.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {photos.map((photo) => {
              const isDeleting = deletingId === photo.id;
              return (
                <div
                  key={photo.id}
                  className="overflow-hidden rounded-xl border border-[#222228] bg-[#18181C]"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxPhoto(photo)}
                    className="relative block aspect-[3/4] w-full overflow-hidden bg-[#09090B]"
                  >
                    {photo.photo_url ? (
                      <img
                        src={photo.photo_url}
                        alt={`${photo.pose_tag} progress on ${photo.photo_date}`}
                        className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-[#A1A1AA]">
                        Unavailable
                      </div>
                    )}
                    <span className="absolute left-2 top-2 rounded-md border border-[#222228] bg-[#09090B]/85 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#FAFAFA]">
                      {photo.pose_tag}
                    </span>
                  </button>

                  <div className="flex items-center justify-between gap-1 px-2.5 py-2">
                    <div className="min-w-0">
                      <p className="font-metric truncate text-[11px] font-bold text-[#FAFAFA]">
                        {formatShortDate(photo.photo_date)}
                      </p>
                      <p className="font-metric text-[10px] text-[#A1A1AA]">
                        {photo.weight_kg_snapshot != null
                          ? `${photo.weight_kg_snapshot} kg`
                          : "—"}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleDelete(photo.id)}
                      aria-label={`Delete photo from ${photo.photo_date}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#222228] bg-[#121215] text-[#A1A1AA] hover:border-[#FF2E4C]/50 hover:text-[#FF2E4C] disabled:opacity-50"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Upload Photo Modal */}
      {showUploadModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-photo-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-4 backdrop-blur-sm sm:items-center"
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#222228] bg-[#121215] p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3
                id="upload-photo-title"
                className="text-base font-bold text-[#FAFAFA]"
              >
                Add Progress Photo
              </h3>
              <button
                type="button"
                onClick={resetUploadModal}
                aria-label="Close upload modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpload} className="mt-4 space-y-3.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              {previewUrl ? (
                <div className="relative overflow-hidden rounded-xl border border-[#222228] bg-[#09090B]">
                  <img
                    src={previewUrl}
                    alt="Selected progress preview"
                    className="h-52 w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-2 right-2 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-[#FAFAFA]"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#222228] bg-[#18181C] py-8 text-xs font-semibold text-[#FAFAFA] hover:border-[#FF2E4C]/60"
                >
                  <Camera className="h-6 w-6 text-[#FF2E4C]" />
                  <span>Select Physique Photo (Max 10 MB)</span>
                </button>
              )}

              <div>
                <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]">
                  Pose Tag
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {POSE_OPTIONS.map((tag) => {
                    const selected = poseTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setPoseTag(tag)}
                        className={`rounded-xl border py-2 text-xs font-semibold uppercase tracking-wider transition-colors ${
                          selected
                            ? "border-[#FF2E4C] bg-[#FF2E4C]/[0.14] text-[#FAFAFA]"
                            : "border-[#222228] bg-[#18181C] text-[#A1A1AA] hover:text-[#FAFAFA]"
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="photo_date"
                    className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
                  >
                    Date
                  </label>
                  <input
                    id="photo_date"
                    type="date"
                    max={getTodayLocalIso()}
                    value={photoDate}
                    onChange={(e) => setPhotoDate(e.target.value)}
                    className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs text-[#FAFAFA] focus:border-[#FF2E4C] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="weight_snapshot"
                    className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
                  >
                    Weight (kg)
                  </label>
                  <input
                    id="weight_snapshot"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="20"
                    max="350"
                    value={weightSnapshot}
                    onChange={(e) => setWeightSnapshot(e.target.value)}
                    placeholder="Auto-fills"
                    className="font-metric w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="photo_notes"
                  className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-[#A1A1AA]"
                >
                  Notes (Optional)
                </label>
                <input
                  id="photo_notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Fasted morning lighting, end of week 4"
                  className="w-full rounded-xl border border-[#222228] bg-[#18181C] px-3 py-2 text-xs text-[#FAFAFA] placeholder:text-[#A1A1AA]/40 focus:border-[#FF2E4C] focus:outline-none"
                />
              </div>

              {uploadError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#FF2E4C]/40 bg-[#FF2E4C]/10 px-3 py-2 text-xs text-[#FAFAFA]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2E4C]" />
                  <span>{uploadError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={uploading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2E4C] py-3 text-xs font-bold uppercase tracking-[0.14em] text-[#FAFAFA] hover:bg-[#E11D48] disabled:opacity-60"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>UPLOADING...</span>
                  </>
                ) : (
                  <span>UPLOAD PHOTO</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Viewer */}
      {lightboxPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[#222228] bg-[#121215]"
          >
            <div className="flex items-center justify-between border-b border-[#222228] px-4 py-3">
              <div>
                <p className="font-metric text-xs font-bold text-[#FAFAFA]">
                  {formatShortDate(lightboxPhoto.photo_date)} ·{" "}
                  <span className="uppercase text-[#FF2E4C]">
                    {lightboxPhoto.pose_tag}
                  </span>
                </p>
                {lightboxPhoto.weight_kg_snapshot != null && (
                  <p className="font-metric text-[11px] text-[#A1A1AA]">
                    {lightboxPhoto.weight_kg_snapshot} kg snapshot
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Close lightbox"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222228] bg-[#18181C] text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {lightboxPhoto.photo_url && (
              <img
                src={lightboxPhoto.photo_url}
                alt={`${lightboxPhoto.pose_tag} check-in`}
                className="max-h-[70dvh] w-full bg-[#09090B] object-contain"
              />
            )}

            {lightboxPhoto.notes && (
              <p className="border-t border-[#222228] px-4 py-3 text-xs text-[#A1A1AA]">
                {lightboxPhoto.notes}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
