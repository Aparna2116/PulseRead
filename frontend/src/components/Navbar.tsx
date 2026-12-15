import React, { useState } from "react";
import {
  Bookmark,
  Bot,
  Clock,
  Globe,
  Landmark,
  Cpu,
  Trophy,
  Newspaper,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { ActiveTab, NewsCategory } from "../types";

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  searchQuery: string;
  onSearchSubmit: (query: string) => void;
  onOpenBriefing: () => void;
  onOpenChat: () => void;
  savedCount: number;
}

const FEED_TABS: { id: NewsCategory; label: string; icon: React.ReactNode }[] = [
  { id: "tech", label: "Tech", icon: <Cpu className="h-4 w-4" /> },
  { id: "finance", label: "Finance", icon: <Landmark className="h-4 w-4" /> },
  { id: "global", label: "Global", icon: <Globe className="h-4 w-4" /> },
  { id: "sports", label: "Sports", icon: <Trophy className="h-4 w-4" /> },
];

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchSubmit,
  onOpenBriefing,
  onOpenChat,
  savedCount,
}) => {
  const [draftQuery, setDraftQuery] = useState(searchQuery);

  const isFeedTab = activeTab !== "saved" && activeTab !== "history";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchSubmit(draftQuery.trim());
  };

  const handleClear = () => {
    setDraftQuery("");
    onSearchSubmit("");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
          <button
            type="button"
            onClick={() => onSelectTab("tech")}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
              <Newspaper className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">
                PulseRead
              </span>
              <p className="text-xs text-slate-500">AI News &amp; Daily Briefings</p>
            </div>
          </button>

          {isFeedTab && (
            <form
              onSubmit={handleSubmit}
              className="order-3 flex w-full items-center sm:order-2 sm:w-72 md:w-80"
            >
              <div className="relative w-full">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={draftQuery}
                  onChange={(e) => setDraftQuery(e.target.value)}
                  placeholder="Filter feed headlines..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-8 text-sm text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                />
                {draftQuery && (
                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </form>
          )}

          <div className="order-2 flex items-center gap-2 sm:order-3">
            <button
              type="button"
              onClick={onOpenChat}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100"
            >
              <Bot className="h-4 w-4" />
              <span>Ask PulseBot</span>
            </button>

            <button
              type="button"
              onClick={onOpenBriefing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800"
            >
              <Sparkles className="h-4 w-4 text-amber-300" />
              <span>Daily Briefing</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex items-center justify-between gap-2 overflow-x-auto pb-2.5 pt-1"
        >
          <div className="flex items-center gap-1.5">
            {FEED_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 border-l border-slate-200 pl-3">
            <button
              type="button"
              onClick={() => onSelectTab("saved")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                activeTab === "saved"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Bookmark className="h-4 w-4" />
              <span>Saved</span>
              {savedCount > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-xs ${
                    activeTab === "saved"
                      ? "bg-indigo-500 text-white"
                      : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {savedCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab("history")}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                activeTab === "history"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Clock className="h-4 w-4" />
              <span>History</span>
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
};
