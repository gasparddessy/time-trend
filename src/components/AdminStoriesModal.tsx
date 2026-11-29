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

interface AdminTakeRow {
  id: string;
  cardKey: string;
  text: string;
  authorName: string;
  authorHandle?: string;
  stance?: string;
  dataChecked: boolean;
  likes: number;
  status: "published" | "held" | "rejected";
  holdReason?: string;
  featuredInCarousel?: boolean;
  createdAt: string;
}

interface AdminImprovementRow {
  id: string;
  cardKey: string;
  kind: string;
  suggestion: string;
  sourceUrl?: string;
  contributorName: string;
  status: "pending" | "approved" | "rejected";
  aiPrecheckNote?: string;
  createdAt: string;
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
        stroke="#C2410C"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

interface AdminHeadlineMetrics {
  takesPer100Visitors: number;
  votesPer100Visitors: number;
  sharesPer100Visitors: number;
  takes14d: number;
  votes14d: number;
  shares14d: number;
  visitors14d: number;
}

export function AdminStoriesModal({
  open,
  onClose,
  adminToken,
}: AdminStoriesModalProps) {
  const [tab, setTab] = useState<"takes" | "performance" | "stories" | "rising">("takes");
  const [perfType, setPerfType] = useState<"card" | "dataset">("card");
  const [rankings, setRankings] = useState<RankedItem[]>([]);
  const [headlineMetrics, setHeadlineMetrics] = useState<AdminHeadlineMetrics | null>(null);
  const [takes, setTakes] = useState<AdminTakeRow[]>([]);
  const [improvements, setImprovements] = useState<AdminImprovementRow[]>([]);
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
        const rankData = (await rankRes.json()) as {
          rankings?: RankedItem[];
          headlineMetrics?: AdminHeadlineMetrics;
        };
        setRankings(Array.isArray(rankData.rankings) ? rankData.rankings : []);
        if (rankData.headlineMetrics) {
          setHeadlineMetrics(rankData.headlineMetrics);
        }
      }
      if (takesRes.ok) {
        const takesData = (await takesRes.json()) as {
          takes?: AdminTakeRow[];
          improvements?: AdminImprovementRow[];
        };
        setTakes(Array.isArray(takesData.takes) ? takesData.takes : []);
        setImprovements(
          Array.isArray(takesData.improvements) ? takesData.improvements : []
        );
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

  const handleModerateTake = async (
    takeId: string,
    patch: { status?: "published" | "held" | "rejected"; featuredInCarousel?: boolean }
  ) => {
    setUpdatingId(takeId);
    try {
      const res = await fetch("/api/takes", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ takeId, ...patch }),
      });
      if (res.ok) {
        setTakes((prev) =>
          prev
            .map((t) =>
              t.id === takeId
                ? {
                    ...t,
                    ...(patch.status ? { status: patch.status } : {}),
                    ...(typeof patch.featuredInCarousel === "boolean"
                      ? { featuredInCarousel: patch.featuredInCarousel }
                      : {}),
                  }
                : t
            )
            .filter((t) => t.status !== "rejected")
        );
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const handleModerateImprovement = async (
    improvementId: string,
    status: "approved" | "rejected"
  ) => {
    setUpdatingId(improvementId);
    try {
      const res = await fetch("/api/takes", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ improvementId, status }),
      });
      if (res.ok) {
        setImprovements((prev) =>
          prev.map((imp) => (imp.id === improvementId ? { ...imp, status } : imp))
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

  const heldTakesCount = takes.filter((t) => t.status === "held").length;
  const pendingFixesCount = improvements.filter((i) => i.status === "pending").length;
  const queueBadgeCount = heldTakesCount + pendingFixesCount;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Admin curation and moderation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-2xl border border-[var(--hc-rule)] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-3.5 border-b border-[var(--hc-rule)] flex flex-wrap items-center justify-between gap-2 bg-[var(--hc-subtle)]">
          <div>
            <h3 className="text-base font-bold text-[var(--hc-text)]">
              Admin Curation &amp; Moderation
            </h3>
            <p className="text-xs text-[var(--hc-text-secondary)]">
              Approve takes &amp; fixes, pick Curve of the Week, and inspect 14-day engagement
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex p-0.5 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)]">
              <button
                type="button"
                onClick={() => setTab("takes")}
                className={
                  tab === "takes"
                    ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                    : "px-2.5 py-1 rounded-md text-[11px] text-[var(--hc-text-secondary)] cursor-pointer"
                }
              >
                Takes &amp; Fixes{queueBadgeCount > 0 ? ` (${queueBadgeCount})` : ""}
              </button>
              <button
                type="button"
                onClick={() => setTab("performance")}
                className={
                  tab === "performance"
                    ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                    : "px-2.5 py-1 rounded-md text-[11px] text-[var(--hc-text-secondary)] cursor-pointer"
                }
              >
                Performance
              </button>
              <button
                type="button"
                onClick={() => setTab("stories")}
                className={
                  tab === "stories"
                    ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                    : "px-2.5 py-1 rounded-md text-[11px] text-[var(--hc-text-secondary)] cursor-pointer"
                }
              >
                Stories ({stories.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("rising")}
                className={
                  tab === "rising"
                    ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                    : "px-2.5 py-1 rounded-md text-[11px] text-[var(--hc-text-secondary)] cursor-pointer"
                }
              >
                Rising ({combos.length})
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="ui-btn px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-surface)] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto custom-scroll space-y-3">
          {loading && (
            <p className="text-xs text-[var(--hc-text-secondary)] py-4 text-center">
              Loading…
            </p>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
              {error}
            </div>
          )}

          {tab === "takes" ? (
            <div className="space-y-4">
              {/* Community Takes Moderation Queue */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                    Community Takes ({takes.length} · {heldTakesCount} held)
                  </h4>
                </div>
                {takes.length === 0 ? (
                  <p className="text-xs text-[var(--hc-text-secondary)] py-4 text-center bg-[var(--hc-subtle)] rounded-xl border border-[var(--hc-rule)]">
                    No takes in queue yet.
                  </p>
                ) : (
                  takes.map((tk) => (
                    <div
                      key={tk.id}
                      className={`p-3 rounded-xl border space-y-2 ${
                        tk.status === "held"
                          ? "bg-amber-50/70 border-amber-300"
                          : "bg-[var(--hc-subtle)] border-[var(--hc-rule)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-editorial italic text-sm text-[var(--hc-text)] leading-snug">
                            &ldquo;{tk.text}&rdquo;
                          </p>
                          <div className="text-[11px] text-[var(--hc-text-secondary)] flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[var(--hc-text)]">
                              {tk.authorName}
                              {tk.authorHandle ? ` @${tk.authorHandle}` : ""}
                            </span>
                            <span className="font-mono-num">card: {tk.cardKey}</span>
                            {tk.stance && <span>stance: {tk.stance}</span>}
                            {tk.dataChecked && (
                              <span className="text-[#1F7A4D] font-semibold">
                                ✓ Data-checked
                              </span>
                            )}
                          </div>
                          {tk.holdReason && (
                            <div className="text-[11px] text-amber-900 font-medium">
                              Note: {tk.holdReason}
                            </div>
                          )}
                        </div>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                            tk.status === "held"
                              ? "bg-amber-200 text-amber-950"
                              : "bg-[#1F7A4D]/15 text-[#1F7A4D]"
                          }`}
                        >
                          {tk.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--hc-rule)]">
                        {tk.status !== "published" && (
                          <button
                            type="button"
                            disabled={updatingId === tk.id}
                            onClick={() =>
                              void handleModerateTake(tk.id, { status: "published" })
                            }
                            className="ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#1F7A4D] text-white cursor-pointer"
                          >
                            Approve &amp; Trust Device
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={updatingId === tk.id}
                          onClick={() =>
                            void handleModerateTake(tk.id, {
                              featuredInCarousel: !tk.featuredInCarousel,
                            })
                          }
                          className={`ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            tk.featuredInCarousel
                              ? "bg-[var(--hc-accent)] text-white border-[var(--hc-accent)]"
                              : "bg-[var(--hc-surface)] text-[var(--hc-text)] border-[var(--hc-rule)]"
                          }`}
                        >
                          {tk.featuredInCarousel ? "★ Sunday Highlight" : "Pick as Sunday Highlight"}
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === tk.id}
                          onClick={() =>
                            void handleModerateTake(tk.id, { status: "rejected" })
                          }
                          className="ui-btn px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Reader Data Corrections & Improvements Queue */}
              <div className="space-y-2 pt-2 border-t border-[var(--hc-rule)]">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                  Suggested Improvements &amp; Data Fixes ({improvements.length})
                </h4>
                {improvements.length === 0 ? (
                  <p className="text-xs text-[var(--hc-text-secondary)] py-4 text-center bg-[var(--hc-subtle)] rounded-xl border border-[var(--hc-rule)]">
                    No reader suggestions yet.
                  </p>
                ) : (
                  improvements.map((imp) => (
                    <div
                      key={imp.id}
                      className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-[var(--hc-text)]">
                            {imp.suggestion}
                          </div>
                          <div className="text-[11px] text-[var(--hc-text-secondary)] flex flex-wrap gap-2">
                            <span>Kind: {imp.kind}</span>
                            <span className="font-mono-num">card: {imp.cardKey}</span>
                            <span>Credit: Improved by {imp.contributorName}</span>
                          </div>
                          {imp.sourceUrl && (
                            <a
                              href={imp.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block text-[11px] text-[var(--hc-accent)] hover:underline break-all"
                            >
                              {imp.sourceUrl} ↗
                            </a>
                          )}
                          {imp.aiPrecheckNote && (
                            <div className="text-[10px] text-[#1F7A4D]">
                              {imp.aiPrecheckNote}
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] shrink-0">
                          {imp.status}
                        </span>
                      </div>
                      {imp.status === "pending" && (
                        <div className="flex items-center gap-1.5 pt-1 border-t border-[var(--hc-rule)]">
                          <button
                            type="button"
                            disabled={updatingId === imp.id}
                            onClick={() =>
                              void handleModerateImprovement(imp.id, "approved")
                            }
                            className="ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#1F7A4D] text-white cursor-pointer"
                          >
                            Approve (Improved by {imp.contributorName})
                          </button>
                          <button
                            type="button"
                            disabled={updatingId === imp.id}
                            onClick={() =>
                              void handleModerateImprovement(imp.id, "rejected")
                            }
                            className="ui-btn px-2.5 py-1 rounded-lg text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200 cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : tab === "performance" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex p-0.5 rounded-lg bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
                  <button
                    type="button"
                    onClick={() => setPerfType("card")}
                    className={
                      perfType === "card"
                        ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                        : "px-2.5 py-1 rounded-md text-[11px] text-[var(--hc-text-secondary)] cursor-pointer"
                    }
                  >
                    Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerfType("dataset")}
                    className={
                      perfType === "dataset"
                        ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                        : "px-2.5 py-1 rounded-md text-[11px] text-[var(--hc-text-secondary)] cursor-pointer"
                    }
                  >
                    Datasets
                  </button>
                </div>
                <span className="text-[11px] text-[var(--hc-text-secondary)] font-mono-num">
                  14-day window
                </span>
              </div>

              {/* WP16.3: Headline metrics per 100 visitors over last 14 days */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(() => {
                  const totalImp =
                    headlineMetrics?.visitors14d ??
                    rankings.reduce((s, r) => s + r.impressions14d, 0);
                  const totalShares =
                    headlineMetrics?.shares14d ??
                    rankings.reduce((s, r) => s + r.shares14d, 0);
                  const takesPer100 =
                    headlineMetrics?.takesPer100Visitors ??
                    (totalImp > 0 ? Number(((takes.length / totalImp) * 100).toFixed(1)) : 0);
                  const votesPer100 = headlineMetrics?.votesPer100Visitors ?? 0;
                  const sharesPer100 =
                    headlineMetrics?.sharesPer100Visitors ??
                    (totalImp > 0 ? Number(((totalShares / totalImp) * 100).toFixed(1)) : 0);
                  return (
                    <>
                      <div className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-accent)]/40">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--hc-accent)]">
                          Takes per 100 visitors
                        </div>
                        <div className="text-xl font-mono-num font-bold text-[var(--hc-text)] mt-0.5">
                          {takesPer100.toFixed(1)}
                        </div>
                        <div className="text-[11px] text-[var(--hc-text-secondary)] font-mono-num">
                          {headlineMetrics?.takes14d ?? takes.length} takes / {totalImp} visitors (14d)
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                          Votes per 100 visitors
                        </div>
                        <div className="text-xl font-mono-num font-bold text-[var(--hc-text)] mt-0.5">
                          {votesPer100.toFixed(1)}
                        </div>
                        <div className="text-[11px] text-[var(--hc-text-secondary)] font-mono-num">
                          {headlineMetrics?.votes14d ?? 0} votes (14d)
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                          Shares per 100 visitors
                        </div>
                        <div className="text-xl font-mono-num font-bold text-[var(--hc-text)] mt-0.5">
                          {sharesPer100.toFixed(1)}
                        </div>
                        <div className="text-[11px] text-[var(--hc-text-secondary)] font-mono-num">
                          {totalShares} shares (14d)
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="space-y-2">
                {rankings.map((item) => {
                  const isCurveOfWeek = perfType === "card" && item.pinned && item.editorialRank === 1;
                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border ${
                        item.hidden
                          ? "bg-[var(--hc-subtle)]/50 border-[var(--hc-rule)] opacity-60"
                          : "bg-[var(--hc-subtle)] border-[var(--hc-rule)]"
                      } flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-mono-num font-bold px-1.5 py-0.5 rounded bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-accent)]">
                            #{item.rank}
                          </span>
                          <span className="text-xs font-semibold text-[var(--hc-text)] truncate">
                            {item.id}
                          </span>
                          {isCurveOfWeek && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--hc-accent)] text-white">
                              Curve of the Week
                            </span>
                          )}
                          {item.pinned && !isCurveOfWeek && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                              Pinned
                            </span>
                          )}
                          {item.isNewcomerSlot && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1F7A4D]/15 text-[#1F7A4D]">
                              Newcomer slot
                            </span>
                          )}
                          {item.hidden && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">
                              Hidden
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono-num text-[var(--hc-text-secondary)] flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>{item.impressions14d} imp</span>
                          <span>{item.view5s14d} ≥5s</span>
                          <span>{item.avgDwellSeconds}s dwell</span>
                          <span>{(item.shareRate * 100).toFixed(1)}% share</span>
                          <span>{item.linkOpensPerShare} opens/sh</span>
                          <span>{item.remixes14d} remixes</span>
                          {perfType === "card" && (
                            <span>{item.takeLikes14d ?? 0} take likes</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        <MiniSparkline values={item.sparkline} />
                        {perfType === "card" && (
                          <button
                            type="button"
                            disabled={updatingId === item.id}
                            onClick={() =>
                              void handleUpdateEditorial(item, {
                                pinned: !isCurveOfWeek,
                                editorialRank: !isCurveOfWeek ? 1 : item.editorialRank,
                              })
                            }
                            className={`ui-btn px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                              isCurveOfWeek
                                ? "bg-[var(--hc-accent)] text-white border-[var(--hc-accent)]"
                                : "bg-[var(--hc-surface)] text-[var(--hc-text)] border-[var(--hc-rule)] hover:border-[var(--hc-accent)]"
                            }`}
                          >
                            {isCurveOfWeek ? "★ Week Pick" : "Curve of Week"}
                          </button>
                        )}
                        <label className="inline-flex items-center gap-1 text-[10px] text-[var(--hc-text-secondary)]">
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
                            className="w-12 px-1.5 py-1 rounded bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[11px] font-mono-num text-[var(--hc-text)]"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={updatingId === item.id}
                          onClick={() =>
                            void handleUpdateEditorial(item, { pinned: !item.pinned })
                          }
                          className={`ui-btn px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                            item.pinned
                              ? "bg-amber-100 text-amber-950 border-amber-300"
                              : "bg-[var(--hc-surface)] text-[var(--hc-text)] border-[var(--hc-rule)]"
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
                          className={`ui-btn px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                            item.hidden
                              ? "bg-[#1F7A4D]/15 text-[#1F7A4D] border-[#1F7A4D]/30"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {item.hidden ? "Show" : "Hide"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : tab === "stories" ? (
            <>
              {!loading && !error && stories.length === 0 && (
                <p className="text-xs text-[var(--hc-text-secondary)] py-6 text-center">
                  No cached AI stories yet.
                </p>
              )}
              {stories.map((row) => (
                <div
                  key={row.id}
                  className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--hc-text)] leading-snug">
                        {row.story_json.hook}
                      </div>
                      <div className="text-[11px] text-[var(--hc-text-secondary)] mt-0.5">
                        {row.story_json.headline}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono-num px-2 py-0.5 rounded-full bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] shrink-0">
                      {row.share_count} shares · {row.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--hc-rule)]">
                    <span className="text-[10px] font-mono-num text-[var(--hc-text-secondary)]">
                      {row.trend_ids.join(" + ")} · {row.time_window}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={updatingId === row.id}
                        onClick={() => void handleSetStatus(row.id, "approved")}
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-semibold bg-[#1F7A4D]/15 text-[#1F7A4D] border border-[#1F7A4D]/30 cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === row.id}
                        onClick={() => void handleSetStatus(row.id, "featured")}
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-semibold bg-[var(--hc-accent)]/10 text-[var(--hc-accent)] border border-[var(--hc-accent)]/30 cursor-pointer"
                      >
                        Feature
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === row.id}
                        onClick={() => void handleSetStatus(row.id, "rejected")}
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200 cursor-pointer"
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
                <p className="text-xs text-[var(--hc-text-secondary)] py-6 text-center">
                  No recorded combinations yet.
                </p>
              )}
              {combos.map((c) => (
                <div
                  key={c.combo_key}
                  className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono-num font-semibold text-[var(--hc-text)] truncate">
                      {c.trend_ids.join(" + ")}
                    </div>
                    <div className="text-[11px] text-[var(--hc-text-secondary)] font-mono-num">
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
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-semibold bg-[var(--hc-accent)]/10 text-[var(--hc-accent)] border border-[var(--hc-accent)]/30 cursor-pointer"
                      >
                        Feature
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === c.story_id}
                        onClick={() =>
                          void handleSetStatus(c.story_id!, "rejected")
                        }
                        className="ui-btn px-2 py-1 rounded-lg text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200 cursor-pointer"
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
