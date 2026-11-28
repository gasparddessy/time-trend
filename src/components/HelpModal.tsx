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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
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
                <path d="M3 20h18" />
                <path d="M3 20V4" />
                <path d="M5 17c5 0 9-1 11-4s3-7 4-9" stroke="#60a5fa" />
                <circle cx="19.5" cy="4.5" r="2" fill="#60a5fa" stroke="none" />
              </svg>
            </div>
            <div>
              <h3
                id="help-modal-title"
                className="text-base font-bold text-slate-900 leading-tight"
              >
                About Humanity Curve
              </h3>
              <p className="text-xs text-slate-500">
                2 million years of human progress, on one log scale
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ui-btn p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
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
        <div className="p-5 overflow-y-auto custom-scroll space-y-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
          {/* Why It's Cool */}
          <div className="bg-blue-50/60 border border-blue-200/70 rounded-xl p-3.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-blue-800 mb-1">
              Why Humanity Curve?
            </h4>
            <p className="text-xs sm:text-[13px] text-slate-700">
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
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              How to Use
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3">
                <div className="font-semibold text-slate-900 text-xs mb-1">
                  1. Toggle &amp; Pin Left Scales
                </div>
                <p className="text-xs text-slate-600">
                  Click dataset pills to show or hide curves. Click the{" "}
                  <span className="font-mono-num font-semibold text-slate-800">
                    Y
                  </span>{" "}
                  badge inside an active pill to pin up to 3 color-coded left
                  Y-axis scales at once.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3">
                <div className="font-semibold text-slate-900 text-xs mb-1">
                  2. Compare Honest Slopes
                </div>
                <p className="text-xs text-slate-600">
                  Switch between <strong>Absolute</strong> (1:1 Locked True OoM),{" "}
                  <strong>+OoM</strong> (every curve anchored at 0), and{" "}
                  <strong>0–100%</strong> (compare inflection shapes).
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3">
                <div className="font-semibold text-slate-900 text-xs mb-1">
                  3. Zoom &amp; Compress Time
                </div>
                <p className="text-xs text-slate-600">
                  Use the <strong>Window</strong> pills (<code>2M ya</code> →{" "}
                  <code>1900+</code>) and <strong>Compression (p)</strong> slider
                  under the X-axis to expand modern inflection points.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3">
                <div className="font-semibold text-slate-900 text-xs mb-1">
                  4. Research Any Dataset with AI
                </div>
                <p className="text-xs text-slate-600">
                  Type any concept into the AI Researcher (e.g.{" "}
                  <em>&ldquo;Compute per Dollar&rdquo;</em> or{" "}
                  <em>&ldquo;Global GDP&rdquo;</em>). Gemini researches
                  milestones, checks for duplicates, saves to the shared library,
                  and plots it live.
                </p>
              </div>
            </div>
          </div>

          {/* Pro Tips */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            <span>
              Tip: Hover any curve or press{" "}
              <span className="font-mono-num font-semibold text-slate-700">
                ← / →
              </span>{" "}
              to step through milestones · Use <strong>Export</strong> for 2×
              PNG, SVG, CSV, or JSON.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn px-4 py-1.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-medium hover:bg-slate-800 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
