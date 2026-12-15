import type {
  Article,
  ArticleQAResponse,
  DailyBriefingResponse,
  FeedChatResponse,
  HealthResponse,
  NewsCategory,
  PaginatedArticlesResponse,
  PaginatedHistoryResponse,
  PaginatedSavedResponse,
  QAMessage,
  SavedArticleItem,
  HistoryArticleItem,
  VibeCheckResponse,
} from "../types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === "string") {
        detail = data.detail;
      }
    } catch {
      // keep fallback message
    }
    throw new ApiError(detail, response.status);
  }

  return (await response.json()) as T;
}

export const api = {
  getHealth: () => request<HealthResponse>("/health"),

  getNews: (params: {
    category: NewsCategory;
    page: number;
    pageSize?: number;
    query?: string;
  }) => {
    const search = new URLSearchParams({
      category: params.category,
      page: String(params.page),
      page_size: String(params.pageSize ?? 10),
    });
    if (params.query?.trim()) {
      search.set("q", params.query.trim());
    }
    return request<PaginatedArticlesResponse>(`/news?${search.toString()}`);
  },

  getVibeCheck: (article: Article) =>
    request<VibeCheckResponse>("/ai/vibe-check", {
      method: "POST",
      body: JSON.stringify({
        article_id: article.id,
        title: article.title,
        description: article.description,
        content: article.content,
        source_name: article.source_name,
        category: article.category,
      }),
    }),

  askArticleQuestion: (article: Article, question: string, history: QAMessage[]) =>
    request<ArticleQAResponse>("/ai/qa", {
      method: "POST",
      body: JSON.stringify({ article, question, history }),
    }),

  chatWithFeed: (
    message: string,
    category: NewsCategory,
    articles: Article[],
    history: QAMessage[]
  ) =>
    request<FeedChatResponse>("/ai/chat", {
      method: "POST",
      body: JSON.stringify({ message, category, articles, history }),
    }),

  getDailyBriefing: (focusCategories?: NewsCategory[]) =>
    request<DailyBriefingResponse>("/ai/daily-briefing", {
      method: "POST",
      body: JSON.stringify(
        focusCategories?.length ? { focus_categories: focusCategories } : {}
      ),
    }),

  getSaved: (page = 1, pageSize = 12) =>
    request<PaginatedSavedResponse>(`/library/saved?page=${page}&page_size=${pageSize}`),

  saveArticle: (article: Article) =>
    request<SavedArticleItem>("/library/saved", {
      method: "POST",
      body: JSON.stringify(article),
    }),

  removeSaved: (articleId: string) =>
    request<{ removed: boolean; article_id: string }>(`/library/saved/${encodeURIComponent(articleId)}`, {
      method: "DELETE",
    }),

  getHistory: (page = 1, pageSize = 12) =>
    request<PaginatedHistoryResponse>(`/library/history?page=${page}&page_size=${pageSize}`),

  recordHistory: (article: Article) =>
    request<HistoryArticleItem>("/library/history", {
      method: "POST",
      body: JSON.stringify(article),
    }),

  removeHistoryItem: (articleId: string) =>
    request<{ removed: boolean; article_id: string }>(
      `/library/history/${encodeURIComponent(articleId)}`,
      { method: "DELETE" }
    ),

  clearHistory: () =>
    request<{ cleared: boolean; deleted_count: number }>("/library/history", {
      method: "DELETE",
    }),
};
