import { useEffect } from "react";

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export function HelpModal({ open, onClose }: HelpModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-2xl shadow-2xl border border-[var(--hc-rule)] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--hc-rule)] flex items-center justify-between bg-[var(--hc-subtle)]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text)] flex items-center justify-center shrink-0">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 20h18" stroke="#A3A8AF" />
                <path d="M3 20V4" stroke="#A3A8AF" />
                <path d="M5 17c5 0 9-1 11-4s3-7 4-9" stroke="#C2410C" />
                <circle cx="19.5" cy="4.5" r="2.2" fill="#C2410C" stroke="none" />
              </svg>
            </div>
            <div>
              <h3
                id="help-modal-title"
                className="text-base font-bold text-[var(--hc-text)] leading-tight"
              >
                About Humanity Curve
              </h3>
              <p className="text-xs text-[var(--hc-text-secondary)]">
                2 million years of human progress, on one log scale
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ui-btn p-1.5 rounded-lg text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-surface)] cursor-pointer"
            aria-label="Close help dialog"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto custom-scroll space-y-4 text-xs sm:text-sm text-[var(--hc-text-secondary)] leading-relaxed">
          {/* Why It's Cool */}
          <div className="bg-[var(--hc-subtle)] border border-[var(--hc-rule)] rounded-xl p-3.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--hc-accent)] mb-1">
              Why Humanity Curve?
            </h4>
            <p className="text-xs sm:text-[13px] text-[var(--hc-text)]">
              On normal charts, <strong>99.9% of human history looks flat</strong>{" "}
              and the last 100 years get crushed into a single pixel—while one
              breakthrough like nuclear power (10¹⁷ J) or modern computing (10¹⁸
              FLOPS) flattens every earlier invention to zero. Humanity Curve
              combines a{" "}
              <strong>non-linear reversed log timeline (2M ya → Present)</strong>{" "}
              with <strong>1:1 Locked Orders-of-Magnitude Y-axes</strong> so you
              can visually compare true exponential slopes across completely
              different units.
            </p>
          </div>

          {/* How to Use */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--hc-text-secondary)]">
              How to Use
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="bg-[var(--hc-subtle)] border border-[var(--hc-rule)] rounded-xl p-3">
                <div className="font-semibold text-[var(--hc-text)] text-xs mb-1">
                  1. Toggle &amp; Pin Left Scales
                </div>
                <p className="text-xs text-[var(--hc-text-secondary)]">
                  Plot datasets from the library. Click the{" "}
                  <span className="font-mono-num font-semibold text-[var(--hc-text)]">
                    Y
                  </span>{" "}
                  badge inside a plotted pill to pin up to 3 color-coded left
                  Y-axis scales at once.
                </p>
              </div>

              <div className="bg-[var(--hc-subtle)] border border-[var(--hc-rule)] rounded-xl p-3">
                <div className="font-semibold text-[var(--hc-text)] text-xs mb-1">
                  2. Compare Honest Slopes
                </div>
                <p className="text-xs text-[var(--hc-text-secondary)]">
                  Switch between <strong className="text-[var(--hc-text)]">Real values</strong> (Fair 1:1 scale),{" "}
                  <strong className="text-[var(--hc-text)]">Growth</strong> (every curve anchored at 0), and{" "}
                  <strong className="text-[var(--hc-text)]">Shape only</strong> (compare inflection shapes).
                </p>
              </div>

              <div className="bg-[var(--hc-subtle)] border border-[var(--hc-rule)] rounded-xl p-3">
                <div className="font-semibold text-[var(--hc-text)] text-xs mb-1">
                  3. Zoom &amp; Compress Time
                </div>
                <p className="text-xs text-[var(--hc-text-secondary)]">
                  Use the <strong className="text-[var(--hc-text)]">Window</strong> pills (<code>2M ya</code> →{" "}
                  <code>1900+</code>) and <strong className="text-[var(--hc-text)]">Compression (p)</strong> slider
                  to expand modern inflection points.
                </p>
              </div>

              <div className="bg-[var(--hc-subtle)] border border-[var(--hc-rule)] rounded-xl p-3">
                <div className="font-semibold text-[var(--hc-text)] text-xs mb-1">
                  4. Create Any Dataset with AI
                </div>
                <p className="text-xs text-[var(--hc-text-secondary)]">
                  Type any concept into the Datasets search bar (e.g.{" "}
                  <em>&ldquo;Tallest Human Structure&rdquo;</em>). AI finds authoritative
                  sources, checks numbers, and plots it live.
                </p>
              </div>
            </div>
          </div>

          {/* Author & Brand Card */}
          <div className="bg-[var(--hc-subtle)] border border-[var(--hc-rule)] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--hc-text)] text-[var(--hc-bg)] font-bold text-sm flex items-center justify-center shrink-0">
                GD
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-[var(--hc-text)]">
                  Gaspard Dessy
                </div>
                <div className="text-[11px] font-medium text-[var(--hc-accent)]">
                  CEO of{" "}
                  <a
                    href="https://portcities.net/?utm_source=hucurve"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    Portcities
                  </a>
                </div>
                <p className="text-[11px] sm:text-xs text-[var(--hc-text-secondary)] mt-1 leading-snug">
                  A personal project by Gaspard Dessy, CEO of Portcities — so anyone can see 2 million years of acceleration without linear charts flattening history.
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <a
                    href="https://x.com/GaspardBelgium?utm_source=hucurve"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95"
                  >
                    <span>Follow @GaspardBelgium for new curves ↗</span>
                  </a>
                  <a
                    href="https://www.linkedin.com/in/gasparddessy/?utm_source=hucurve"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)]"
                  >
                    <span>LinkedIn ↗</span>
                  </a>
                  <a
                    href="https://portcities.net/?utm_source=hucurve"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)]"
                  >
                    <span>Portcities ↗</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Pro Tips */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--hc-rule)] text-[11px] text-[var(--hc-text-secondary)]">
            <span>
              Tip: Hover or tap any point (or press{" "}
              <span className="font-mono-num font-semibold text-[var(--hc-text)]">
                ← / →
              </span>
              ) to inspect milestones · Use <strong className="text-[var(--hc-text)]">Share</strong> for X, LinkedIn, and Instagram cards.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--hc-rule)] bg-[var(--hc-subtle)] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn px-4 py-1.5 rounded-xl bg-[var(--hc-text)] text-[var(--hc-bg)] text-xs sm:text-sm font-semibold hover:opacity-90 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
