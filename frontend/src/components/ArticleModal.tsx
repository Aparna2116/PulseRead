import React, { useEffect, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Clock,
  ExternalLink,
  Loader2,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { Article, QAMessage, VibeCheckResponse } from "../types";
import {
  CATEGORY_META,
  SENTIMENT_CLASSES,
  formatProviderLabel,
  formatTimestamp,
} from "../utils/format";

interface ArticleModalProps {
  article: Article | null;
  isSaved: boolean;
  isInHistory: boolean;
  vibeCheck?: VibeCheckResponse;
  vibeLoading?: boolean;
  vibeError?: string;
  onClose: () => void;
  onToggleSave: (article: Article) => void;
  onAddToHistory: (article: Article) => void;
  onTriggerVibeCheck: (article: Article) => void;
}

const SUGGESTED_QUESTIONS = [
  "What is the main takeaway here?",
  "Who is most impacted by this?",
  "What context or details are still missing?",
];

export const ArticleModal: React.FC<ArticleModalProps> = ({
  article,
  isSaved,
  isInHistory,
  vibeCheck,
  vibeLoading = false,
  vibeError,
  onClose,
  onToggleSave,
  onAddToHistory,
  onTriggerVibeCheck,
}) => {
  const [messages, setMessages] = useState<QAMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [providerInfo, setProviderInfo] = useState<string | null>(null);

  useEffect(() => {
    setMessages([]);
    setQuestion("");
    setQaError(null);
    setProviderInfo(null);
  }, [article?.id]);

  if (!article) return null;

  const categoryInfo = CATEGORY_META[article.category];

  const submitQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 2 || qaLoading) return;

    const nextHistory: QAMessage[] = [...messages, { role: "user", content: trimmed }];
    setMessages(nextHistory);
    setQuestion("");
    setQaLoading(true);
    setQaError(null);

    try {
      const response = await api.askArticleQuestion(article, trimmed, messages);
      setMessages([...nextHistory, { role: "assistant", content: response.answer }]);
      setProviderInfo(formatProviderLabel(response.provider, response.model));
    } catch (err) {
      setQaError(err instanceof Error ? err.message : "Unable to answer question.");
    } finally {
      setQaLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="article-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${categoryInfo.badgeClass}`}
            >
              {categoryInfo.label}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {article.source_name} &middot; {formatTimestamp(article.published_at)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onAddToHistory(article)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                isInHistory
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {isInHistory ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Clock className="h-3.5 w-3.5" />
              )}
              <span>{isInHistory ? "In History" : "Add to History"}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSave(article)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                isSaved
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {isSaved ? (
                <BookmarkCheck className="h-3.5 w-3.5" />
              ) : (
                <Bookmark className="h-3.5 w-3.5" />
              )}
              <span>{isSaved ? "Bookmarked" : "Bookmark"}</span>
            </button>

            <a
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <span>Read Source</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close article modal"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <div>
            <h2
              id="article-modal-title"
              className="mb-3 text-xl font-bold leading-snug text-slate-900"
            >
              {article.title}
            </h2>
            {article.description && (
              <p className="mb-3 text-sm font-medium leading-relaxed text-slate-700">
                {article.description}
              </p>
            )}
            {article.content && (
              <p className="text-sm leading-relaxed text-slate-600">{article.content}</p>
            )}
          </div>

          <section className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-900">Vibe Check</h3>
                {vibeCheck && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      SENTIMENT_CLASSES[vibeCheck.sentiment] ?? SENTIMENT_CLASSES.neutral
                    }`}
                  >
                    {vibeCheck.vibe_label}
                  </span>
                )}
              </div>

              {!vibeCheck && (
                <button
                  type="button"
                  onClick={() => onTriggerVibeCheck(article)}
                  disabled={vibeLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {vibeLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Generate Vibe Check</span>
                </button>
              )}
            </div>

            {vibeError && <p className="text-xs text-rose-600">{vibeError}</p>}

            {vibeCheck ? (
              <>
                <ul className="space-y-2 text-sm text-slate-700">
                  {vibeCheck.bullets.map((bullet, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2.5 text-right text-[11px] text-slate-500">
                  Powered by {formatProviderLabel(vibeCheck.provider, vibeCheck.model)}
                </p>
              </>
            ) : (
              !vibeLoading && (
                <p className="text-xs text-slate-500">
                  Get a 3-bullet summary of what happened, why it matters, and the editorial tone.
                </p>
              )
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Ask About This Article</h3>
              {providerInfo && (
                <span className="text-[11px] text-slate-500">{providerInfo}</span>
              )}
            </div>

            {messages.length === 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submitQuestion(q)}
                    className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {messages.length > 0 && (
              <div className="mb-3 max-h-60 space-y-2.5 overflow-y-auto pr-1">
                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "ml-8 bg-slate-900 text-white"
                        : "mr-8 border border-slate-200 bg-white text-slate-800"
                    }`}
                  >
                    {msg.content}
                  </div>
                ))}
                {qaLoading && (
                  <div className="mr-8 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Thinking...</span>
                  </div>
                )}
              </div>
            )}

            {qaError && (
              <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {qaError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitQuestion(question);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask a question grounded in this article..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={qaLoading || question.trim().length < 2}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Ask</span>
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};
