import React, { useEffect, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Loader2,
  MessageSquare,
  Sparkles,
  Newspaper,
} from "lucide-react";
import type { Article, VibeCheckResponse } from "../types";
import {
  CATEGORY_META,
  SENTIMENT_CLASSES,
  formatProviderLabel,
  formatTimestamp,
} from "../utils/format";

interface NewsCardProps {
  article: Article;
  isSaved: boolean;
  vibeCheck?: VibeCheckResponse;
  vibeLoading?: boolean;
  vibeError?: string;
  onToggleSave: (article: Article) => void;
  onTriggerVibeCheck: (article: Article) => void;
  onOpenArticle: (article: Article) => void;
  onExternalRead: (article: Article) => void;
}

export const NewsCard: React.FC<NewsCardProps> = ({
  article,
  isSaved,
  vibeCheck,
  vibeLoading = false,
  vibeError,
  onToggleSave,
  onTriggerVibeCheck,
  onOpenArticle,
  onExternalRead,
}) => {
  const [imageBroken, setImageBroken] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const categoryInfo = CATEGORY_META[article.category];

  useEffect(() => {
    if (vibeCheck) {
      setShowSummary(true);
    }
  }, [vibeCheck]);

  const handleSummarizeClick = () => {
    if (vibeCheck) {
      setShowSummary((prev) => !prev);
      return;
    }
    onTriggerVibeCheck(article);
  };

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <button
        type="button"
        onClick={() => onOpenArticle(article)}
        className="relative block h-44 w-full overflow-hidden bg-slate-100 text-left"
        aria-label={`Open Reading Mode for ${article.title}`}
      >
        {article.image_url && !imageBroken ? (
          <img
            src={article.image_url}
            alt={article.title}
            onError={() => setImageBroken(true)}
            className="h-full w-full object-cover transition duration-300 hover:scale-[1.02]"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400">
            <Newspaper className="h-10 w-10" />
          </div>
        )}
        <span
          className={`absolute left-3 top-3 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${categoryInfo.badgeClass}`}
        >
          {categoryInfo.label}
        </span>
      </button>

      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="truncate font-medium text-slate-700">{article.source_name}</span>
          <span className="shrink-0">{formatTimestamp(article.published_at)}</span>
        </div>

        <h3 className="mb-2 line-clamp-2 text-base font-semibold leading-snug text-slate-900">
          <button
            type="button"
            onClick={() => onOpenArticle(article)}
            className="text-left hover:text-indigo-700"
          >
            {article.title}
          </button>
        </h3>

        {vibeError && (
          <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {vibeError}
          </div>
        )}

        {vibeCheck && showSummary ? (
          <div className="mb-4 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  SENTIMENT_CLASSES[vibeCheck.sentiment] ?? SENTIMENT_CLASSES.neutral
                }`}
              >
                Vibe: {vibeCheck.vibe_label}
              </span>
              <span className="text-[11px] text-slate-500">
                {formatProviderLabel(vibeCheck.provider, vibeCheck.model)}
              </span>
            </div>
            <ul className="space-y-1.5 text-xs leading-relaxed text-slate-700">
              {vibeCheck.bullets.map((bullet, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-slate-600">
            {article.description || "Open Reading Mode to inspect details or ask AI."}
          </p>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSummarizeClick}
              disabled={vibeLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
            >
              {vibeLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {vibeCheck ? (showSummary ? "Show Content" : "Show Summary") : "Summarize"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenArticle(article)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Read &amp; Q&amp;A</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleSave(article)}
              title={isSaved ? "Remove from Bookmarks" : "Bookmark article"}
              aria-label={isSaved ? "Remove from Bookmarks" : "Bookmark article"}
              className={`rounded-lg p-1.5 transition ${
                isSaved
                  ? "bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                  : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              }`}
            >
              {isSaved ? (
                <BookmarkCheck className="h-4 w-4" />
              ) : (
                <Bookmark className="h-4 w-4" />
              )}
            </button>

            <a
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onExternalRead(article)}
              title="Open full article"
              aria-label="Open full article in new tab"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
};
