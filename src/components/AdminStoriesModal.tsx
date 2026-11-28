import { useCallback, useEffect, useState } from "react";
import type { RankedComboItem } from "./TrendingShelf";

interface AdminStoryRow {
  id: string;
  trend_ids: string[];
  time_window: string;
  story_json: {
    hook: string;
    headline: string;
    title?: string;
  };
  source: "curated" | "ai" | "template";
  status: "auto" | "approved" | "featured" | "rejected";
  share_count: number;
  created_at?: string;
}

interface AdminStoriesModalProps {
  open: boolean;
  onClose: () => void;
  adminToken: string;
}

export function AdminStoriesModal({
  open,
  onClose,
  adminToken,
}: AdminStoriesModalProps) {
  const [tab, setTab] = useState<"stories" | "rising">("stories");
  const [stories, setStories] = useState<AdminStoryRow[]>([]);
  const [combos, setCombos] = useState<RankedComboItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadStories = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/stories?admin=1&sort=trending", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        setError(`Failed to load stories (${res.status})`);
        return;
      }
      const data = (await res.json()) as {
        stories?: AdminStoryRow[];
        combos?: RankedComboItem[];
      };
      setStories(Array.isArray(data.stories) ? data.stories : []);
      setCombos(Array.isArray(data.combos) ? data.combos : []);
    } catch {
      setError("Network error while loading stories.");
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    if (open) void loadStories();
  }, [open, loadStories]);

  const handleSetStatus = async (
    id: string,
    status: "approved" | "featured" | "rejected"
  ) => {
    setUpdatingId(id);
    try {
      const res = await fetch("/api/stories", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ id, status }),
      });
      if (res.ok) {
        setStories((prev) =>
          prev.map((row) => (row.id === id ? { ...row, status } : row))
        );
      }
    } finally {
      setUpdatingId(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label="Admin story curation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-[#0F172A] rounded-2xl border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-[#0B1221]">
          <div>
            <h3 className="text-base font-bold text-slate-50">
              Admin Story Curation
            </h3>
            <p className="text-xs text-slate-400">
              AI stories &amp; rising combinations · 1-click Feature or Reject
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex p-0.5 rounded-lg bg-[#070C18] border border-slate-800">
              <button
                type="button"
                onClick={() => setTab("stories")}
                className={
                  tab === "stories"
                    ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-800 text-white cursor-pointer"
                    : "px-2.5 py-1 rounded-md text-[11px] text-slate-400 cursor-pointer"
                }
              >
                Stories ({stories.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("rising")}
                className={
                  tab === "rising"
                    ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-800 text-white cursor-pointer"
                    : "px-2.5 py-1 rounded-md text-[11px] text-slate-400 cursor-pointer"
                }
              >
                Rising ({combos.length})
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="ui-btn px-2.5 py-1 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto custom-scroll space-y-2.5">
          {loading && (
            <p className="text-xs text-slate-400 py-4 text-center">
              Loading…
            </p>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-300 text-xs">
              {error}
            </div>
          )}

          {tab === "stories" ? (
            <>
              {!loading && !error && stories.length === 0 && (
                <p className="text-xs text-slate-400 py-6 text-center">
                  No cached AI stories yet.
                </p>
              )}
              {stories.map((row) => (
                <div
                  key={row.id}
                  className="p-3 rounded-xl bg-[#080E1E] border border-slate-800 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-100 leading-snug">
                        {row.story_json.hook}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {row.story_json.headline}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono-num px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 shrink-0">
                      {row.share_count} shares · {row.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
                    <span className="text-[10px] font-mono-num text-slate-500">
                      {row.trend_ids.join(" + ")} · {row.time_window}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={updatingId === row.id}
                        onClick={() => void handleSetStatus(row.id, "approved")}
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 hover:bg-emerald-500/25 cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === row.id}
                        onClick={() => void handleSetStatus(row.id, "featured")}
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-400/30 hover:bg-sky-500/25 cursor-pointer"
                      >
                        Feature
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === row.id}
                        onClick={() => void handleSetStatus(row.id, "rejected")}
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-rose-500/10 text-rose-300 border border-rose-400/20 hover:bg-rose-500/20 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              {!loading && combos.length === 0 && (
                <p className="text-xs text-slate-400 py-6 text-center">
                  No recorded combinations yet.
                </p>
              )}
              {combos.map((c) => (
                <div
                  key={c.combo_key}
                  className="p-3 rounded-xl bg-[#080E1E] border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono-num font-semibold text-slate-100 truncate">
                      {c.trend_ids.join(" + ")}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono-num">
                      {c.time_window} · {c.y_mode} · {c.view_count} views ·{" "}
                      {c.share_count} shares · score {c.trendingScore}
                    </div>
                  </div>
                  {c.story_id && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={updatingId === c.story_id}
                        onClick={() =>
                          void handleSetStatus(c.story_id!, "featured")
                        }
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-400/30 cursor-pointer"
                      >
                        Feature
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === c.story_id}
                        onClick={() =>
                          void handleSetStatus(c.story_id!, "rejected")
                        }
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-rose-500/10 text-rose-300 border border-rose-400/20 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
