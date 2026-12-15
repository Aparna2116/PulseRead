import React, { useState } from "react";
import { Bot, Loader2, Send, X } from "lucide-react";
import { api } from "../api/client";
import type { Article, NewsCategory, QAMessage } from "../types";
import { CATEGORY_META, formatProviderLabel } from "../utils/format";

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  category: NewsCategory;
  articles: Article[];
}

const STARTER_PROMPTS = [
  "What are the biggest trends across these headlines?",
  "Which story here matters most and why?",
  "Give me a 2-sentence recap of what's loaded in this feed.",
];

export const ChatDrawer: React.FC<ChatDrawerProps> = ({
  open,
  onClose,
  category,
  articles,
}) => {
  const [messages, setMessages] = useState<QAMessage[]>([]);
  const [referencedTitles, setReferencedTitles] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providerLabel, setProviderLabel] = useState<string | null>(null);

  if (!open) return null;

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 2 || loading) return;

    const nextHistory: QAMessage[] = [...messages, { role: "user", content: trimmed }];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);
    setError(null);

    try {
      const response = await api.chatWithFeed(trimmed, category, articles, messages);
      setMessages([...nextHistory, { role: "assistant", content: response.reply }]);
      setReferencedTitles(response.referenced_titles);
      setProviderLabel(formatProviderLabel(response.provider, response.model));
    } catch (err) {
      setError(err instanceof Error ? err.message : "PulseBot could not respond.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pulsebot-title"
    >
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h2 id="pulsebot-title" className="text-sm font-bold text-slate-900">
                PulseBot News Concierge
              </h2>
              <p className="text-xs text-slate-500">
                Chat across {CATEGORY_META[category].label} headlines &amp; your library
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close PulseBot drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {messages.length === 0 && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
                Ask me to compare stories, highlight trends in{" "}
                <span className="font-semibold text-slate-800">
                  {CATEGORY_META[category].label}
                </span>
                , or summarize what&apos;s in your saved library and reading history.
              </div>
              <div className="flex flex-wrap gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "ml-8 bg-slate-900 text-white"
                  : "mr-6 border border-slate-200 bg-slate-50 text-slate-800"
              }`}
            >
              {msg.content}
            </div>
          ))}

          {loading && (
            <div className="mr-6 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Analyzing headlines...</span>
            </div>
          )}

          {referencedTitles.length > 0 && !loading && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-xs">
              <p className="mb-1 font-semibold text-indigo-900">Referenced Headlines</p>
              <ul className="space-y-1 text-indigo-800">
                {referencedTitles.map((title, idx) => (
                  <li key={idx}>&bull; {title}</li>
                ))}
              </ul>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 p-4">
          {providerLabel && (
            <p className="mb-2 text-right text-[11px] text-slate-400">{providerLabel}</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask PulseBot about today's news..."
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || input.trim().length < 2}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
