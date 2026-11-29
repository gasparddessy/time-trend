interface StaticPageProps {
  onBack: () => void;
}

/**
 * Phase 11: Five-line manifesto at /why
 */
export function WhyPage({ onBack }: StaticPageProps) {
  return (
    <main className="py-6 sm:py-10 max-w-[600px] mx-auto space-y-6">
      <div className="space-y-1">
        <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)]">
          WHY HUMANITY CURVE
        </span>
        <h1 className="font-editorial text-3xl sm:text-4xl font-medium text-[var(--hc-text)] leading-[1.15]">
          Two million years, one fair scale, and what you make of it.
        </h1>
      </div>

      <div className="space-y-4 text-[16px] leading-relaxed text-[var(--hc-text)]">
        <p>1. Normal charts crush 99.9% of human history into a flat line at the bottom.</p>
        <p>2. Each step up on our log scale multiplies by 10, giving ancient history and modern surges equal room — tap Edit with AI and ask to “make it a normal chart” anytime to compare.</p>
        <p>3. Every curve is grounded in verifiable historical records — never invented numbers. Cards made with AI stay marked Unverified until reviewed.</p>
        <p>4. Facts alone do not tell us what to think; edit any card with AI to explore another angle.</p>
        <p>5. Read the curve, check the data, and share your view.</p>
      </div>

      <div className="pt-2">
        <button
          type="button"
          onClick={onBack}
          className="ui-btn px-5 py-3 rounded-xl text-sm font-semibold bg-[var(--hc-accent)] text-white cursor-pointer"
        >
          Back to the curve
        </button>
      </div>
    </main>
  );
}

/**
 * Phase 11: Terms & Privacy at /terms
 */
export function TermsPage({ onBack }: StaticPageProps) {
  return (
    <main className="py-6 sm:py-10 max-w-[640px] mx-auto space-y-5">
      <div className="space-y-1">
        <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)]">
          TERMS &amp; PRIVACY
        </span>
        <h1 className="font-editorial text-3xl font-medium text-[var(--hc-text)]">
          Community takes, moderation &amp; privacy
        </h1>
      </div>

      <div className="space-y-4 text-sm leading-relaxed text-[var(--hc-text-secondary)]">
        <section className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--hc-text)]">User-submitted takes</h2>
          <p>
            Takes are their authors&apos; own opinions and do not represent Humanity Curve or its creator.
            By submitting a take or improvement suggestion, you grant Humanity Curve permission to display
            it alongside the chart and in shareable cards with your chosen display name or handle.
          </p>
        </section>

        <section className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--hc-text)]">Moderation &amp; safety</h2>
          <p>
            Every take is screened before publishing for hate speech, harassment, personal attacks,
            calls to violence, and numbers that contradict the plotted data. Reported or flagged items
            are held for manual review. Repeated abuse results in a device or handle block.
          </p>
        </section>

        <section className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--hc-text)]">Privacy &amp; deletion</h2>
          <p>
            No accounts, emails, or personal tracking cookies are collected. Only your chosen display
            name, optional handle, and aggregate engagement counts are stored. To request deletion of
            any take you submitted, contact <span className="text-[var(--hc-text)] font-medium">@GaspardBelgium</span> on X.
          </p>
        </section>
      </div>

      <div className="pt-2">
        <button
          type="button"
          onClick={onBack}
          className="ui-btn px-4 py-2.5 rounded-xl text-sm font-semibold border border-[var(--hc-rule)] text-[var(--hc-text)] cursor-pointer"
        >
          Back to Humanity Curve
        </button>
      </div>
    </main>
  );
}
