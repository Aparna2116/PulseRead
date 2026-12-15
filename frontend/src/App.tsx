import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Newspaper, RefreshCw, X } from "lucide-react";
import { api } from "./api/client";
import { ArticleModal } from "./components/ArticleModal";
import { BriefingModal } from "./components/BriefingModal";
import { ChatDrawer } from "./components/ChatDrawer";
import { LibraryView } from "./components/LibraryView";
import { Navbar } from "./components/Navbar";
import { NewsCard } from "./components/NewsCard";
import type {
  ActiveTab,
  Article,
  HealthResponse,
  NewsCategory,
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

  // Infinite scroll news feed state
  const [feedPage, setFeedPage] = useState(1);
  const [feedArticles, setFeedArticles] = useState<Article[]>([]);
  const [feedTotalArticles, setFeedTotalArticles] = useState(0);
  const [feedHasNext, setFeedHasNext] = useState(false);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedLoadingMore, setFeedLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedLoadMoreError, setFeedLoadMoreError] = useState<string | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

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
  const [historyIdSet, setHistoryIdSet] = useState<Set<string>>(new Set());

  // AI Vibe Check cache & per-article loading/error
  const [vibeCache, setVibeCache] = useState<Record<string, VibeCheckResponse>>({});
  const [vibeLoadingIds, setVibeLoadingIds] = useState<Record<string, boolean>>({});
  const [vibeErrors, setVibeErrors] = useState<Record<string, string>>({});

  // Modals & drawers
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const isFeedTab = activeTab !== "saved" && activeTab !== "history";
  const activeCategory: NewsCategory = isFeedTab ? activeTab : "tech";

  useEffect(() => {
    api
      .getHealth()
      .then(setHealth)
      .catch(() => {});
  }, []);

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
      if (page === 1) {
        setHistoryIdSet(new Set(data.items.map((i) => i.article.id)));
      }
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
    loadHistory(1).catch(() => {});
  }, [loadSaved, loadHistory]);

  const loadFeedPage = useCallback(
    async (category: NewsCategory, page: number, query: string, append: boolean) => {
      if (append) {
        setFeedLoadingMore(true);
        setFeedLoadMoreError(null);
      } else {
        setFeedLoading(true);
        setFeedError(null);
        setFeedLoadMoreError(null);
      }

      try {
        const data = await api.getNews({
          category,
          page,
          pageSize: FEED_PAGE_SIZE,
          query,
        });

        setFeedTotalArticles(data.total_articles);
        setFeedPage(data.page);

        if (append) {
          let addedCount = 0;
          setFeedArticles((prev) => {
            const seen = new Set(prev.map((a) => a.id));
            const uniqueNew = data.articles.filter((a) => !seen.has(a.id));
            addedCount = uniqueNew.length;
            return [...prev, ...uniqueNew];
          });
          setFeedHasNext(data.has_next && addedCount > 0);
        } else {
          setFeedArticles(data.articles);
          setFeedHasNext(data.has_next);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to load news feed.";
        if (append) {
          setFeedLoadMoreError(message);
          setFeedHasNext(false);
        } else {
          setFeedError(message);
          setFeedArticles([]);
        }
      } finally {
        setFeedLoading(false);
        setFeedLoadingMore(false);
      }
    },
    []
  );

  // Fetch initial page whenever active category or search query changes
  useEffect(() => {
    if (isFeedTab) {
      loadFeedPage(activeCategory, 1, searchQuery, false);
    }
  }, [isFeedTab, activeCategory, searchQuery, loadFeedPage]);

  // Infinite scroll IntersectionObserver
  useEffect(() => {
    if (!isFeedTab || feedLoading || feedLoadingMore || !feedHasNext) {
      return;
    }
    const sentinel = loadMoreRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !feedLoadingMore && feedHasNext) {
          loadFeedPage(activeCategory, feedPage + 1, searchQuery, true);
        }
      },
      { rootMargin: "280px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    isFeedTab,
    feedLoading,
    feedLoadingMore,
    feedHasNext,
    activeCategory,
    feedPage,
    searchQuery,
    loadFeedPage,
  ]);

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

  const recordArticleRead = async (article: Article, showError = false) => {
    try {
      await api.recordHistory(article);
      setHistoryIdSet((prev) => {
        const next = new Set(prev);
        next.add(article.id);
        return next;
      });
      if (activeTab === "history") {
        loadHistory(historyPage);
      }
    } catch (err) {
      if (showError) {
        setActionNotice(
          err instanceof Error ? err.message : "Could not add article to history."
        );
      }
    }
  };

  const handleOpenArticle = (article: Article) => {
    setSelectedArticle(article);
    recordArticleRead(article, false);
  };

  const handleAddToHistory = (article: Article) => {
    recordArticleRead(article, true);
  };

  const handleExternalRead = (article: Article) => {
    recordArticleRead(article, false);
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
        err instanceof Error ? err.message : "Could not update bookmarks in MongoDB."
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
        [article.id]: err instanceof Error ? err.message : "Summarization failed.",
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
      setSavedTotal((prev) => Math.max(0, prev - 1));
      loadSaved(savedPage);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : "Failed to remove saved article.");
    }
  };

  const handleRemoveHistoryItem = async (articleId: string) => {
    try {
      await api.removeHistoryItem(articleId);
      setHistoryIdSet((prev) => {
        const next = new Set(prev);
        next.delete(articleId);
        return next;
      });
      loadHistory(historyPage);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : "Failed to remove history item.");
    }
  };

  const handleClearHistory = async () => {
    try {
      await api.clearHistory();
      setHistoryIdSet(new Set());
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
        onOpenChat={() => setChatOpen(true)}
        savedCount={savedCount}
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {health && !health.mongodb_connected && (
          <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <div>
              <span className="font-semibold">MongoDB disconnected:</span>{" "}
              Bookmarks and reading history persistence require a reachable MongoDB
              instance (`MONGODB_URI`). Feeds and AI tools remain available.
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
                  Infinite-scroll feed via GNews with 3-bullet Summarize (Vibe Check) &amp; Q&amp;A.
                  {searchQuery && (
                    <span className="ml-1 font-medium text-slate-700">
                      Filtered by &ldquo;{searchQuery}&rdquo;
                    </span>
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => loadFeedPage(activeCategory, 1, searchQuery, false)}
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
                  onClick={() => loadFeedPage(activeCategory, 1, searchQuery, false)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Try Again</span>
                </button>
              </div>
            )}

            {!feedLoading && !feedError && feedArticles.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
                <Newspaper className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <h2 className="text-base font-semibold text-slate-800">
                  No articles found
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {searchQuery
                    ? `No ${CATEGORY_META[activeCategory].label} headlines matched "${searchQuery}".`
                    : "No headlines were returned for this category."}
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

            {!feedLoading && !feedError && feedArticles.length > 0 && (
              <>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {feedArticles.map((article) => (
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

                <div
                  ref={loadMoreRef}
                  className="mt-8 flex flex-col items-center justify-center gap-3 border-t border-slate-200 pt-6"
                >
                  {feedLoadingMore && (
                    <div className="flex items-center gap-2 text-sm text-slate-600">
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                      <span>Loading more headlines...</span>
                    </div>
                  )}

                  {feedLoadMoreError && (
                    <div className="text-center text-xs text-rose-700">
                      <p>{feedLoadMoreError}</p>
                      <button
                        type="button"
                        onClick={() =>
                          loadFeedPage(activeCategory, feedPage + 1, searchQuery, true)
                        }
                        className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-100"
                      >
                        Retry Loading More
                      </button>
                    </div>
                  )}

                  {!feedLoadingMore && feedHasNext && (
                    <button
                      type="button"
                      onClick={() =>
                        loadFeedPage(activeCategory, feedPage + 1, searchQuery, true)
                      }
                      className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                    >
                      Load more ({feedArticles.length} of {feedTotalArticles})
                    </button>
                  )}

                  {!feedLoadingMore && !feedHasNext && !feedLoadMoreError && (
                    <p className="text-xs text-slate-400">
                      Showing {feedArticles.length} articles &middot; End of feed
                    </p>
                  )}
                </div>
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
        isInHistory={selectedArticle ? historyIdSet.has(selectedArticle.id) : false}
        vibeCheck={selectedArticle ? vibeCache[selectedArticle.id] : undefined}
        vibeLoading={selectedArticle ? Boolean(vibeLoadingIds[selectedArticle.id]) : false}
        vibeError={selectedArticle ? vibeErrors[selectedArticle.id] : undefined}
        onClose={() => setSelectedArticle(null)}
        onToggleSave={handleToggleSave}
        onAddToHistory={handleAddToHistory}
        onTriggerVibeCheck={handleTriggerVibeCheck}
      />

      <BriefingModal open={briefingOpen} onClose={() => setBriefingOpen(false)} />

      <ChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        category={activeCategory}
        articles={feedArticles}
      />
    </div>
  );
}

export default App;
