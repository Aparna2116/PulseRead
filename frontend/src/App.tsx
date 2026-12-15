import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, Newspaper, RefreshCw, X } from "lucide-react";
import { api } from "./api/client";
import { ArticleModal } from "./components/ArticleModal";
import { BriefingModal } from "./components/BriefingModal";
import { LibraryView } from "./components/LibraryView";
import { Navbar } from "./components/Navbar";
import { NewsCard } from "./components/NewsCard";
import { Pagination } from "./components/Pagination";
import type {
  ActiveTab,
  Article,
  HealthResponse,
  NewsCategory,
  PaginatedArticlesResponse,
  PaginatedHistoryResponse,
  PaginatedSavedResponse,
  VibeCheckResponse,
} from "./types";
import { CATEGORY_META } from "./utils/format";

const FEED_PAGE_SIZE = 10;
const LIBRARY_PAGE_SIZE = 12;

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("tech");
  const [searchQuery, setSearchQuery] = useState("");

  // News feed state
  const [feedPage, setFeedPage] = useState(1);
  const [feedData, setFeedData] = useState<PaginatedArticlesResponse | null>(null);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  // Saved articles state
  const [savedPage, setSavedPage] = useState(1);
  const [savedData, setSavedData] = useState<PaginatedSavedResponse | null>(null);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [savedIdSet, setSavedIdSet] = useState<Set<string>>(new Set());
  const [savedTotal, setSavedTotal] = useState(0);

  // Reading history state
  const [historyPage, setHistoryPage] = useState(1);
  const [historyData, setHistoryData] = useState<PaginatedHistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // AI Vibe Check cache & per-article loading/error
  const [vibeCache, setVibeCache] = useState<Record<string, VibeCheckResponse>>({});
  const [vibeLoadingIds, setVibeLoadingIds] = useState<Record<string, boolean>>({});
  const [vibeErrors, setVibeErrors] = useState<Record<string, string>>({});

  // Modals & system notifications
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const isFeedTab = activeTab !== "saved" && activeTab !== "history";
  const activeCategory: NewsCategory = isFeedTab ? activeTab : "tech";

  // Check backend health once on mount
  useEffect(() => {
    api
      .getHealth()
      .then(setHealth)
      .catch(() => {
        // Feed / library calls surface concrete connectivity errors
      });
  }, []);

  // Load saved IDs (first page) on mount so bookmark state is accurate in feeds
  const loadSaved = useCallback(async (page: number) => {
    setSavedLoading(true);
    setSavedError(null);
    try {
      const data = await api.getSaved(page, LIBRARY_PAGE_SIZE);
      setSavedData(data);
      setSavedTotal(data.total);
      if (page === 1) {
        setSavedIdSet(new Set(data.items.map((i) => i.article.id)));
      }
    } catch (err) {
      setSavedError(err instanceof Error ? err.message : "Failed to load saved articles.");
    } finally {
      setSavedLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async (page: number) => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const data = await api.getHistory(page, LIBRARY_PAGE_SIZE);
      setHistoryData(data);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : "Failed to load reading history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSaved(1).catch(() => {});
  }, [loadSaved]);

  const loadFeed = useCallback(
    async (category: NewsCategory, page: number, query: string) => {
      setFeedLoading(true);
      setFeedError(null);
      try {
        const data = await api.getNews({
          category,
          page,
          pageSize: FEED_PAGE_SIZE,
          query,
        });
        setFeedData(data);
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : "Failed to load news feed.");
      } finally {
        setFeedLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (isFeedTab) {
      loadFeed(activeCategory, feedPage, searchQuery);
    }
  }, [isFeedTab, activeCategory, feedPage, searchQuery, loadFeed]);

  useEffect(() => {
    if (activeTab === "saved") {
      loadSaved(savedPage);
    } else if (activeTab === "history") {
      loadHistory(historyPage);
    }
  }, [activeTab, savedPage, historyPage, loadSaved, loadHistory]);

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    if (tab !== "saved" && tab !== "history") {
      setFeedPage(1);
    } else if (tab === "saved") {
      setSavedPage(1);
    } else {
      setHistoryPage(1);
    }
  };

  const handleSearchSubmit = (query: string) => {
    setSearchQuery(query);
    setFeedPage(1);
  };

  const recordArticleRead = async (article: Article) => {
    try {
      await api.recordHistory(article);
      if (activeTab === "history") {
        loadHistory(historyPage);
      }
    } catch {
      // History tracking should not block reading the article
    }
  };

  const handleOpenArticle = (article: Article) => {
    setSelectedArticle(article);
    recordArticleRead(article);
  };

  const handleExternalRead = (article: Article) => {
    recordArticleRead(article);
  };

  const handleToggleSave = async (article: Article) => {
    const currentlySaved = savedIdSet.has(article.id);
    setActionNotice(null);
    try {
      if (currentlySaved) {
        await api.removeSaved(article.id);
        setSavedIdSet((prev) => {
          const next = new Set(prev);
          next.delete(article.id);
          return next;
        });
        setSavedTotal((prev) => Math.max(0, prev - 1));
      } else {
        await api.saveArticle(article);
        setSavedIdSet((prev) => {
          const next = new Set(prev);
          next.add(article.id);
          return next;
        });
        setSavedTotal((prev) => prev + 1);
      }
      if (activeTab === "saved") {
        loadSaved(savedPage);
      }
    } catch (err) {
      setActionNotice(
        err instanceof Error ? err.message : "Could not update saved articles in MongoDB."
      );
    }
  };

  const handleTriggerVibeCheck = async (article: Article) => {
    if (vibeCache[article.id] || vibeLoadingIds[article.id]) return;

    setVibeLoadingIds((prev) => ({ ...prev, [article.id]: true }));
    setVibeErrors((prev) => {
      const next = { ...prev };
      delete next[article.id];
      return next;
    });

    try {
      const result = await api.getVibeCheck(article);
      setVibeCache((prev) => ({ ...prev, [article.id]: result }));
    } catch (err) {
      setVibeErrors((prev) => ({
        ...prev,
        [article.id]: err instanceof Error ? err.message : "Vibe Check failed.",
      }));
    } finally {
      setVibeLoadingIds((prev) => ({ ...prev, [article.id]: false }));
    }
  };

  const handleRemoveSaved = async (articleId: string) => {
    try {
      await api.removeSaved(articleId);
      setSavedIdSet((prev) => {
        const next = new Set(prev);
        next.delete(articleId);
        return next;
      });
      loadSaved(savedPage);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : "Failed to remove saved article.");
    }
  };

  const handleRemoveHistoryItem = async (articleId: string) => {
    try {
      await api.removeHistoryItem(articleId);
      loadHistory(historyPage);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : "Failed to remove history item.");
    }
  };

  const handleClearHistory = async () => {
    try {
      await api.clearHistory();
      setHistoryPage(1);
      loadHistory(1);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : "Failed to clear history.");
    }
  };

  const savedCount = Math.max(savedIdSet.size, savedTotal);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        searchQuery={searchQuery}
        onSearchSubmit={handleSearchSubmit}
        onOpenBriefing={() => setBriefingOpen(true)}
        savedCount={savedCount}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {health && !health.mongodb_connected && (
          <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <div>
              <span className="font-semibold">MongoDB disconnected:</span>{" "}
              Saved articles and reading history persistence require a reachable MongoDB
              instance (`MONGODB_URI`). Feeds and article Q&amp;A remain available.
            </div>
          </div>
        )}

        {actionNotice && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              aria-label="Dismiss notice"
              className="text-rose-500 hover:text-rose-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {isFeedTab ? (
          <section>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  {CATEGORY_META[activeCategory].label} Headlines
                </h1>
                <p className="text-sm text-slate-500">
                  Normalized stories via GNews with instant 3-bullet Vibe Checks and Q&amp;A.
                  {searchQuery && (
                    <span className="ml-1 font-medium text-slate-700">
                      Filtered by &ldquo;{searchQuery}&rdquo;
                    </span>
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => loadFeed(activeCategory, feedPage, searchQuery)}
                disabled={feedLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${feedLoading ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </button>
            </div>

            {feedLoading && (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
            )}

            {!feedLoading && feedError && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
                <AlertCircle className="mx-auto mb-3 h-9 w-9 text-rose-500" />
                <h2 className="text-base font-semibold text-rose-900">
                  Could not load {CATEGORY_META[activeCategory].label} feed
                </h2>
                <p className="mx-auto mt-1 max-w-lg text-sm text-rose-700">{feedError}</p>
                <button
                  type="button"
                  onClick={() => loadFeed(activeCategory, feedPage, searchQuery)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Try Again</span>
                </button>
              </div>
            )}

            {!feedLoading && !feedError && feedData && feedData.articles.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
                <Newspaper className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <h2 className="text-base font-semibold text-slate-800">
                  No articles found
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {searchQuery
                    ? `No ${CATEGORY_META[activeCategory].label} headlines matched "${searchQuery}".`
                    : "No headlines were returned for this page."}
                </p>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => handleSearchSubmit("")}
                    className="mt-4 rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Clear Search
                  </button>
                )}
              </div>
            )}

            {!feedLoading && !feedError && feedData && feedData.articles.length > 0 && (
              <>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {feedData.articles.map((article) => (
                    <NewsCard
                      key={article.id}
                      article={article}
                      isSaved={savedIdSet.has(article.id)}
                      vibeCheck={vibeCache[article.id]}
                      vibeLoading={Boolean(vibeLoadingIds[article.id])}
                      vibeError={vibeErrors[article.id]}
                      onToggleSave={handleToggleSave}
                      onTriggerVibeCheck={handleTriggerVibeCheck}
                      onOpenArticle={handleOpenArticle}
                      onExternalRead={handleExternalRead}
                    />
                  ))}
                </div>

                <Pagination
                  page={feedData.page}
                  totalPages={feedData.total_pages}
                  totalItems={feedData.total_articles}
                  hasPrev={feedData.has_prev}
                  hasNext={feedData.has_next}
                  onPageChange={(nextPage) => setFeedPage(nextPage)}
                  disabled={feedLoading}
                />
              </>
            )}
          </section>
        ) : activeTab === "saved" ? (
          <LibraryView
            mode="saved"
            savedItems={savedData?.items ?? []}
            historyItems={[]}
            loading={savedLoading}
            error={savedError}
            page={savedData?.page ?? savedPage}
            totalPages={savedData?.total_pages ?? 1}
            totalItems={savedData?.total ?? 0}
            hasPrev={savedData?.has_prev ?? false}
            hasNext={savedData?.has_next ?? false}
            onPageChange={setSavedPage}
            onRetry={() => loadSaved(savedPage)}
            onOpenArticle={handleOpenArticle}
            onRemoveItem={handleRemoveSaved}
            onTriggerVibeCheck={handleTriggerVibeCheck}
          />
        ) : (
          <LibraryView
            mode="history"
            savedItems={[]}
            historyItems={historyData?.items ?? []}
            loading={historyLoading}
            error={historyError}
            page={historyData?.page ?? historyPage}
            totalPages={historyData?.total_pages ?? 1}
            totalItems={historyData?.total ?? 0}
            hasPrev={historyData?.has_prev ?? false}
            hasNext={historyData?.has_next ?? false}
            onPageChange={setHistoryPage}
            onRetry={() => loadHistory(historyPage)}
            onOpenArticle={handleOpenArticle}
            onRemoveItem={handleRemoveHistoryItem}
            onClearHistory={handleClearHistory}
            onTriggerVibeCheck={handleTriggerVibeCheck}
          />
        )}
      </main>

      <ArticleModal
        article={selectedArticle}
        isSaved={selectedArticle ? savedIdSet.has(selectedArticle.id) : false}
        vibeCheck={selectedArticle ? vibeCache[selectedArticle.id] : undefined}
        vibeLoading={selectedArticle ? Boolean(vibeLoadingIds[selectedArticle.id]) : false}
        vibeError={selectedArticle ? vibeErrors[selectedArticle.id] : undefined}
        onClose={() => setSelectedArticle(null)}
        onToggleSave={handleToggleSave}
        onTriggerVibeCheck={handleTriggerVibeCheck}
      />

      <BriefingModal open={briefingOpen} onClose={() => setBriefingOpen(false)} />
    </div>
  );
}

export default App;
