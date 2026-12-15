import React, { useEffect, useState } from "react";
import { Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { api } from "../api/client";
import type { DailyBriefingResponse } from "../types";
import { CATEGORY_META, formatProviderLabel, formatTimestamp } from "../utils/format";

interface BriefingModalProps {
  open: boolean;
  onClose: () => void;
}

export const BriefingModal: React.FC<BriefingModalProps> = ({ open, onClose }) => {
  const [briefing, setBriefing] = useState<DailyBriefingResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBriefing = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getDailyBriefing();
      setBriefing(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate your Daily Briefing."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && !briefing && !loading) {
      loadBriefing();
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="briefing-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-amber-300">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 id="briefing-modal-title" className="text-base font-bold text-slate-900">
                Personalized Daily Briefing
              </h2>
              <p className="text-xs text-slate-500">
                Tailored from your reading history, saved stories, and live headlines
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={loadBriefing}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close daily briefing"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading && (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-indigo-600" />
              <p className="text-sm font-medium text-slate-700">
                Synthesizing your personalized Daily Briefing...
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Analyzing your recent reads and latest category headlines
              </p>
            </div>
          )}

          {!loading && error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              <p className="font-semibold">Unable to generate briefing</p>
              <p className="mt-1 text-xs">{error}</p>
              <button
                type="button"
                onClick={loadBriefing}
                className="mt-3 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
              >
                Try Again
              </button>
            </div>
          )}

          {!loading && !error && briefing && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  {briefing.inferred_interests.map((cat) => (
                    <span
                      key={cat}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${CATEGORY_META[cat].badgeClass}`}
                    >
                      {CATEGORY_META[cat].label}
                    </span>
                  ))}
                  <span className="ml-auto text-[11px] text-slate-500">
                    Based on {briefing.based_on_history_count} reads &amp;{" "}
                    {briefing.based_on_saved_count} saved
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">{briefing.headline}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  {briefing.summary}
                </p>
              </div>

              <div className="space-y-3">
                {briefing.sections.map((section) => (
                  <div
                    key={section.category}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        CATEGORY_META[section.category].badgeClass
                      }`}
                    >
                      {CATEGORY_META[section.category].label}
                    </span>
                    <p className="mt-2 text-sm leading-relaxed text-slate-700">
                      {section.takeaway}
                    </p>
                    {section.highlighted_titles.length > 0 && (
                      <ul className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 text-xs text-slate-500">
                        {section.highlighted_titles.map((title, idx) => (
                          <li key={idx}>&bull; {title}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-400">
                <span>Generated {formatTimestamp(briefing.generated_at)}</span>
                <span>{formatProviderLabel(briefing.provider, briefing.model)}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
