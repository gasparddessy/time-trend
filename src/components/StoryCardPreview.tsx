import { useEffect, useState } from "react";
import type { ShareFormat, SharePlatform, Story, Trend } from "../types/trend";
import {
  renderStoryCardBlob,
  SHARE_FORMAT_SPECS,
} from "../utils/storyCardRenderer";

interface StoryCardPreviewProps {
  story: Story;
  trends: Trend[];
  format: ShareFormat;
  platform?: SharePlatform;
  className?: string;
  onRendered?: (blob: Blob, url: string) => void;
}

export function StoryCardPreview({
  story,
  trends,
  format,
  platform = "x",
  className = "",
  onRendered,
}: StoryCardPreviewProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objUrl: string | null = null;
    setRendering(true);
    setError(null);

    renderStoryCardBlob({ story, trends, format, platform })
      .then((blob) => {
        if (cancelled) return;
        objUrl = URL.createObjectURL(blob);
        setPreviewUrl(objUrl);
        onRendered?.(blob, objUrl);
      })
      .catch(() => {
        if (!cancelled) setError("Could not render card preview.");
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [story, trends, format, platform]);

  const spec = SHARE_FORMAT_SPECS[format];

  return (
    <div
      className={`rounded-xl border border-slate-800 bg-[#070C18] p-2.5 flex items-center justify-center ${className}`}
    >
      {rendering && !previewUrl && (
        <div className="flex items-center gap-2 text-xs text-slate-400 py-16">
          <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-700 border-t-sky-400 animate-spin" />
          <span>Rendering {spec.shortLabel} card…</span>
        </div>
      )}
      {error && <p className="text-xs text-rose-400 py-12">{error}</p>}
      {previewUrl && (
        <img
          src={previewUrl}
          alt={`Humanity Curve ${spec.label} card`}
          className={
            format === "story"
              ? "max-h-[420px] w-auto rounded-lg shadow-xl border border-slate-800"
              : format === "portrait"
                ? "max-h-[400px] w-auto rounded-lg shadow-xl border border-slate-800"
                : format === "square"
                  ? "max-h-[360px] w-auto rounded-lg shadow-xl border border-slate-800"
                  : "w-full h-auto rounded-lg shadow-xl border border-slate-800"
          }
        />
      )}
    </div>
  );
}
