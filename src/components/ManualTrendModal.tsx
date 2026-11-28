import { useEffect, useRef, useState } from "react";
import type { RawTrendInput } from "../types/trend";
import { formatYbpFallback } from "../utils/formatters";

interface ManualRow {
  id: string;
  ybp: string;
  label: string;
  milestone: string;
  value: string;
}

interface ManualTrendModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitTrend: (raw: RawTrendInput) => void;
}

function createInitialRows(): ManualRow[] {
  return [
    { id: "r1", ybp: "10000", label: "10k ya", milestone: "Early Baseline", value: "10" },
    { id: "r2", ybp: "200", label: "1825", milestone: "Industrial Leap", value: "500" },
    { id: "r3", ybp: "1", label: "Present", milestone: "Modern Peak", value: "100000" },
  ];
}

export function ManualTrendModal({
  open,
  onClose,
  onSubmitTrend,
}: ManualTrendModalProps) {
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [description, setDescription] = useState("");
  const [rows, setRows] = useState<ManualRow[]>(createInitialRows);
  const [error, setError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setUnit("");
    setDescription("");
    setRows(createInitialRows());
    setError(null);
    const timer = setTimeout(() => nameInputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const updateRow = (id: string, field: keyof Omit<ManualRow, "id">, val: string) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: val } : row))
    );
  };

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        ybp: "",
        label: "",
        milestone: "",
        value: "",
      },
    ]);
  };

  const removeRow = (id: string) => {
    setRows((prev) => (prev.length > 2 ? prev.filter((r) => r.id !== id) : prev));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedUnit = unit.trim();
    const trimmedDesc = description.trim();

    if (!trimmedName || !trimmedUnit) {
      setError("Please provide both a Trend Name and a Unit.");
      return;
    }

    const pts = [];
    for (const r of rows) {
      const ybp = parseFloat(r.ybp);
      const val = parseFloat(r.value);
      const lbl = r.label.trim();
      const ms = r.milestone.trim();
      if (Number.isFinite(ybp) && ybp >= 1 && Number.isFinite(val) && val > 0) {
        pts.push({
          yearsBeforePresent: ybp,
          timeLabel: lbl || formatYbpFallback(ybp),
          era: lbl || formatYbpFallback(ybp),
          milestone: ms || "Custom Milestone",
          value: val,
          note: "User-entered custom milestone",
        });
      }
    }

    if (pts.length < 2) {
      setError(
        "Please enter at least 2 valid rows with Years Ago ≥ 1 and Value > 0."
      );
      return;
    }

    try {
      onSubmitTrend({
        name: trimmedName,
        unit: trimmedUnit,
        shortUnit: trimmedUnit,
        description: trimmedDesc,
        points: pts,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add trend.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 id="modal-title" className="text-base font-semibold text-slate-900">
              Add Custom Logarithmic Trend
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter at least 2 milestones with strictly positive numeric values (&gt; 0).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ui-btn p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            aria-label="Close modal"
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

        <form
          onSubmit={handleSubmit}
          className="p-5 overflow-y-auto custom-scroll space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">
                Trend Name *
              </span>
              <input
                ref={nameInputRef}
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Global Energy Output"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700">
                Short Unit *
              </span>
              <input
                type="text"
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="e.g., Watts, km, FLOPS"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-700">
              Description
            </span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short context about what this metric measures"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
            />
          </label>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                Milestones (Years Before Present ≥ 1, Value &gt; 0)
              </span>
              <button
                type="button"
                onClick={addRow}
                className="ui-btn text-xs font-medium text-blue-600 hover:text-blue-700 px-2 py-1 rounded-lg hover:bg-blue-50 cursor-pointer"
              >
                + Add Row
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="grid grid-cols-12 gap-2 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-500 border-b border-slate-200">
                <div className="col-span-3">Years Ago (ybp)</div>
                <div className="col-span-3">Label / Era</div>
                <div className="col-span-3">Milestone</div>
                <div className="col-span-2">Value (&gt;0)</div>
                <div className="col-span-1" />
              </div>

              <div className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-12 gap-2 px-3 py-2 items-center"
                  >
                    <input
                      type="number"
                      step="any"
                      min={1}
                      max={2000000}
                      value={row.ybp}
                      onChange={(e) => updateRow(row.id, "ybp", e.target.value)}
                      placeholder="e.g. 1000"
                      className="col-span-3 rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono-num focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) => updateRow(row.id, "label", e.target.value)}
                      placeholder="e.g. 1k ya"
                      className="col-span-3 rounded-lg border border-slate-200 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <input
                      type="text"
                      value={row.milestone}
                      onChange={(e) =>
                        updateRow(row.id, "milestone", e.target.value)
                      }
                      placeholder="e.g. Milestone"
                      className="col-span-3 rounded-lg border border-slate-200 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <input
                      type="number"
                      step="any"
                      value={row.value}
                      onChange={(e) => updateRow(row.id, "value", e.target.value)}
                      placeholder="e.g. 500"
                      className="col-span-2 rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono-num focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      disabled={rows.length <= 2}
                      className="col-span-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 text-sm font-bold cursor-pointer"
                      title="Remove row"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {error && (
            <div className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="ui-btn px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs cursor-pointer"
            >
              Plot Trend on Chart
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
