import { useCallback, useEffect, useState } from "react";
import type { RankedItem } from "../utils/cardMetrics";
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

function MiniSparkline({ values }: { values: number[] }) {
  const w = 64;
  const h = 20;
  const max = Math.max(1, ...values);
  const pts = values
    .map((v, i) => {
      const x = values.length <= 1 ? w / 2 : (i / (values.length - 1)) * w;
      const y = h - 2 - (v / max) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      <polyline
        fill="none"
        stroke="#38BDF8"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function AdminStoriesModal({
  open,
  onClose,
  adminToken,
}: AdminStoriesModalProps) {
  const [tab, setTab] = useState<"performance" | "stories" | "rising">("performance");
  const [perfType, setPerfType] = useState<"card" | "dataset">("card");
  const [rankings, setRankings] = useState<RankedItem[]>([]);
  const [takesCount, setTakesCount] = useState<number>(0);
  const [stories, setStories] = useState<AdminStoryRow[]>([]);
  const [combos, setCombos] = useState<RankedComboItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    setError(null);
    try {
      const [storiesRes, rankRes, takesRes] = await Promise.all([
        fetch("/api/stories?admin=1&sort=trending", {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
        fetch(`/api/rankings?type=${perfType}&includeHidden=1`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
        fetch("/api/takes?admin=1", {
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
      ]);
      if (!storiesRes.ok) {
        setError(`Failed to load admin data (${storiesRes.status})`);
        return;
      }
      const data = (await storiesRes.json()) as {
        stories?: AdminStoryRow[];
        combos?: RankedComboItem[];
      };
      setStories(Array.isArray(data.stories) ? data.stories : []);
      setCombos(Array.isArray(data.combos) ? data.combos : []);

      if (rankRes.ok) {
        const rankData = (await rankRes.json()) as { rankings?: RankedItem[] };
        setRankings(Array.isArray(rankData.rankings) ? rankData.rankings : []);
      }
      if (takesRes.ok) {
        const takesData = (await takesRes.json()) as { takes?: unknown[] };
        setTakesCount(Array.isArray(takesData.takes) ? takesData.takes.length : 0);
      }
    } catch {
      setError("Network error while loading admin data.");
    } finally {
      setLoading(false);
    }
  }, [adminToken, perfType]);

  useEffect(() => {
    if (open) void loadAll();
  }, [open, loadAll]);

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

  const handleUpdateEditorial = async (
    item: RankedItem,
    patch: Partial<{ pinned: boolean; hidden: boolean; editorialRank: number }>
  ) => {
    setUpdatingId(item.id);
    const next = {
      type: perfType,
      entityId: item.id,
      editorialRank: patch.editorialRank ?? item.editorialRank,
      pinned: patch.pinned ?? item.pinned,
      hidden: patch.hidden ?? item.hidden,
    };
    try {
      const res = await fetch("/api/rankings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(next),
      });
      if (res.ok) {
        await loadAll();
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
      aria-label="Admin curation and performance"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-[#0F172A] rounded-2xl border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#0B1221]">
          <div>
            <h3 className="text-base font-bold text-slate-50">
              Admin Performance &amp; Curation
            </h3>
            <p className="text-xs text-slate-400">
              14-day engagement ranking, Pin / Rank / Hide controls &amp; AI stories
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex p-0.5 rounded-lg bg-[#070C18] border border-slate-800">
              <button
                type="button"
                onClick={() => setTab("performance")}
                className={
                  tab === "performance"
                    ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-800 text-white cursor-pointer"
                    : "px-2.5 py-1 rounded-md text-[11px] text-slate-400 cursor-pointer"
                }
              >
                Performance
              </button>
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
            <p className="text-xs text-slate-400 py-4 text-center">Loading…</p>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-300 text-xs">
              {error}
            </div>
          )}

          {tab === "performance" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex p-0.5 rounded-lg bg-[#070C18] border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setPerfType("card")}
                    className={
                      perfType === "card"
                        ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-500/20 text-sky-300 cursor-pointer"
                        : "px-2.5 py-1 rounded-md text-[11px] text-slate-400 cursor-pointer"
                    }
                  >
                    Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerfType("dataset")}
                    className={
                      perfType === "dataset"
                        ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-500/20 text-sky-300 cursor-pointer"
                        : "px-2.5 py-1 rounded-md text-[11px] text-slate-400 cursor-pointer"
                    }
                  >
                    Datasets
                  </button>
                </div>
                <span className="text-[11px] text-slate-400 font-mono-num">
                  Takes / 100 visitors:{" "}
                  <strong className="text-emerald-300">
                    {(() => {
                      const totalImp = rankings.reduce((s, r) => s + r.impressions14d, 0);
                      return totalImp > 0
                        ? ((takesCount / totalImp) * 100).toFixed(1)
                        : "0.0";
                    })()}
                  </strong>{" "}
                  · 14d window
                </span>
              </div>

              <div className="space-y-2">
                {rankings.map((item) => (
                  <div
                    key={item.id}
                    className={`p-3 rounded-xl border ${
                      item.hidden
                        ? "bg-[#080E1E]/50 border-slate-800/60 opacity-60"
                        : "bg-[#080E1E] border-slate-800"
                    } flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-mono-num font-bold px-1.5 py-0.5 rounded bg-slate-800 text-sky-300">
                          #{item.rank}
                        </span>
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {item.id}
                        </span>
                        {item.pinned && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/30">
                            Pinned
                          </span>
                        )}
                        {item.isNewcomerSlot && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                            Newcomer slot
                          </span>
                        )}
                        {item.hidden && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300">
                            Hidden
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>{item.impressions14d} imp</span>
                        <span>{item.view5s14d} ≥5s</span>
                        <span>{item.avgDwellSeconds}s dwell</span>
                        <span>{(item.shareRate * 100).toFixed(1)}% share</span>
                        <span>{item.linkOpensPerShare} opens/sh</span>
                        <span>{item.remixes14d} remixes</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <MiniSparkline values={item.sparkline} />
                      <label className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                        <span>Ed#</span>
                        <input
                          type="number"
                          min={1}
                          max={999}
                          defaultValue={item.editorialRank}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val !== item.editorialRank) {
                              void handleUpdateEditorial(item, { editorialRank: val });
                            }
                          }}
                          className="w-12 px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono-num text-slate-100"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() =>
                          void handleUpdateEditorial(item, { pinned: !item.pinned })
                        }
                        className={`ui-btn px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          item.pinned
                            ? "bg-amber-500/20 text-amber-200 border border-amber-400/40"
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        {item.pinned ? "Unpin" : "Pin"}
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() =>
                          void handleUpdateEditorial(item, { hidden: !item.hidden })
                        }
                        className={`ui-btn px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                          item.hidden
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                            : "bg-rose-500/10 text-rose-300 border border-rose-400/25"
                        }`}
                      >
                        {item.hidden ? "Show" : "Hide"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === "stories" ? (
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
