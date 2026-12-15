export type NewsCategory = "tech" | "finance" | "global" | "sports";
export type AIProvider = "gemini" | "groq" | "local";
export type ActiveTab = NewsCategory | "saved" | "history";

export interface Article {
  id: string;
  title: string;
  description: string;
  content: string;
  url: string;
  image_url: string | null;
  published_at: string;
  source_name: string;
  source_url: string | null;
  category: NewsCategory;
}

export interface PaginatedArticlesResponse {
  category: NewsCategory;
  query: string | null;
  page: number;
  page_size: number;
  total_articles: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
  articles: Article[];
}

export interface VibeCheckResponse {
  article_id: string;
  bullets: string[];
  vibe_label: string;
  sentiment: "bullish" | "bearish" | "neutral" | "urgent" | "analytical";
  provider: AIProvider;
  model: string;
}

export interface QAMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ArticleQAResponse {
  article_id: string;
  question: string;
  answer: string;
  provider: AIProvider;
  model: string;
}

export interface FeedChatResponse {
  reply: string;
  referenced_titles: string[];
  provider: AIProvider;
  model: string;
}

export interface BriefingSection {
  category: NewsCategory;
  takeaway: string;
  highlighted_titles: string[];
}

export interface DailyBriefingResponse {
  headline: string;
  summary: string;
  sections: BriefingSection[];
  inferred_interests: NewsCategory[];
  based_on_history_count: number;
  based_on_saved_count: number;
  generated_at: string;
  provider: AIProvider;
  model: string;
}

export interface SavedArticleItem {
  article: Article;
  saved_at: string;
}

export interface HistoryArticleItem {
  article: Article;
  last_read_at: string;
  read_count: number;
}

export interface PaginatedSavedResponse {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
  items: SavedArticleItem[];
}

export interface PaginatedHistoryResponse {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
  items: HistoryArticleItem[];
}

export interface HealthResponse {
  status: "ok" | "degraded";
  mongodb_connected: boolean;
  mongodb_error: string | null;
  gnews_configured: boolean;
  gemini_configured: boolean;
  groq_configured: boolean;
}
