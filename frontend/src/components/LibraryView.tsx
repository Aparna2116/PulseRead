import React from "react";
import {
  AlertCircle,
  Bookmark,
  Clock,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { Article, HistoryArticleItem, SavedArticleItem } from "../types";
import { CATEGORY_META, formatTimestamp } from "../utils/format";
import { Pagination } from "./Pagination";

interface LibraryViewProps {
  mode: "saved" | "history";
  savedItems: SavedArticleItem[];
  historyItems: HistoryArticleItem[];
  loading: boolean;
  error: string | null;
  page: number;
  totalPages: number;
  totalItems: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onOpenArticle: (article: Article) => void;
  onRemoveItem: (articleId: string) => void;
  onClearHistory?: () => void;
  onTriggerVibeCheck: (article: Article) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  mode,
  savedItems,
  historyItems,
  loading,
  error,
  page,
  totalPages,
  totalItems,
  hasPrev,
  hasNext,
  onPageChange,
  onRetry,
  onOpenArticle,
  onRemoveItem,
  onClearHistory,
  onTriggerVibeCheck,
}) => {
  const isSaved = mode === "saved";
  const entries = isSaved
    ? savedItems.map((item) => ({
        article: item.article,
        metaText: `Saved ${formatTimestamp(item.saved_at)}`,
      }))
    : historyItems.map((item) => ({
        article: item.article,
        metaText: `Last read ${formatTimestamp(item.last_read_at)} · ${item.read_count}x`,
      }));

  return (
    <section>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isSaved ? "Saved Articles" : "Reading History"}
          </h1>
          <p className="text-sm text-slate-500">
            {isSaved
              ? "Bookmarked stories persisted in MongoDB."
              : "Articles you opened or read, used to personalize your Daily Briefing."}
          </p>
        </div>

        {!isSaved && entries.length > 0 && onClearHistory && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {loading && (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-2 h-8 w-8 text-rose-500" />
          <p className="text-sm font-semibold text-rose-800">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loading && !error && entries.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          {isSaved ? (
            <Bookmark className="mx-auto mb-3 h-9 w-9 text-slate-300" />
          ) : (
            <Clock className="mx-auto mb-3 h-9 w-9 text-slate-300" />
          )}
          <h2 className="text-base font-semibold text-slate-800">
            {isSaved ? "No saved articles yet" : "No reading history yet"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {isSaved
              ? "Click the bookmark icon on any article to save it here."
              : "Open an article or launch Q&A to start building your reading history."}
          </p>
        </div>
      )}

      {!loading && !error && entries.length > 0 && (
        <>
          <div className="space-y-3">
            {entries.map(({ article, metaText }) => (
              <div
                key={article.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`rounded-full border px-2 py-0.5 font-semibold ${
                        CATEGORY_META[article.category].badgeClass
                      }`}
                    >
                      {CATEGORY_META[article.category].label}
                    </span>
                    <span className="font-medium text-slate-700">{article.source_name}</span>
                    <span className="text-slate-400">&bull;</span>
                    <span className="text-slate-500">{metaText}</span>
                  </div>

                  <h3 className="text-base font-semibold text-slate-900">
                    <button
                      type="button"
                      onClick={() => onOpenArticle(article)}
                      className="text-left hover:text-indigo-700"
                    >
                      {article.title}
                    </button>
                  </h3>

                  {article.description && (
                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                      {article.description}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onTriggerVibeCheck(article);
                      onOpenArticle(article);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Vibe</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenArticle(article)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Q&amp;A</span>
                  </button>

                  <a
                    href={article.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open external article"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>

                  <button
                    type="button"
                    onClick={() => onRemoveItem(article.id)}
                    aria-label="Remove item"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={totalItems}
            hasPrev={hasPrev}
            hasNext={hasNext}
            onPageChange={onPageChange}
          />
        </>
      )}
    </section>
  );
};
